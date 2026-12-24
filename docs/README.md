# Media Forge documentation

Edit guide.md for the Learn tab or reference.md for the API Reference tab. The generator reads one page per top-level heading, with a page name, navigation group and title separated by vertical bars. The first line of a page is its description. Keep each paragraph on one line. Leave a blank line after a table. Use second-level headings for the page outline and third-level headings for methods and types.

## Package reference format

reference.md follows the layout of the Expo SDK reference, such as https://docs.expo.dev/versions/latest/sdk/captureRef/. Each package page has the package name as its title, a one-line description, a `!package <npm name> | <platforms> | <badges>` line, an introduction, then Installation, Usage, API, Methods and Types sections.

- A method heading is its signature in code, such as ``### `Media.probe(path, engine)` ``. Its anchor is the name alone, `#media-probe`, and the outline shows `Media.probe()`.
- Follow a method heading with a Parameter, Type and Description table, one sentence on what it does, and a `**Returns:**` line. Mark optional parameters with ` (optional)` after the name and end the description with `Default: <value>`.
- Describe a type with a Property, Type and Description table. Escape a vertical bar inside a cell as `\|`.
- A fenced block with the language `install` and a package spec renders a terminal with npm, yarn, pnpm and bun tabs.

The old helpers, pipeline, transform and probe pages are generated as redirects to their new anchors in api.html. Update `moved` in build.py if an anchor they point to changes. The build fails when a redirect target is missing or two headings on a page share an anchor.

## Build and check

Run `npm run docs` with Python 3.9+. It builds the site into dist/docs with `python3 docs/build.py` and then runs `python3 docs/check.py`, which fails on a missing page, asset or anchor and when the installation page does not name the version in the root package.json. Add `--external` to request each external URL once. Failures there are reported but only fail the check with `--strict`, because some hosts refuse automated requests. The Docs workflow runs the build and the external check on pull requests and pushes that touch docs. It never deploys.

Preview with `python3 -m http.server 8080 --directory dist/docs`. The build uses only the Python standard library. The static site uses relative links and no external runtime assets.

## Publish approved changes

GitHub Pages serves the root of the gh-pages branch at https://divyansh0908.github.io/react-native-ffmpeg-classic/. Only the repository owner publishes, and only from a commit that has been reviewed and merged.

1. Check out the merged commit and run `npm run docs`.
2. Copy only the contents of dist/docs, including .nojekyll, into a clean worktree of gh-pages: `git worktree add ../gh-pages gh-pages`, remove its files, then copy dist/docs/. into it.
3. Review `git status` and `git diff --stat` in that worktree. Commit with a message that names the source commit, for example `docs: publish site from <sha>`, and push gh-pages.
4. Open the site after the pages-build-deployment run finishes and spot-check the changed pages on desktop and mobile widths.

Never publish the parent dist directory, which contains local build outputs and package tarballs.
