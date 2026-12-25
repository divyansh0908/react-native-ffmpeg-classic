"""Check the built documentation in dist/docs for broken links.

Run `python3 docs/build.py` first. Every local href and src must name a file
in the build, and every fragment must match an id on the target page. Pass
--external to also request each external URL once. External failures are
reported but only fail the check with --strict, because some hosts refuse
automated requests.
"""
import json
import sys
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urldefrag, urlparse

site = Path(__file__).resolve().parent.parent / 'dist' / 'docs'
external = '--external' in sys.argv
strict = '--strict' in sys.argv


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.links = set(), []
        self.github_header, self.nav_links = [], []
        self.in_nav = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'nav':
            self.in_nav = True
        if tag == 'a':
            if 'github' in attrs.get('class', '').split():
                self.github_header.append((attrs.get('href'), attrs.get('aria-label', '')))
            if self.in_nav:
                self.nav_links.append(attrs.get('href'))
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        for key in ('href', 'src'):
            if attrs.get(key) is not None:
                self.links.append(attrs[key])

    def handle_endtag(self, tag):
        if tag == 'nav':
            self.in_nav = False


def parse(path):
    page = Page()
    page.feed(path.read_text())
    return page


def reachable(url):
    # npmjs.com refuses automated requests. Ask the registry for the package.
    if url.startswith('https://www.npmjs.com/package/'):
        url = 'https://registry.npmjs.org/' + url.split('/package/', 1)[1]
    for method in ('HEAD', 'GET'):
        request = urllib.request.Request(url, method=method, headers={'User-Agent': 'docs-link-check'})
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                return response.status < 400, response.status
        except urllib.error.HTTPError as error:
            if method == 'GET' or error.code not in (403, 405):
                return False, error.code
        except OSError as error:
            return False, str(error)
    return False, 'unreachable'


def main():
    pages = sorted(site.glob('*.html'))
    if not pages:
        sys.exit(f'No pages in {site}. Run python3 docs/build.py first.')
    parsed = {path.name: parse(path) for path in pages}
    errors, remote = [], {}
    repo = 'https://github.com/divyansh0908/react-native-ffmpeg-classic'
    for name, page in parsed.items():
        # Redirects have no shared header or navigation menu.
        if 'content' in page.ids:
            if len(page.github_header) != 1 or not any(
                url == repo and 'GitHub' in label for url, label in page.github_header
            ):
                errors.append(f'{name}: missing accessible GitHub header link')
            if repo not in page.nav_links:
                errors.append(f'{name}: missing GitHub navigation link')
        for link in page.links:
            url, fragment = urldefrag(link)
            scheme = urlparse(url).scheme
            if scheme in ('http', 'https'):
                remote.setdefault(url, name)
                continue
            if scheme:
                continue
            target = unquote(urlparse(url).path) or name
            if not (site / target).is_file():
                errors.append(f'{name}: missing file {link}')
            elif fragment and target.endswith('.html') and fragment not in parsed[target].ids:
                errors.append(f'{name}: missing anchor {link}')
    version = json.loads((site.parent.parent / 'package.json').read_text())['version']
    if f'@{version}' not in (site / 'installation.html').read_text():
        errors.append(f'installation.html: does not name version {version}')
    for required in ('search.js', 'docs.js', 'style.css', 'banner.svg', '.nojekyll'):
        if not (site / required).is_file():
            errors.append(f'missing {required}')
    # Both entry points must show the same repository-owned introduction banner.
    if 'banner.svg' not in parsed['index.html'].links:
        errors.append('index.html: missing shared banner')
    if '](docs/banner.svg)' not in (site.parent.parent / 'README.md').read_text():
        errors.append('README.md: missing shared banner')
    warnings = []
    if external:
        for url, name in sorted(remote.items()):
            ok, status = reachable(url)
            if not ok:
                warnings.append(f'{name}: {url} returned {status}')
    for line in dict.fromkeys(errors + warnings):
        print(line)
    checked = sum(len(p.links) for p in parsed.values())
    print(f'Checked {checked} links on {len(pages)} pages, {len(remote)} external URLs'
          + (' requested' if external else ' skipped'))
    if errors or (strict and warnings):
        sys.exit(1)


main()
