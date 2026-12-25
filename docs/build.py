"""Render self-contained GitHub Pages documentation with Python 3.9+."""
import hashlib
import json
import re
from html import escape
from pathlib import Path
from shutil import copyfile

root = Path(__file__).resolve().parent
version = json.loads((root.parent / 'package.json').read_text())['version']
repo = 'https://github.com/divyansh0908/react-native-ffmpeg-classic'
out = root.parent / 'dist' / 'docs'
out.mkdir(parents=True, exist_ok=True)
(out / '.nojekyll').touch()
for asset in ('style.css', 'docs.js', 'scene.svg', 'banner.svg', 'mark.svg'):
    copyfile(root / asset, out / asset)
# GitHub Pages lets browsers cache files for ten minutes. A stamp from the
# sources makes every published change load matching scripts and styles.
stamp = hashlib.sha256(b''.join((root / f).read_bytes() for f in (
    'build.py', 'docs.js', 'style.css', 'guide.md', 'reference.md', '../package.json'))).hexdigest()[:10]

pages = []
for source in ('guide', 'reference'):
    for part in re.split(r'^# ', (root / f'{source}.md').read_text(), flags=re.M)[1:]:
        header, body = part.split('\n', 1)
        pages.append((*header.split(' | '), body.strip(), source))

# Pages that moved into the package references. Each old anchor maps to its new
# one, and '' is where the old page itself now lives.
moved = {
    'helpers': {'': 'media-video-compress', 'compress': 'media-video-compress', 'trim': 'media-video-trim',
                'crop': 'media-video-crop', 'rotate': 'media-video-rotate', 'resize': 'media-video-resize',
                'merge': 'media-video-merge', 'shared-options': 'videooptions'},
    'pipeline': {'': 'media-pipeline', 'branch-a-pipeline': 'pipeline-methods', 'methods': 'pipeline-methods',
                 'execution-order': 'media-pipeline'},
    'transform': {'': 'media-transform', 'request': 'request', 'profiles': 'profile',
                  'shortcuts': 'media-extractaudio', 'edit-parameters': 'edit'},
    'probe': {'': 'media-probe', 'probe': 'media-probe', 'capabilities': 'media-capabilities',
              'diagnostics': 'media-getbuildinfo'},
}

# Links that leave the docs open in a new tab; docs pages stay in the same tab.
NEW_TAB = ' target="_blank" rel="noopener"'

TOKEN = re.compile(r'\[((?:`[^`]*`|[^\]`])+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*(.+?)\*\*')


def inline(s):
    """Links, code spans and bold. Code spans are never parsed further."""
    html, last = [], 0
    for m in TOKEN.finditer(s):
        html.append(escape(s[last:m.start()]))
        if m[1] is not None:
            away = NEW_TAB if re.match(r'https?://', m[2]) else ''
            html.append(f'<a href="{escape(m[2])}"{away}>{inline(m[1])}</a>')
        elif m[3] is not None:
            html.append(f'<code>{escape(m[3])}</code>')
        else:
            html.append(f'<strong>{inline(m[4])}</strong>')
        last = m.end()
    html.append(escape(s[last:]))
    return ''.join(html)


def slug(heading):
    """Anchor for a heading. A signature such as `probe(path)` keeps only its name."""
    name = heading.replace('`', '').split('(')[0]
    return re.sub('[^a-z0-9]+', '-', name.lower()).strip('-')


COPY = ('<button class="copy" aria-label="Copy code">'
        '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>'
        '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>'
        '<span>Copy</span></button>')


def block(code, lang):
    """Render a fenced sample with lightweight TypeScript highlighting."""
    clean = escape(code, quote=False)
    if lang in ('ts', 'tsx'):
        def paint(m):
            return f'<span class="s{m.lastindex}">{m[0]}</span>'
        clean = re.sub(r"(//.*)|('[^']*')|(\b(?:function|const|let|return|import|from|async|await|if|new|throw|export|default|type|true|false|try|catch|for|of|null)\b)|(\b[\d_]+\b)|(\w+(?=\())", paint, clean)
    label = 'TypeScript' if lang in ('ts', 'tsx') else 'Terminal'
    return f'<div class="sample"><div><span>{label}</span>{COPY}</div><pre><code>{clean}</code></pre></div>'


managers = {'npm': 'npm install --save-exact', 'yarn': 'yarn add --exact',
            'pnpm': 'pnpm add --save-exact', 'bun': 'bun add --exact'}


