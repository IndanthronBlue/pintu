"""Measure opacity prediction on a disjoint procedural split, before editor blending."""
from argparse import ArgumentParser
from concurrent.futures import ProcessPoolExecutor
import json

import cv2 as cv
import numpy as np
import onnxruntime as ort

from synthetic import KINDS, SCENES, TEST, sample
from coats import coat

COAT_TEST = 12100000


def features(data):
    inp = data[..., :4].astype(np.float32) / 255
    rgb = inp[..., :3]
    residual = (rgb - cv.blur(rgb, (17, 17), borderType=cv.BORDER_CONSTANT) /
                cv.blur(np.ones_like(rgb), (17, 17), borderType=cv.BORDER_CONSTANT)) * 8
    return np.dstack((inp * 2 - 1, residual, np.abs(residual).mean(2))).transpose(2, 0, 1)


def evaluate(path, count, offset=0, dense=False):
    if count < 20 or offset < 0 or count + offset > 1000000 or count % 20 or offset % 20:
        raise ValueError('Count and offset must be multiples of 20 and stay within the test split')
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 3
    engine = ort.InferenceSession(path, opt, providers=['CPUExecutionProvider'])
    rows = []
    generator, first = (coat, COAT_TEST) if dense else (sample, TEST)
    first += offset
    with ProcessPoolExecutor(max_workers=3) as pool:
        for i, data in enumerate(pool.map(generator, range(first, first + count), chunksize=32)):
            before, target = (data[..., j].astype(np.float32) / 255 for j in (3, 4))
            after, error = engine.run(None, {'features': features(data)[None]})[0][0]
            soft = (target > 0) & (target < 1)
            rows.append([np.mean(np.abs(before - target)), np.mean(np.abs(after - target)),
                         np.mean(np.abs(after - target)[soft]) if soft.any() else np.nan,
                         np.mean(error)])
    groups = ('dense_coat',) if dense else ('all', *KINDS, *SCENES)
    for group in groups:
        subset = [row for i, row in enumerate(rows)
                  if dense or group in ('all', KINDS[i % 4], SCENES[(i // 4) % 5])]
        stats = np.nanmean(np.array(subset), 0).tolist()
        print(json.dumps(dict(group=group, n=len(subset), seed_mae=stats[0], output_mae=stats[1],
                              partial_mae=stats[2], predicted_error=stats[3])))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('model')
    parser.add_argument('--count', type=int, default=2000)
    parser.add_argument('--offset', type=int, default=0)
    parser.add_argument('--dense', action='store_true', help='separate high-density coat split')
    args = parser.parse_args()
    evaluate(args.model, args.count, args.offset, args.dense)
