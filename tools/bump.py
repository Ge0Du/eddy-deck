"""Stamp every local JS/CSS URL in index.html with a version so browsers never mix old and new files.
Run before each commit:  python3 tools/bump.py"""
import re, time, pathlib, json
root = pathlib.Path(__file__).resolve().parent.parent
v = time.strftime('%Y%m%d%H%M%S')
html = (root / 'index.html').read_text()
# stylesheet + entry script
html = re.sub(r'href="css/style\.css(\?v=\w+)?"', f'href="css/style.css?v={v}"', html)
html = re.sub(r'src="js/main\.js(\?v=\w+)?"', f'src="js/main.js?v={v}"', html)
# import map: remap every module (local + vendor) to a versioned URL
mods = {'three': f'./vendor/three.module.min.js?v={v}'}
for p in sorted((root / 'js').glob('*.js')):
    mods[f'./js/{p.name}'] = f'./js/{p.name}?v={v}'
for p in sorted((root / 'vendor' / 'addons').glob('*.js')):
    mods[f'./vendor/addons/{p.name}'] = f'./vendor/addons/{p.name}?v={v}'
imap = '<script type="importmap">' + json.dumps({'imports': mods}) + '</script>'
html = re.sub(r'<script type="importmap">.*?</script>', imap, html, flags=re.S)
(root / 'index.html').write_text(html)
print('version', v)
