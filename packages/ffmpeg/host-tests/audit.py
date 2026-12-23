"""Reject new writable symbols in the pinned fftools object set on Linux."""
from pathlib import Path
import re
import subprocess

objects = Path('rnff.objects').read_text().split()
symbols = subprocess.check_output(['nm', *objects], text=True)
names = {re.sub(r'\.\d+$','',m) for m in re.findall(r'^\w+ [bBdD] (\S+)$',symbols,re.M)}
reviewed = set(Path(__file__).with_name('globals.txt').read_text().split())
unknown = names - reviewed
if not names or unknown:
    raise SystemExit(f'fftools global audit failed: {sorted(unknown)}')
print(f'Checked {len(names)} fftools data symbols')
