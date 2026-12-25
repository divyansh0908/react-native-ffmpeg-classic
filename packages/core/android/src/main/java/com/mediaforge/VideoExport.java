package com.mediaforge;

import android.content.Context;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Handler;
import android.os.HandlerThread;
import androidx.media3.common.Effect;
import androidx.media3.common.util.Clock;
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector;
import androidx.media3.exoplayer.mediacodec.MediaCodecInfo;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.effect.Crop;
import androidx.media3.effect.Presentation;
import androidx.media3.effect.ScaleAndRotateTransformation;
import androidx.media3.transformer.*;
import com.facebook.react.bridge.ReadableArray;
import java.io.File;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.function.BooleanSupplier;

/** Media3 re-encoding pipeline. Instances belong to one export job only. */
@androidx.media3.common.util.UnstableApi
final class VideoExport {
    interface Progress {
        void report(long frames, long us, long bytes);
    }

    // Time is in milliseconds, geometry in display pixels and bitrate in bits per second.
    private int start, end, width, height, cropWidth, cropHeight, x, y, turns;
    private int bitrate = 3_000_000;
    private boolean mute;
    private long durationUs;

    private static int integer(ReadableArray edits, int index, int min, int max) {
        if (index >= edits.size() || edits.isNull(index))
            throw new IllegalArgumentException("Missing edit parameter");
        double value = edits.getDouble(index);
        if (!(value >= min && value <= max && value == Math.floor(value)))
            throw new IllegalArgumentException("Invalid edit at index " + index);
        return (int) value;
    }

    /** Parse the numeric plan defensively; reject duplicate instructions and out-of-range operands. */
    VideoExport(ReadableArray edits) {
        Set<Integer> seen = new HashSet<>();
        for (int i = 0; i < edits.size();) {
            int op = integer(edits, i++, 1, 17);
            if (!seen.add(op)) throw new IllegalArgumentException("Duplicate edit " + op);
            switch (op) {
                case 1:
                    start = integer(edits, i++, 0, 86_400_000);
                    end = integer(edits, i++, start + 1, 86_400_000);
                    break;
                case 8:
                    width = integer(edits, i++, 1, 8192);
                    height = integer(edits, i++, 1, 8192);
                    break;
                case 9:
                    cropWidth = integer(edits, i++, 1, 8192);
                    cropHeight = integer(edits, i++, 1, 8192);
                    x = integer(edits, i++, 0, 65535);
                    y = integer(edits, i++, 0, 65535);
                    break;
                case 10:
                    turns = integer(edits, i++, 1, 3);
                    break;
                case 16:
                    mute = true;
                    break;
                case 17:
                    bitrate = integer(edits, i++, 100_000, 100_000_000);
                    break;
                default:
                    throw new IllegalArgumentException("Unknown edit " + op);
            }
        }
    }

    /** Build effects in crop, clockwise rotation, then resize order. */
    private Effects effects(MediaFormat video) {
        List<Effect> list = new ArrayList<>();
        if (cropWidth != 0) {
            int rotation = video.containsKey(MediaFormat.KEY_ROTATION)
                ? video.getInteger(MediaFormat.KEY_ROTATION) : 0;
            boolean swap = rotation % 180 != 0;
            int w = video.getInteger(swap ? MediaFormat.KEY_HEIGHT : MediaFormat.KEY_WIDTH);
            int h = video.getInteger(swap ? MediaFormat.KEY_WIDTH : MediaFormat.KEY_HEIGHT);
            if (x > w - cropWidth || y > h - cropHeight)
                throw new IllegalArgumentException("Crop outside display bounds");
            // Display coordinates start at top left. Media3 uses normalized GL coordinates.
            list.add(new Crop(2f * x / w - 1, 2f * (x + cropWidth) / w - 1,
                1 - 2f * (y + cropHeight) / h, 1 - 2f * y / h));
        }
        if (turns != 0) list.add(new ScaleAndRotateTransformation.Builder()
            .setRotationDegrees(360 - turns * 90).build());
        if (width != 0) list.add(Presentation.createForWidthAndHeight(
            width, height, Presentation.LAYOUT_STRETCH_TO_FIT));
        return new Effects(Collections.emptyList(), list);
    }

    /** Validate the source container/codecs, build its clipped item and report audio presence. */
    private boolean addInput(File file, List<EditedMediaItem> items) throws IOException {
        if (!file.isAbsolute() || !file.isFile()) throw new IOException("Expected local input");
        MediaMetadataRetriever metadata = new MediaMetadataRetriever();
        try {
            metadata.setDataSource(file.getPath());
            if (!"video/mp4".equals(metadata.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE)))
                throw new IOException("Expected MP4 input");
        } finally { metadata.release(); }

