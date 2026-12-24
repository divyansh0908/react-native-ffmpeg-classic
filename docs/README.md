# Media Forge documentation

Edit guide.md or reference.md. The generator reads one page per top-level heading, with a page name, navigation group and title separated by vertical bars. Keep each paragraph on one line. Leave a blank line after a table. Use second-level headings for the page outline.

Run `python3 docs/build.py` with Python 3.9+ and preview with `python3 -m http.server 8080 --directory dist/docs`. The build uses only the Python standard library. The static site uses relative links and no external runtime assets.

GitHub Pages serves the root of the gh-pages branch at https://divyansh0908.github.io/react-native-ffmpeg-classic/. Publish only the contents of dist/docs, including .nojekyll. Never publish the parent dist directory, which contains local build outputs.
