# Media Forge documentation

Edit guide.md or reference.md. The generator reads one page per top-level heading, with a page name, navigation group and title separated by vertical bars. Keep each paragraph on one line. Leave a blank line after a table. Use second-level headings for the page outline.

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