        MediaExtractor source = new MediaExtractor();
        try {
            source.setDataSource(file.getPath());
            MediaFormat video = null;
            boolean audio = false;
            for (int i = 0; i < source.getTrackCount(); i++) {
                MediaFormat track = source.getTrackFormat(i);
                String mime = track.getString(MediaFormat.KEY_MIME);
                if (mime.startsWith("video/")) {
                    if (!MimeTypes.VIDEO_H264.equals(mime)) throw new IOException("Expected H.264");
                    if (video == null) video = track;
                } else if (mime.startsWith("audio/")) {
                    if (!MimeTypes.AUDIO_AAC.equals(mime)) throw new IOException("Expected AAC");
                    audio = true;
                }
            }
            if (video == null) throw new IOException("Missing video");
            long duration = video.getLong(MediaFormat.KEY_DURATION);
            MediaItem.Builder item = new MediaItem.Builder().setUri(Uri.fromFile(file));
            if (end != 0) {
                if (start * 1000L >= duration) throw new IOException("Empty range");
                item.setClippingConfiguration(new MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(start).setEndPositionMs(end).build());
                duration = Math.min(duration, end * 1000L) - start * 1000L;
            }
            durationUs += duration;
            items.add(new EditedMediaItem.Builder(item.build()).setRemoveAudio(mute)
                .setEffects(effects(video)).build());
            return audio;
        } finally { source.release(); }
    }

    /** Export the ordered composition and block the caller until completion or cancellation. */
    void run(Context context, ReadableArray inputs, File output, BooleanSupplier cancelled,
            Progress progress) throws Exception {
        if (inputs.size() < 1 || inputs.size() > 16 || (end != 0 && inputs.size() != 1))
            throw new IllegalArgumentException("Invalid input count for export");
        List<EditedMediaItem> items = new ArrayList<>();
        boolean audio = false;
        for (int i = 0; i < inputs.size(); i++) {
            if (cancelled.getAsBoolean()) return;
            boolean present = addInput(new File(inputs.getString(i)), items);
            if (i > 0 && !mute && audio != present) throw new IOException("Mixed audio presence");
            audio = present;
        }
        Composition composition = new Composition.Builder(
            new EditedMediaItemSequence.Builder(items).build()).build();

        // Keep the serial worker occupied while all Transformer calls share one looper.
        HandlerThread thread = new HandlerThread("MediaForgeExport");
        thread.start();
        Handler handler = new Handler(thread.getLooper());
        // Bridge the looper callbacks back to the module worker without blocking the looper.
        CompletableFuture<ExportResult> done = new CompletableFuture<>();
        try {
            handler.post(() -> {
                try {
                    DefaultEncoderFactory encoder = new DefaultEncoderFactory.Builder(context)
                        .setRequestedVideoEncoderSettings(new VideoEncoderSettings.Builder()
                            .setBitrate(bitrate).build()).build();
                    // Android 17's goldfish decoder can fail on the first input buffer.
                    // Prefer the system software codec on this emulator only.
                    Transformer.Builder builder = new Transformer.Builder(context);
                    if (android.os.Build.VERSION.SDK_INT == 37 && android.os.Build.PRODUCT.startsWith("sdk_gphone")) {
                        DefaultDecoderFactory decoder = new DefaultDecoderFactory.Builder(context)
                            .setMediaCodecSelector((mime, secure, tunnel) -> {
                                List<MediaCodecInfo> codecs = new ArrayList<>(
                                    MediaCodecSelector.DEFAULT.getDecoderInfos(mime, secure, tunnel));
                                codecs.sort(Comparator.comparing(codec -> codec.name.contains("goldfish")));
                                return codecs;
                            }).build();
                        builder.setAssetLoaderFactory(new DefaultAssetLoaderFactory(context, decoder, Clock.DEFAULT));
                    }
                    Transformer transformer = builder
                        .setLooper(handler.getLooper()).setEncoderFactory(encoder)
                        .setVideoMimeType(MimeTypes.VIDEO_H264).setAudioMimeType(MimeTypes.AUDIO_AAC)
                        .addListener(new Transformer.Listener() {
                            @Override public void onCompleted(Composition c, ExportResult result) {
                                done.complete(result);
                            }
                            @Override public void onError(Composition c, ExportResult result, ExportException e) {
                                done.completeExceptionally(e);
                            }
                        }).build();
                    transformer.start(composition, output.getPath());
                    handler.post(new Runnable() {
                        final ProgressHolder holder = new ProgressHolder();
                        @Override public void run() {
                            if (done.isDone()) return;
                            try {
                                if (cancelled.getAsBoolean()) {
                                    transformer.cancel();
                                    done.complete(null);
                                    return;
                                }
                                int state = transformer.getProgress(holder);
                                long us = state == Transformer.PROGRESS_STATE_AVAILABLE
                                    ? durationUs * holder.progress / 100 : 0;
                                progress.report(0, us, output.length());
                                handler.postDelayed(this, 200);
                            } catch (RuntimeException e) {
                                try { if (!cancelled.getAsBoolean()) transformer.cancel(); }
                                catch (RuntimeException cleanup) { e.addSuppressed(cleanup); }
                                finally { done.completeExceptionally(e); }
                            }
                        }
                    });
                } catch (RuntimeException e) { done.completeExceptionally(e); }
            });
            ExportResult result = done.join();
            if (result != null && !cancelled.getAsBoolean())
                progress.report(result.videoFrameCount, result.durationMs * 1000L, output.length());
        } finally { thread.quitSafely(); }
    }
}
