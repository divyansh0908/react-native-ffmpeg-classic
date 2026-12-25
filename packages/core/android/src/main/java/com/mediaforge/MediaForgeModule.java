package com.mediaforge;

import android.graphics.Bitmap;
import android.media.*;
import android.os.Build;
import com.facebook.react.bridge.*;
import java.io.*;
import java.nio.ByteBuffer;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** Native core: serializes media jobs, manages their lifetime and bridges results to JS. */
public final class MediaForgeModule extends NativeMediaForgeSpec {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Map<Double, Job> jobs = new HashMap<>();

    MediaForgeModule(ReactApplicationContext context) { super(context); }

    /** Per-session cancellation flag and passthrough edit parameters. */
    private static final class Job {
        volatile boolean cancelled;
        long start, end = Long.MAX_VALUE;
        boolean mute;

        /** Validate the numeric bridge plan for native passthrough and thumbnail profiles. */
        void parse(String profile, ReadableArray edits) {
            boolean image = profile.equals("jpeg"), mp4 = profile.equals("mp4"), frame = false;
            if (!image && !mp4 && !profile.equals("m4a")) throw new IllegalArgumentException();
            for (int i = 0; i < edits.size();) {
                double op = edits.getDouble(i++);
                if (op == 1 && !image && end == Long.MAX_VALUE) {
                    start = time(edits.getDouble(i++));
                    end = time(edits.getDouble(i++));
                    if (end <= start) throw new IllegalArgumentException();
                } else if (op == 14 && image && !frame) {
                    frame = true;
                    start = time(edits.getDouble(i++));
                } else if (op == 16 && mp4 && !mute) mute = true;
                else throw new IllegalArgumentException("Invalid edit");
            }
        }

        /** The bridge uses milliseconds; Android media timestamps use microseconds. */
        static long time(double ms) {
            if (!(ms >= 0 && ms <= 86400000 && ms == Math.floor(ms)))
                throw new IllegalArgumentException();
            return (long) ms * 1000;
        }
    }

    @Override public synchronized void cancel(double id) {
        Job job = jobs.get(id);
        if (job != null) job.cancelled = true;
    }

    /** Cancel outstanding jobs when the React Native runtime is destroyed. */
    @Override public synchronized void invalidate() {
        for (Job job : jobs.values()) job.cancelled = true;
        worker.shutdown();
        super.invalidate();
    }

    /** Emit normalized progress; unavailable metrics are reported as zero. */
    private void progress(double id, long frames, long time, long bytes) {
        WritableMap event = Arguments.createMap();
        event.putDouble("sessionId", id);
        event.putDouble("frame", frames);
        event.putDouble("outTimeUs", time);
        event.putDouble("totalSizeBytes", bytes);
        for (String key : new String[]{"fps", "bitrateKbps", "speed"}) event.putDouble(key, 0);
        emitOnProgress(event);
    }

    @Override public synchronized void transform(double id, String input, String output,
            String profile, ReadableArray edits, Promise promise) {
        submit(id, output, promise, (job, file) -> {
            job.parse(profile, edits);
            if (!new File(input).isAbsolute()) throw new IOException("Expected local input");
            if (profile.equals("jpeg")) thumbnail(input, file, job.start);
            else mux(id, input, file, profile.equals("mp4"), job);
        });
    }

    @Override public synchronized void exportVideo(double id, ReadableArray inputs, String output,
            ReadableArray edits, Promise promise) {
        submit(id, output, promise, (job, file) ->
            new VideoExport(edits).run(getReactApplicationContext(), inputs, file,
                () -> job.cancelled, (frames, us, bytes) -> progress(id, frames, us, bytes)));
    }

    private interface Operation {
        void run(Job job, File file) throws Exception;
    }

    /** Reserve the destination exclusively, run the job and delete only owned failed outputs. */
    private void submit(double id, String output, Promise promise, Operation operation) {
        if (jobs.containsKey(id)) {
            promise.reject("E_SESSION", "Duplicate session");
            return;
        }
        Job job = new Job();
        jobs.put(id, job);
        worker.execute(() -> {
            File file = new File(output);
            boolean owned = false, success = false;
            Exception failure = null;
            try {
                if (!job.cancelled) {
                    if (!file.isAbsolute() || !file.createNewFile())
                        throw new IOException("Expected new local output");
                    owned = true;
                    operation.run(job, file);
                    success = file.length() > 0;
                }
            } catch (Exception e) {
                failure = e;
            } finally {
                synchronized (this) { jobs.remove(id); }
                if (owned && (!success || job.cancelled)) file.delete();
                if (job.cancelled) promise.resolve(255);
                else if (failure != null) promise.reject("E_TRANSFORM", failure);
                else promise.resolve(success ? 0 : 1);
            }
        });
    }

    /** Decode the closest available frame and write a JPEG, releasing the bitmap immediately. */
    private static void thumbnail(String input, File file, long time) throws IOException {
        MediaMetadataRetriever reader = new MediaMetadataRetriever();
        try (FileOutputStream stream = new FileOutputStream(file)) {
            reader.setDataSource(input);
            Bitmap frame = reader.getFrameAtTime(time, MediaMetadataRetriever.OPTION_CLOSEST);
            if (frame == null) throw new IOException("No video frame");
            try {
                if (!frame.compress(Bitmap.CompressFormat.JPEG, 92, stream))
                    throw new IOException("JPEG encoding failed");
            } finally { frame.recycle(); }
        } finally { reader.release(); }
    }

