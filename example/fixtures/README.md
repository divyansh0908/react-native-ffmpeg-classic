fixture.mp4 is a two-second synthetic teal frame with silent audio for the
example smoke test only. Regenerate with a local FFmpeg CLI using

```sh
ffmpeg -f lavfi -i color=c=teal:s=160x120:r=5:d=2 -f lavfi -i anullsrc=r=16000:cl=mono:d=2 -c:v libx264 -profile:v baseline -g 5 -bsf:v filter_units=remove_types=6 -c:a aac -movflags +faststart fixture.mp4
```