def install(packages):
    """One terminal with a tab per package manager, like the Expo docs."""
    tabs = ''.join(f'<button role="tab" data-pm="{pm}" aria-selected="{str(pm == "npm").lower()}">{pm}</button>' for pm in managers)
    panes = ''.join(f'<pre data-pm="{pm}"{"" if pm == "npm" else " hidden"}><code>{escape(cmd)} {escape(packages)}</code></pre>' for pm, cmd in managers.items())
    return (f'<div class="sample pm"><div><span>Terminal</span><span class="managers" role="tablist" aria-label="Package manager">{tabs}</span>'
            f'{COPY}</div>{panes}</div>')


def package(spec):
    """Package header: platform badges, source links and the recommended version."""
    name, *badges = [v.strip() for v in spec.split('|')]
    platforms = [p.strip() for p in badges.pop(0).split(',')]
    pills = ''.join(f'<span class="badge {p.lower()}">{escape(p)}</span>' for p in platforms)
    pills += ''.join(f'<span class="badge">{escape(b)}</span>' for b in badges)
    return (f'<div class="package"><div class="badges">{pills}</div><div class="links">'
            f'<a href="{repo}"{NEW_TAB}>GitHub ↗</a><a href="https://www.npmjs.com/package/{name}"{NEW_TAB}>npm ↗</a>'
            f'<span>Recommended version: <code>{version}</code></span></div></div>')


def cells(row):
    """Split table cells without treating escaped pipes as separators."""
    return [c.strip().replace('\\|', '|') for c in re.split(r'(?<!\\)\|', row.strip())[1:-1]]


def table(rows):
    """Render a documentation table, preserving the first row as headers."""
    html = ''
    for i, row in enumerate(r for r in rows if not re.fullmatch(r'\|(\s*:?-+:?\s*\|)+', r.strip())):
        cell = 'th' if i == 0 else 'td'
        values = [inline(v) for v in cells(row)]
        if i and values:
            values[0] = values[0].replace(' (optional)', ' <small>(optional)</small>')
        html += '<tr>' + ''.join(f'<{cell}>{v}</{cell}>' for v in values) + '</tr>'
    # Parameter and property tables keep names and headers on one line.
    kind = ' api' if cells(rows[0])[:1] in (['Parameter'], ['Property']) else ''
    return f'<div class="table{kind}"><table>' + html + '</table></div>'


def article(body):
    """Render page content and collect outline links and searchable sections."""
    parts, toc, ids, sections = [], [], set(), [['', '', []]]
    lines = iter(body.splitlines())
    for line in lines:
        if not line:
            continue
        heading = re.match(r'(#{2,3}) (.+)', line)
        if heading:
            level, text = len(heading[1]), heading[2]
            anchor = slug(text)
            if anchor in ids:
                raise ValueError('Duplicate heading anchor ' + anchor)
            ids.add(anchor)
            parts.append(f'<h{level} id="{anchor}"><a href="#{anchor}">{inline(text)}</a></h{level}>')
            # Like Expo, the outline names a method without its parameters.
            plain = text.replace('`', '')
            label = f'`{plain.split("(")[0]}()`' if '(' in plain and text.startswith('`') else text
            toc.append(f'<a href="#{anchor}"{" class=sub" if level == 3 else ""}>{inline(label)}</a>')
            sections.append([text.replace('`', ''), anchor, []])
            continue
        if not line.startswith(('```', '!')):
            sections[-1][2].append(line)
        if line.startswith('```'):
            code = '\n'.join(iter(lambda: next(lines), '```'))
            sections[-1][2].append(code)
            parts.append(install(' '.join(code.split())) if line[3:] == 'install' else block(code, line[3:]))
        elif line.startswith('|'):
            rows = [line]
            for row in lines:
                if not row.startswith('|'):
                    if row: raise ValueError('Insert blank line before ' + row)
                    break
                rows.append(row)
            sections[-1][2].extend(rows[1:])
            parts.append(table(rows))
        elif line.startswith('> '):
            parts.append('<aside>'+inline(line[2:])+'</aside>')
        elif line.startswith('!package '):
            parts.append(package(line[9:]))
        elif line == '!art':
            parts.append('<div class="scene"><img src="banner.svg" alt="Layered mountains at sunset in a video editing timeline"></div><div class="cards"><a href="installation.html">Install Media Forge <span>→</span></a><a href="api.html">Explore the API <span>→</span></a></div>')
        elif line == '!trim':
            parts.append("""<div id="editor"><div class="times"><label for="start">Start <output>1.0s</output></label><strong>5.0s selected</strong><label for="end">End <output>6.0s</output></label></div>
<div class="timeline"><div class="selection"></div><input id="start" type="range" min="0" max="10000" step="100" value="1000"><input id="end" type="range" min="0" max="10000" step="100" value="6000"></div></div>""")
            parts.append(block("""import Media from 'react-native-media-forge';

export function trimClip(input: string, output: string) {
  return Media.video.trim(input, output, 1000, 6000).result;
}""",'ts'))
        else:
            parts.append('<p>'+inline(line)+'</p>')
    search = [[h, a, ' '.join(text)] for h, a, text in sections]
    return ''.join(parts), ''.join(toc), ids, search