    private static int number(MediaFormat format, String key) {
        return format.containsKey(key) ? format.getInteger(key) : 0;
    }

    /** Copy the first compatible H.264/AAC tracks without re-encoding. */
    private void mux(double id, String input, File output, boolean mp4, Job job) throws IOException {
        MediaExtractor source = new MediaExtractor();
        try {
            source.setDataSource(input);
            int video = -1, audio = -1;
            for (int i = 0; i < source.getTrackCount(); i++) {
                String mime = source.getTrackFormat(i).getString(MediaFormat.KEY_MIME);
                if (mp4 && video < 0 && "video/avc".equals(mime)) video = i;
                if (!job.mute && audio < 0 && "audio/mp4a-latm".equals(mime)) audio = i;
            }
            if (mp4 ? video < 0 : audio < 0) throw new IOException("Required H.264 or AAC track missing");
            if (mp4 && !job.mute && audio < 0) {
                for (int i = 0; i < source.getTrackCount(); i++)
                    if (source.getTrackFormat(i).getString(MediaFormat.KEY_MIME).startsWith("audio/"))
                        throw new IOException("Audio must be AAC");
            }
            MediaMuxer sink = new MediaMuxer(output.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            try {
                int[] tracks = new int[source.getTrackCount()];
                int capacity = 1024 * 1024;
                for (int i : new int[]{video, audio}) {
                    if (i < 0) continue;
                    MediaFormat format = source.getTrackFormat(i);
                    if (i == video) sink.setOrientationHint(number(format, MediaFormat.KEY_ROTATION));
                    capacity = Math.max(capacity, number(format, MediaFormat.KEY_MAX_INPUT_SIZE));
                    tracks[i] = sink.addTrack(format);
                    source.selectTrack(i);
                }
                // Passthrough needs a decodable first sample. Keep audio on the same timeline.
                if (job.start > 0) source.seekTo(job.start, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                // Rebase selected streams to the first sample while preserving relative timestamps.
                long base = source.getSampleTime();
                ByteBuffer buffer = ByteBuffer.allocateDirect(Math.min(capacity, 64 << 20));
                MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
                long frames = 0, bytes = 0, elapsed = 0, last = -250000;
                sink.start();
                while (!job.cancelled && source.getSampleTrackIndex() >= 0) {
                    int i = source.getSampleTrackIndex();
                    long pts = source.getSampleTime();
                    if (pts >= job.end) break;
                    if (Build.VERSION.SDK_INT >= 28 && source.getSampleSize() > buffer.capacity()) {
                        if (source.getSampleSize() > (64 << 20)) throw new IOException("Sample too large");
                        buffer = ByteBuffer.allocateDirect((int) source.getSampleSize());
                    }
                    buffer.clear();
                    int size = source.readSampleData(buffer, 0);
                    if (size < 0) throw new IOException("Unreadable sample");
                    boolean sync = (source.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0;
                    if (i == video && frames++ == 0 && !sync) throw new IOException("Missing keyframe");
                    info.set(0, size, pts - base, sync ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0);
                    sink.writeSampleData(tracks[i], buffer, info);
                    bytes += size;
                    elapsed = Math.max(elapsed, pts - base);
                    if (elapsed - last >= 250000) {
                        progress(id, frames, elapsed, bytes);
                        last = elapsed;
                    }
                    if (!source.advance()) break;
                }
                if (bytes == 0 || (mp4 && frames == 0) || job.start >= elapsed + base + 1 && job.start > base && source.getSampleTrackIndex() < 0)
                    throw new IOException("Empty range");
                sink.stop();
                if (!job.cancelled) progress(id, frames, elapsed, output.length());
            } finally { sink.release(); }
        } finally { source.release(); }
    }

    /** Read track and container metadata on the serial media worker. */
    @Override public void probe(String path, Promise promise) {
        worker.execute(() -> {
            MediaExtractor source = new MediaExtractor();
            MediaMetadataRetriever reader = new MediaMetadataRetriever();
            try {
                if (!new File(path).isAbsolute()) throw new IOException("Expected local file");
                source.setDataSource(path);
                reader.setDataSource(path);
                JSONArray streams = new JSONArray();
                long duration = -1;
                for (int i = 0; i < source.getTrackCount(); i++) {
                    MediaFormat f = source.getTrackFormat(i);
                    String[] mime = f.getString(MediaFormat.KEY_MIME).split("/", 2);
                    String codec = mime[1].equals("avc") ? "h264" : mime[1].equals("mp4a-latm") ? "aac" : mime[1];
                    if (f.containsKey("durationUs")) duration = Math.max(duration, f.getLong("durationUs"));
                    streams.put(new JSONObject().put("index", i).put("type", mime[0]).put("codec", codec)
                        .put("width", number(f, "width")).put("height", number(f, "height"))
                        .put("sampleRate", number(f, "sample-rate")).put("channels", number(f, "channel-count"))
                        .put("rotation", f.containsKey("rotation-degrees") ? number(f, "rotation-degrees") : JSONObject.NULL));
                }
                String format = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE);
                promise.resolve(new JSONObject().put("format", format == null ? "unknown" : format)
                    .put("durationUs", duration < 0 ? JSONObject.NULL : duration).put("streams", streams).toString());
            } catch (Exception e) { promise.reject("E_PROBE", e); }
            finally {
                source.release();
                try { reader.release(); } catch (IOException ignored) {}
            }
        });
    }
}
