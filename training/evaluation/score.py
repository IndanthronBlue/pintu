"""Compare first masks and optionally one-to-one matches. Do not select the best output per image."""
from argparse import ArgumentParser
import base64
import json
from pathlib import Path
import re

import cv2 as cv
import numpy as np
from scipy.optimize import linear_sum_assignment


def project(item, width, height):
    if not item:
        return np.zeros((height, width), np.uint8)
    raw = np.frombuffer(base64.b64decode(item['alpha']), dtype=np.uint8).reshape((item['h'], item['w']))
    crop = item.get('crop')
    if not crop:
        return cv.resize(raw, (width, height))
    x, y = crop['x'] * width, crop['y'] * height
    sx, sy = crop['w'] * width / item['w'], crop['h'] * height / item['h']
    matrix = np.array([[sx, 0, x + (sx - 1) * .5], [0, sy, y + (sy - 1) * .5]])
    return cv.warpAffine(raw, matrix, (width, height))


def overlap(a, b):
    hit = int(np.count_nonzero(a & b))
    actual, predicted = int(b.sum()), int(a.sum())
    return hit / max(1, actual + predicted - hit), hit / max(1, actual), hit / max(1, predicted)


def boundary_iou(a, b):
    """Inner boundary bands, 2% of the image diagonal (Cheng et al., CVPR 2021)."""
    radius = max(1, round(.02 * np.hypot(*a.shape)))

    def band(mask):
        x = mask.astype(np.uint8)
        core = cv.erode(x, np.ones((3, 3), np.uint8), iterations=radius,
                        borderType=cv.BORDER_CONSTANT, borderValue=0)
        return x != core

    return overlap(band(a), band(b))[0]


def individuals(items, labels):
    # Discard the union when the UI exposes separate silhouettes. Count a
    # fallback as one predicted object only if no separate animal was found.
    selected = [m for m in items if m.get('kind') == 'individual'] or items[:1]
    n, h, w = labels.shape
    masks = [project(m, w, h) >= 128 for m in selected]
    if not masks:
        return np.array([0, 0, n, 0])
    scores = np.array([[overlap(mask, label)[0] for label in labels] for mask in masks])
    ok = scores >= .5
    i, j = linear_sum_assignment(ok.astype(int), maximize=True)
    count = int(ok[i, j].sum())
    return np.array([count, len(masks), n, int(count == n)])


def paired(before, after, groups):
    """Image-level macro averages. Keep pairs intact when estimating uncertainty."""
    rng = np.random.default_rng(1081)
    stats = {}
    for group in ('all', 'bird', 'mammal'):
        mask = np.array([group == 'all' or x == group for x in groups], dtype=bool)
        if not mask.any():
            continue
        x, y = np.asarray(before)[mask, 0], np.asarray(after)[mask, 0]
        diff = y - x
        boot = rng.choice(diff, (2000, len(diff)), replace=True).mean(axis=1)
        stats[group] = dict(n=len(x), before_iou=x.mean(), after_iou=y.mean(),
                            difference=diff.mean(), ci95=np.quantile(boot, [.025, .975]).tolist(),
                            improved=int((diff > .01).sum()), worse=int((diff < -.01).sum()))
    return stats


def measure(args):
    rows = json.loads((args.data / 'items.json').read_text())
    summary, raw = {}, []
    for method in ('quick', 'deep' if args.deep else 'wild'):
        per_image, groups = [], []
        matched = np.zeros(4, dtype=int)
        for i, row in enumerate(rows):
            if (i % 10 == 0) != args.dev or args.multi and (row.get('count') or 0) < 2:
                continue
            name = row['name']
            if not re.fullmatch(r'[A-Za-z0-9_-]+', name):
                raise ValueError('Invalid image ID')
            info = json.loads((args.results / (name + '.json')).read_text())
            w, h, items = info['W'], info['H'], info[method]
            label = cv.imread(str(args.data / (name + '.png')), cv.IMREAD_GRAYSCALE)
            first = project(items[0] if items else None, w, h)
            if first.shape != label.shape:
                first = cv.resize(first, (label.shape[1], label.shape[0]))
            pred, truth = first >= 128, label >= 128
            stats = overlap(pred, truth)
            per_image.append([*stats, float(cv.absdiff(first, label).mean() / 255),
                              boundary_iou(pred, truth)])
            groups.append(row['group'])
            if args.multi:
                with np.load(args.data / (name + '.npz')) as archive:
                    matched += individuals(items, archive['instances'])
        if not per_image:
            raise ValueError('No matching images')
        means = np.mean(per_image, axis=0)
        data = dict(n=len(per_image), iou=means[0], recall=means[1], precision=means[2],
                    mae=means[3], boundary_iou=means[4])
        if args.multi:
            tp, predicted, actual, complete = map(int, matched)
            data['instances'] = dict(matches=tp, predicted=predicted, actual=actual, all_found=complete,
                                     recall=tp / actual, precision=tp / max(1, predicted),
                                     f1=2 * tp / max(1, predicted + actual))
        summary[method] = data
        raw.append(per_image)
    if args.paired:
        summary['paired'] = paired(*raw, groups)
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('data', type=Path)
    parser.add_argument('results', type=Path)
    for switch in ('dev', 'multi', 'deep', 'paired'):
        parser.add_argument('--' + switch, action='store_true')
    measure(parser.parse_args())
