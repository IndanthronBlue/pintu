"""Second-stage mixture of dense coats and new examples from the original sampler.

This generator is independent of evaluation/fringes.py. It draws local pieces
of a fur boundary, using clumps of overlapping strands with a common flow,
and computes a separate coverage target and perturbed low-resolution seed.
"""
from argparse import ArgumentParser
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import time

import cv2 as cv
import numpy as np

from synthetic import SIZE, SCALE, TRAIN, VALID, X, Y, blur, byte, coarse, field, sample, texture

COAT_TRAIN = 7700000
COAT_VALID = 9900000


def tufts(rng):
    u, randint = rng.uniform, rng.integers
    n = SIZE
    mask = np.zeros((n * SCALE, n * SCALE), np.uint8)
    offset = u(-13, 61)
    bend = u(-18, 19)
    angle = u(-.49, .49)
    phase, frequency = u(0, 6.28), u(.02, .112)
    scale = u(.58, 1.53)
    main_flow = u(-.81, .81)

    def skin(y):
        return offset + (y - 48) * angle + bend * ((y - 48) / 48) ** 2 + 1.7 * np.sin(y * .12)

    def positions(x, y):
        return np.rint(np.stack((x, y), axis=-1) * SCALE).astype(np.int32)

    t = np.linspace(0, 1, 7, dtype=np.float32)[None, :]
    # Roots share an orientation, but each filament has its own length,
    # opacity, curl and tip. Vary the spacing and density of the undercoat.
    clumps = randint(7, 26)
    anchors = np.linspace(-29, n + 28, clumps) + u(-6, 6, clumps)
    opacity_floor = randint(80, 204)
    for anchor in anchors:
        count = randint(5, 37)
        y = rng.normal(anchor, u(1.7, 8), (count, 1))
        x = skin(y) - u(.5, 8, (count, 1))
        reach = scale * u(11, 57) * u(.43, 1.19, (count, 1))
        flow = main_flow + .16 * np.sin(y * frequency + phase) + u(-.19, .19)
        flow += rng.normal(0, u(.05, .25), (count, 1))
        curl = (u(-.2, .2) + u(-.08, .08, (count, 1))) * reach
        xx = x + reach * t
        yy = y + reach * t * flow + curl * 4 * t * (1 - t)
        paths = positions(xx, yy)
        opacities = randint(opacity_floor, 256, count)
        widths = np.maximum(1, np.rint(u(.10, 1.82, count) * SCALE)).astype(int)
        for pts, opacity, width in zip(paths, opacities, widths):
            k = int(width)
            cv.polylines(mask, [pts[:5]], False, int(opacity), k)
            cv.polylines(mask, [pts[4:]], False, int(opacity), max(1, int(k * u(.5, 1.1))))

    if u() < .61:
        # Long guard hairs can project well beyond the coarse silhouette.
        for _ in range(randint(1, 10)):
            y = u(-18, 114)
            x = skin(y) - u(1, 15)
            reach = u(58, 154)
            xx = x + t[0] * reach
            yy = y + reach * (u(-.6, .6) * t[0] + u(-.22, .22) * t[0] ** 2)
            cv.polylines(mask, [positions(xx, yy)], False, int(randint(147, 256)), int(randint(1, 6)))

    ys = np.arange(-3, n + 6, 3)
    core = positions(skin(ys), ys)
    ends = positions([-190, -190], [n + 4, -4])
    cv.fillPoly(mask, [np.vstack([core, ends])], 255)
    matrix = cv.getRotationMatrix2D((n * SCALE / 2, n * SCALE / 2), u(-36, 36), 1)
    mask = cv.warpAffine(mask, matrix, mask.shape, borderMode=cv.BORDER_REFLECT)
    a = cv.resize(mask.astype(np.float32), (n, n), interpolation=cv.INTER_AREA) / 255
    return np.ascontiguousarray(np.rot90(a, randint(4)))


