"""Make the three-file offline distribution from a matching release MP4."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
editor = dist / 'offline' / '叠映拼图.html'
guide = dist / 'offline' / '叠映拼图教程导航.html'
manifest = json.loads((root / 'src/tutorial/chapters.json').read_text(encoding='utf-8'))


def digest(stream):
    h = sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b''):
        h.update(block)
    return h.hexdigest()


def pack(video, output):
    if not editor.is_file() or not guide.is_file():
        raise SystemExit('先运行 npm run build 生成两个离线 HTML 文件。')
    files = {editor.name: editor, '叠映拼图使用教程.mp4': video, guide.name: guide}
    if output.suffix.lower() != '.zip' or output.resolve() in {p.resolve() for p in files.values()}:
        raise SystemExit('请选择单独的 ZIP 文件作为输出。')
    hashes = {}
    for name, path in files.items():
        with path.open('rb') as f:
            hashes[name] = digest(f)
    if hashes['叠映拼图使用教程.mp4'] != manifest['sha256']:
        raise SystemExit('MP4 与当前导航不匹配。请使用本版本的完整视频。')
    tag = '<meta name="dieying-video-sha256" content="' + manifest['sha256'] + '">'
    page = guide.read_text(encoding='utf-8')
    if str(manifest['duration']) not in page or tag not in page:
        raise SystemExit('导航已过期，请重新运行 npm run build。')
    output.parent.mkdir(exist_ok=True, parents=True)
    partial = output.with_suffix('.partial.zip')
    with ZipFile(partial, 'w') as archive:
        for name, path in files.items():
            entry = ZipInfo(name, (2026, 12, 20, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            entry.compress_type = ZIP_STORED if name.endswith('.mp4') else ZIP_DEFLATED
            with path.open('rb') as source, archive.open(entry, 'w') as dest:
                shutil.copyfileobj(source, dest, length=1024 * 1024)
    with ZipFile(partial) as archive:
        if archive.namelist() != list(files):
            raise ValueError('压缩包文件清单不一致')
        for name, expected in hashes.items():
            with archive.open(name) as stream:
                if digest(stream) != expected:
                    raise ValueError('校验失败 ' + name)
    partial.replace(output)
    with output.open('rb') as f:
        print(digest(f), output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('video', type=Path, help='本版本完整高清 MP4 文件')
    parser.add_argument('--output', type=Path, default=dist / 'dieying-offline-v1.4.zip')
    args = parser.parse_args()
    pack(args.video, args.output)