index, anchors = [], {}
for i, (key, group, title, body, source) in enumerate(pages):
    content, toc, anchors[key], search = article(body)
    index.append([key, title, group, search])
    nav = ''
    last = None
    for k, g, t, _, src in pages:
        if src != source: continue
        if last != g:
            nav += f'<h3>{g}</h3>'
            last = g
        attr = ' aria-current="page"' if key == k else ''
        nav += f'<a href="{k}.html"{attr}>{t}</a>'
    def link(j, label):
        if not 0 <= j < len(pages): return '<span></span>'
        k, _, t, *_ = pages[j]
        return f'<a href="{k}.html"><small>{label}</small>{t}</a>'
    learn, api = ('active','') if source == 'guide' else ('','active')
    crumb = '<a href="index.html">Learn</a>' if source == 'guide' else '<a href="api.html">API Reference</a>'
    description = re.sub(r'[`*]|\[([^\]]+)\]\([^)]+\)', r'\1', body.splitlines()[0])
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · React Native Media Forge</title><meta name="description" content="{escape(description)}">
<link rel="icon" href="mark.svg"><link rel="stylesheet" href="style.css?v={stamp}"><script defer src="search.js?v={stamp}"></script><script defer src="docs.js?v={stamp}"></script></head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header><div class="bar">
<button id="menu" aria-label="Toggle navigation" aria-expanded="false" aria-controls="nav">☰</button>
<a class="brand" href="index.html"><img src="mark.svg" alt="">Media Forge</a><span class="tag">{version}</span>
<button id="search" aria-label="Search docs"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>Search docs</span><kbd>Ctrl K</kbd></button>
<a class="github" href="{repo}"{NEW_TAB} aria-label="GitHub repository, opens in a new tab"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.15 1.72 1.15 1 .72 2.62.99 3.26.75.1-.73.39-1.23.71-1.51-2.5-.29-5.12-1.25-5.12-5.56 0-1.23.44-2.23 1.16-3.02-.12-.28-.5-1.43.11-2.98 0 0 .95-.31 3.09 1.15a10.7 10.7 0 0 1 5.63 0c2.15-1.46 3.09-1.15 3.09-1.15.62 1.55.23 2.7.12 2.98.72.79 1.16 1.79 1.16 3.02 0 4.32-2.63 5.27-5.14 5.55.41.35.77 1.03.77 2.08v3.06c0 .3.2.65.77.54A11.25 11.25 0 0 0 12 .75Z"/></svg><span>GitHub ↗</span></a>
<button id="theme" aria-label="Toggle dark mode">☾</button></div></header>
<div class="layout"><nav id="nav"><div class="tabs"><a class="{learn}" href="index.html">Learn</a><a class="{api}" href="api.html">API Reference</a></div>{nav}
<h3>Resources</h3><a href="{repo}"{NEW_TAB}>GitHub ↗</a><a href="https://www.npmjs.com/package/react-native-media-forge"{NEW_TAB}>Core on npm ↗</a><a href="https://www.npmjs.com/package/react-native-media-forge-ffmpeg"{NEW_TAB}>Plugin on npm ↗</a></nav>
<main id="content"><div class="crumb">{crumb} <span>›</span> {group}</div><h1>{title}</h1>{content}
<footer>{link(i-1,'← Previous')}{link(i+1,'Next →')}</footer></main>
<div class="toc"><h3>On this page</h3>{toc}</div></div>
<dialog aria-label="Search documentation"><div><input placeholder="Search guides and methods" type="search" aria-label="Search query"><button id="close">Esc</button></div><section></section></dialog>
</body></html>"""
    (out / f'{key}.html').write_text(html)

# Keep published links to the old reference pages working.
for old, targets in moved.items():
    if old in anchors:
        raise ValueError(f'{old}.html is both a page and a redirect')
    missing = [a for a in targets.values() if a not in anchors['api']]
    if missing:
        raise ValueError(f'{old}.html redirects to missing anchors: {missing}')
    default = 'api.html#' + targets['']
    (out / f'{old}.html').write_text(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Moved · React Native Media Forge</title>
<meta name="robots" content="noindex"><link rel="canonical" href="{default}"><meta http-equiv="refresh" content="0; url={default}">
<script>const moved = {json.dumps(targets)}; location.replace('api.html#' + (moved[location.hash.slice(1)] || moved['']));</script></head>
<body><p>This page moved to the <a href="{default}">react-native-media-forge API reference</a>.</p></body></html>""")

(out / 'search.js').write_text('const docsIndex = '+json.dumps(index)+';')
print('Built', len(pages), 'documentation pages and', len(moved), 'redirects in', out)
