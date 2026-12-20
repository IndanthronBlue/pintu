"""Repack the five public downloads after editing tutorial materials."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
src = root / 'src/tutorial'
files = json.loads((src / 'files.json').read_text(encoding='utf-8'))
inputs = {f['name']: (src / 'practice' / f['name']).read_bytes() for f in files}
for name, data in inputs.items():
    if name.endswith('.dylayout'):
        layout = json.loads(data)['doc']
        if layout['layers'] or layout['tray'] or layout['bg']['photo']:
            raise ValueError('The public layout must not contain photos')
with ZipFile(root / 'tutorial/practice.zip', 'w') as archive:
    for name, data in inputs.items():
        info = ZipInfo('教程配套/' + name)
        info.create_system = 3
        archive.writestr(info, data, compress_type=ZIP_DEFLATED)
