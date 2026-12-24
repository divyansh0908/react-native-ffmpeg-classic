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

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        for key in ('href', 'src'):
            if attrs.get(key) is not None:
                self.links.append(attrs[key])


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
    for name, page in parsed.items():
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
    for required in ('search.js', 'docs.js', 'style.css', '.nojekyll'):
        if not (site / required).is_file():
            errors.append(f'missing {required}')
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
