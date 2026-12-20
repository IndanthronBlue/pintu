"""Prepare only the explicitly supplied research evaluation files, in source order."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import re

import cv2 as cv
import numpy as np
import pyarrow.parquet as pq
from pycocotools import mask as mu

BIRDS = 'Bird Owl Heron Mockingbird Bittern Frogmouth Duck Grouse'.split()
MAMMALS = ('Cat Dog Deer Leopard Rabbit Tiger Sciuridae Bat Cheetah Giraffe Wolf Lion '
           'Kangaroo Monkey Reccoon Sheep').split()  # Keep the original label spelling.
FILES = {
    'cod': [
        ('test-00000-of-00002.parquet', '819e61b9528871fcb23a6704e58da816936d5261d6873fe11563de7d4fb00140'),
        ('test-00001-of-00002.parquet', '766acad0b8d6b3211cb14e62e5eb4fe4f277d20203e3e385793062a974ebc3e0')],
    'coco': [
        ('validation-00000-of-00002.parquet', 'f586419072cf214ac9a06cc3e7cc5f47edb61b9dd579765de22b8b604cb784d4'),
        ('validation-00001-of-00002.parquet', 'de1771b1187ac2e3820a29e76c07de5ed92e024a389cff31963a8c62257971ca')]
}


def prepare(dataset, src, out):
    items = []
    out.mkdir(parents=True, exist_ok=True)
    for filename, expected in FILES[dataset]:
        f = src / filename
        digest = sha256()
        with f.open('rb') as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(block)
        if digest.hexdigest() != expected:
            raise ValueError(f'Unexpected file version: {filename}')
        for batch in pq.ParquetFile(f).iter_batches(batch_size=32):
            for row in batch.to_pylist():
                if dataset == 'cod':
                    name = Path(row['image']['path']).stem
                    if not re.fullmatch(r'COD10K-[A-Za-z0-9_-]+', name):
                        continue
                    label = name.split('-')[5]
                    if label not in BIRDS + MAMMALS:
                        continue
                    group = 'bird' if label in BIRDS else 'mammal'
                    gt = row['mask']['bytes']
                    count = None
                else:
                    name = Path(row['file_name']).stem
                    if not name.isdigit():
                        raise ValueError('Expected a numeric COCO image ID')
                    # The pinned conversion has contiguous, zero-based category_id.
                    # This is not the sparse coco_category_id.
                    targets = [a for a in row['annotations'] if 14 <= a['category_id'] < 24 and not a['iscrowd']]
                    if not targets:
                        continue
                    label = targets[0]['category_id']
                    group = 'bird' if label == 14 else 'mammal'
                    instances = []
                    for target in targets:
                        polygons = json.loads(target['segmentation'])
                        rle = mu.merge(mu.frPyObjects(polygons, row['height'], row['width']))
                        instances.append(mu.decode(rle))
                    count = len(instances)
                    if count > 1:
                        np.savez_compressed(out / (name + '.npz'), instances=np.stack(instances))
                    gt = cv.imencode('.png', np.maximum.reduce(instances) * 255)[1].tobytes()
                (out / (name + '.jpg')).write_bytes(row['image']['bytes'])
                (out / (name + '.png')).write_bytes(gt)
                items.append(dict(name=name, group=group, count=count))
    if len(set(r['name'] for r in items)) != len(items) or len(items) != {'cod': 510, 'coco': 1016}[dataset]:
        raise ValueError('The selected split does not match the evaluation protocol')
    (out / 'items.json').write_text(json.dumps(items, indent=2))
    print(dataset, len(items), 'eligible images')


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('dataset', choices=FILES)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    prepare(args.dataset, args.source, args.output)
