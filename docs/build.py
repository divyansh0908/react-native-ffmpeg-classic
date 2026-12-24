"""Render self-contained GitHub Pages documentation with Python 3.9+."""
import json
import re
from html import escape
from pathlib import Path
from shutil import copyfile

root = Path(__file__).resolve().parent
version = json.loads((root.parent / 'package.json').read_text())['version']
out = root.parent / 'dist' / 'docs'
out.mkdir(parents=True, exist_ok=True)
(out / '.nojekyll').touch()
for asset in ('style.css', 'docs.js', 'scene.svg', 'mark.svg'):
    copyfile(root / asset, out / asset)

pages = []
for source in ('guide', 'reference'):
    for part in re.split(r'^# ', (root / f'{source}.md').read_text(), flags=re.M)[1:]:
        header, body = part.split('\n', 1)
        pages.append((*header.split(' | '), body.strip(), source))

def inline(s):
    s = re.sub(r'`([^`]+)`', r'<code>\1</code>', escape(s))
    return re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'<a href="\2">\1</a>', s)

def block(code, lang):
    clean = escape(code, quote=False)
    if lang == 'ts':
        def paint(m):
            return f'<span class="s{m.lastindex}">{m[0]}</span>'
        clean = re.sub(r"(//.*)|('[^']*')|(\b(?:function|const|let|return|import|from|async|await|if|new|throw|export|type|true|false|try|catch|for|of)\b)|(\b[\d_]+\b)|(\w+(?=\())", paint, clean)
    label = 'TypeScript' if lang == 'ts' else 'Terminal'
    return f'<div class="sample"><div><span>{label}</span><button class="copy">Copy</button></div><pre><code>{clean}</code></pre></div>'

def article(body):
    parts, toc = [], []
    lines = iter(body.splitlines())
    for line in lines:
        if not line:
            continue
        if line.startswith('## '):
            text = line[3:]
            slug = re.sub('[^a-z0-9]+', '-', text.lower()).strip('-')
            parts.append(f'<h2 id="{slug}"><a href="#{slug}">{text}</a></h2>')
            toc.append(f'<a href="#{slug}">{text}</a>')
        elif line.startswith('```'):
            parts.append(block('\n'.join(iter(lambda: next(lines), '```')), line[3:]))
        elif line.startswith('|'):
            rows = [line]
            for row in lines:
                if not row.startswith('|'):
                    if row: raise ValueError('Insert blank line before ' + row)
                    break
                rows.append(row)
            table = ''
            for i, row in enumerate(rows):
                cell = 'th' if i == 0 else 'td'
                table += '<tr>' + ''.join(f'<{cell}>{inline(v.strip())}</{cell}>' for v in row.strip('|').split('|')) + '</tr>'
            parts.append('<div class="table"><table>'+table+'</table></div>')
        elif line.startswith('> '):
            parts.append('<aside>'+inline(line[2:])+'</aside>')
        elif line == '!art':
            parts.append('<div class="scene"><img src="scene.svg" alt="Layered mountains at sunset in a video editing timeline"><div class="track"><b></b></div></div><div class="cards"><a href="installation.html">Install Media Forge <span>→</span></a><a href="api.html">Explore the API <span>→</span></a></div>')
        elif line == '!trim':
            parts.append("""<div id="editor"><div class="times"><label for="start">Start <output>1.0s</output></label><strong>5.0s selected</strong><label for="end">End <output>6.0s</output></label></div>
<div class="timeline"><div class="selection"></div><input id="start" type="range" min="0" max="10000" step="100" value="1000"><input id="end" type="range" min="0" max="10000" step="100" value="6000"></div></div>""")
            parts.append(block("""import Media from 'react-native-media-forge';

export function trimClip(input: string, output: string) {
  return Media.video.trim(input, output, 1000, 6000).result;
}""",'ts'))
        else:
            parts.append('<p>'+inline(line)+'</p>')
    return ''.join(parts), ''.join(toc)

index = []
for i, (key, group, title, body, source) in enumerate(pages):
    content, toc = article(body)
    index.append([key, title, group, body])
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
    html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · React Native Media Forge</title><meta name="description" content="{escape(body.splitlines()[0])}">
<link rel="icon" href="mark.svg"><link rel="stylesheet" href="style.css"><script defer src="search.js"></script><script defer src="docs.js"></script></head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header><div class="bar">
<button id="menu" aria-label="Toggle navigation" aria-expanded="false" aria-controls="nav">☰</button>
<a class="brand" href="index.html"><img src="mark.svg" alt="">Media Forge</a><span class="tag">{version}</span>
<button id="search" aria-label="Search docs"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>Search docs</span><kbd>Ctrl K</kbd></button>
<a class="github" href="https://github.com/divyansh0908/react-native-ffmpeg-classic" aria-label="GitHub repository">GitHub ↗</a>
<button id="theme" aria-label="Toggle dark mode">☾</button></div></header>
<div class="layout"><nav id="nav"><div class="tabs"><a class="{learn}" href="index.html">Learn</a><a class="{api}" href="api.html">API Reference</a></div>{nav}
<h3>Resources</h3><a href="https://www.npmjs.com/package/react-native-media-forge">Core on npm ↗</a><a href="https://www.npmjs.com/package/react-native-media-forge-ffmpeg">Plugin on npm ↗</a></nav>
<main id="content"><div class="crumb"><a href="index.html">Docs</a> <span>›</span> {group}</div><h1>{title}</h1>{content}
<footer>{link(i-1,'← Previous')}{link(i+1,'Next →')}</footer></main>
<div class="toc"><h3>On this page</h3>{toc}</div></div>
<dialog aria-label="Search documentation"><div><input placeholder="Search guides and methods" type="search" aria-label="Search query"><button id="close">Esc</button></div><section></section></dialog>
</body></html>"""
    (out / f'{key}.html').write_text(html)
(out / 'search.js').write_text('const docsIndex = '+json.dumps(index)+';')
print('Built',len(pages),'documentation pages in',out)