def colours(rng):
    u, randint = rng.uniform, rng.integers
    if u() < .34:
        return texture(rng, rng.choice(['bark', 'grass', 'twigs', 'plain', 'defocus']))
    # Bark, dark leaves, lichen and short grass. Independent sine and
    # turbulence components give broad ridges plus fine irregular detail.
    centre = u(35, 183) + u(-31, 31, 3)
    centre += np.array([4, u(-10, 37), -19])
    fg = centre + u(-1, 1, 3) * u(10, 106)
    wind = field(rng, randint(2, 6)) * u(.1, 1.7)
    a = u(0, np.pi)
    b = field(rng, randint(2, 9)) * u(.3, 10)
    for _ in range(randint(2, 6)):
        v = a + u(-.7, .7)
        z = X * np.sin(v) + Y * np.cos(v)
        b += np.cos(z * u(.045, .92) + wind * u(.3, 2)) * u(2, 17)
    f = field(rng, randint(3, 9)) * u(2, 7)
    f += np.sin(X * u(-.24, .24) + Y * u(-.51, .51) + wind) * u(.3, 7)
    f = fg + f[..., None] + field(rng, 21, 3) * u(.2, 3)
    b = centre + b[..., None] + field(rng, 9, 3) * u(.05, 4)
    return f.clip(0, 255).astype(np.float32), b.clip(0, 255).astype(np.float32)


def coat(seed):
    rng = np.random.default_rng(seed)
    u = rng.uniform
    a = tufts(rng)
    f, b = colours(rng)
    # Include near-subpixel coverage with very little further lens blur.
    a = blur(a, u(.04, .51) if u() < .79 else u(.4, 1.66))
    rgb = b + a[..., None] * (f - b)
    rgb += rng.standard_normal(rgb.shape, dtype=np.float32) * u(.45, 4.7)
    if u() < .18:
        quality = int(rng.integers(73, 99))
        jpg = cv.imencode('.jpg', byte(rgb), [cv.IMWRITE_JPEG_QUALITY, quality])[1]
        rgb = cv.imdecode(jpg, cv.IMREAD_COLOR).astype(np.float32)
    if u() < .39:
        hint = coarse(rng, a, rgb)
    else:
        s = int(rng.integers(5, 24))
        hint = cv.resize(a, (s, s), interpolation=cv.INTER_AREA)
        hint = cv.resize(hint, a.shape, interpolation=cv.INTER_LINEAR)
        if u() < .45:
            hint = np.clip(hint * u(.86, 1.11) + u(-.07, .06), 0, 1)
        if u() < .62:
            # Partial edge guidance similar to a colour-projected mask.
            diff = f - b
            z = (diff ** 2).sum(2)
            alpha = np.clip(((rgb - b) * diff).sum(2) / (z + 1), 0, 1)
            hint += u(.13, .57) * z / (z + 670) * (alpha - hint)
    return byte(np.dstack((rgb, hint * 255, a * 255)))


def example(i, valid):
    if i // 20 % 5 in (1, 3):
        return coat((COAT_VALID if valid else COAT_TRAIN) + i)
    # The reference base run uses only 128,000 and 3,200 examples.
    return sample((VALID if valid else TRAIN) + 250000 + i)


def chunk(job):
    start, count, valid = job
    return np.stack([example(i, valid) for i in range(start, start + count)])


def cache(path, count, valid, workers):
    if path.exists():
        raise FileExistsError(path)
    if count <= 0 or count > 500000 or count % 100:
        raise ValueError('Use a positive multiple of 100, up to 500000')
    tmp = path.with_suffix('.partial.npy')
    data = np.lib.format.open_memmap(tmp, 'w+', np.uint8, (count, SIZE, SIZE, 5))
    jobs = [(i, min(64, count - i), valid) for i in range(0, count, 64)]
    t = time.monotonic()
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for i, batch in enumerate(pool.map(chunk, jobs)):
            data[64 * i:64 * i + len(batch)] = batch
            if (i + 1) % 32 == 0:
                print((i + 1) * 64, round(time.monotonic() - t, 1), 's', flush=True)
    data.flush()
    tmp.replace(path)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--train', type=int, default=48000)
    parser.add_argument('--valid', type=int, default=2400)
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    args.folder.mkdir(exist_ok=True, parents=True)
    for name, count, valid in [('valid', args.valid, True), ('train', args.train, False)]:
        cache(args.folder / (name + '.npy'), count, valid, args.workers)
