"""Procedural soft mattes. No photography, pretrained weights or downloaded data.

Each example is a deterministic function of its integer ID. Generate images on
demand or use a local, regenerable uint8 cache. RGB values have sRGB-like
contrast. The target is coverage after sub-pixel sampling and optical blur.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import time

import cv2 as cv
import numpy as np

cv.setNumThreads(1)
SIZE = 96
SCALE = 4
Y, X = np.mgrid[:SIZE, :SIZE].astype(np.float32)
T = np.linspace(0, 1, 10, dtype=np.float32)[None, :]
TRAIN = 1100000
VALID = 3300000
TEST = 5500000
KINDS = ('plume', 'fur', 'whisker', 'wing')
SCENES = ('bark', 'grass', 'twigs', 'plain', 'defocus')


def blur(a, sigma):
    if sigma < .24:
        return a
    return cv.GaussianBlur(a, (0, 0), sigma, borderType=cv.BORDER_REFLECT)


def byte(a):
    return np.round(a).clip(0, 255).astype(np.uint8)


def strands(canvas, x, y, dx, dy, bend, width, opacity=255):
    """Sweep tapered, curved strips along a quadratic arc, with a round root."""
    x, y, dx, dy, bend, width = (v.astype(np.float32).reshape(-1, 1)
                                for v in np.broadcast_arrays(x, y, dx, dy, bend, width))
    length = np.maximum(1, np.hypot(dx, dy))
    nx, ny = -dy / length, dx / length
    bend = (4 * T * (1 - T)) * bend
    cx, cy = x + dx * T + bend * nx, y + dy * T + bend * ny
    radius = width * .5 * (1 - .93 * T ** 1.8)
    px = np.concatenate((cx + radius * nx, (cx - radius * nx)[:, ::-1]), axis=1)
    py = np.concatenate((cy + radius * ny, (cy - radius * ny)[:, ::-1]), axis=1)
    polygons = np.round(np.stack((px, py), -1) * SCALE).astype(np.int32)
    for polygon in polygons:
        cv.fillPoly(canvas, [polygon], int(opacity))


def silhouette(rng, kind):
    u, r = rng.uniform, rng.integers
    n = SIZE
    mask = np.zeros((n * SCALE, n * SCALE), np.uint8)
    fine = np.zeros_like(mask)
    start, slant, curve = u(16, 53), u(-.55, .55), u(-19, 19)

    def edge(y):
        v = (y - n * .5) / n
        return start + v * (n * slant + curve * 4 * v)

    ys = np.linspace(-2, n + 2, 20)
    xs = edge(ys) + rng.normal(0, u(.2, 2), len(ys))
    points = np.column_stack((xs, ys))
    if kind != 'wing' or u() < .72:
        cv.fillPoly(mask, [np.round(np.vstack(([-10, -5], points, [-10, n + 5])) * SCALE).astype(np.int32)], 255)

    if kind == 'fur':
        direction, curl = u(-1.6, 1.6), u(-6, 6)
        for j in range(3):
            count = r(12, 72)
            y = u(-25, n + 25, count)
            length = u(4, 33, count) * (.55 + .4 * j)
            dx = length * u(.57, 1.03, count)
            dy = length * (direction + rng.normal(0, .28, count))
            width = u(.15, 2.2, count) * (1.45 - .42 * j)
            strands(mask if j < 2 else fine, edge(y) - u(1, 9, count), y, dx, dy,
                    curl * length / 28 + u(-2, 2, count), width, 255 if j < 2 else r(95, 256))
    elif kind == 'whisker':
        count = r(2, 16)
        y = u(-6, n + 6, count)
        length = u(18, 110, count)
        tilt = u(-.9, .9) + (y - n * .5) * u(.001, .021)
        strands(fine, edge(y) - u(3, 16, count), y, length, length * tilt + u(-8, 8, count),
                u(-12, 12) + u(-3, 3, count), u(.18, 2.7, count), r(110, 256))
    else:
        count = r(1, 5) if kind == 'wing' else r(3, 10)
        tilt = u(-.89, .89)
        for y in np.linspace(u(-12, 37), u(60, 106), count):
            x = edge(y) - u(6, 17)
            dx = u(37, 104) if kind == 'wing' else u(15, 59)
            dy = dx * (tilt + u(-.25, .25) + (y - 48) * .004)
            span = u(1.5, 14) if kind == 'wing' else u(3, 10)
            curl = u(-8, 8)
            strands(mask, x, y, dx, dy, curl, span * u(.6, 2.9))
            strands(mask, x, y, dx * 1.14, dy * 1.14, curl, u(.28, 2.7))
            if u() < .85:
                k = r(5, 32)
                t = u(.12, .98, k)
                ot = curl * 4 * t * (1 - t)
                length = np.hypot(dx, dy)
                px, py = x + t * dx - ot * dy / length, y + t * dy + ot * dx / length
                side = rng.choice([-1, 1], k) * u(.42, 1.8, k) * span * (1 - .64 * t)
                forward = u(1, 19, k)
                strands(fine, px, py, (forward * dx - side * dy) / length,
                        (forward * dy + side * dx) / length, side * u(-.3, .3),
                        u(.21, 1.34, k), r(140, 256))
    mask = np.maximum(mask, fine)
    # Rotate before downsampling, so even nearly horizontal shafts are sampled.
    rot = cv.getRotationMatrix2D((n * SCALE / 2, n * SCALE / 2), u(-26, 26), 1)
    mask = cv.warpAffine(mask, rot, mask.shape, borderMode=cv.BORDER_REPLICATE)
    a = cv.resize(mask.astype(np.float32), (n, n), interpolation=cv.INTER_AREA) / 255
    a = np.rot90(a, r(4))
    if u() < .5:
        a = a.T
    return np.ascontiguousarray(a)


def field(rng, frequency, channels=1):
    values = rng.standard_normal((frequency, frequency, channels), dtype=np.float32)
    return cv.resize(values, (SIZE, SIZE), interpolation=cv.INTER_CUBIC)


def texture(rng, scene):
    u, r = rng.uniform, rng.integers
    n = SIZE
    center = u(38, 207)
    bg = center + u(-28, 28, 3)
    if scene in ('bark', 'grass'):
        bg += [8, 24 if scene == 'grass' else 0, -17]
    if u() < (.75 if scene in ('bark', 'grass', 'twigs') else .24):
        fg = bg + u(-22, 22, 3) + u(-18, 18)
    else:
        fg = u(12, 241) + u(-40, 40, 3)
    angle = u(0, 6.28)
    p = X * np.cos(angle) + Y * np.sin(angle)
    v = X * np.sin(angle) - Y * np.cos(angle)
    f = field(rng, r(3, 10)) * u(2, 14)
    f += np.cos(p * u(.2, 3) + np.sin(v * .06) * u(0, 4)) * u(.3, 13)
    # A mixture of light and dark bars, flecks and smoothly changing feathers.
    if u() < .34:
        f += np.tanh(field(rng, r(4, 17)) * 4) * u(5, 58)
    f = fg + f[..., None] + field(rng, 6, 3) * u(.15, 5)
    b = field(rng, r(2, 5)) * u(.8, 12)
    colour = u(0, 3)
    if scene == 'bark':
        lines = X + Y * u(-.56, .56) + field(rng, 5) * u(.3, 3)
        b += np.sin(lines * u(.18, .69)) * u(6, 23)
        b += np.cos(lines * u(.9, 2.7)) * u(2, 15)
        b += np.tanh(field(rng, r(8, 27)) * 2) * u(3, 20)
        colour = u(.3, 7)
    if scene in ('grass', 'twigs'):
        strokes = r(12, 54) if scene == 'grass' else r(2, 11)
        slope = u(-.7, .7)
        for _ in range(strokes):
            x, y = u(-24, n + 34), u(-9, n + 10)
            dx = u(-.4, .4) + slope if scene == 'grass' else u(-1.6, 1.6)
            width = u(.5, 4) if scene == 'grass' else u(1, 13)
            cv.line(b, (round(x - dx * n), round(y - n)), (round(x + dx * n), round(y + n)),
                    u(-54, 53), round(width))
        b = blur(b, u(.16, 1.84))
        b += field(rng, r(8, 30)) * u(4, 19)
        colour = u(2, 13)
    if scene == 'defocus':
        b += field(rng, r(2, 7)) * u(4, 42)
        colour = u(.2, 16)
    b = bg + b[..., None] + field(rng, r(3, 10), 3) * colour
    return f.clip(0, 255).astype(np.float32), b.clip(0, 255).astype(np.float32)


def coarse(rng, a, rgb):
    """Simulate low-resolution segmentation, including displaced and missed tips."""
    u, r = rng.uniform, rng.integers
    k = r(5, 26)
    c = cv.resize(a, (k, k), interpolation=cv.INTER_AREA)
    c = cv.resize(c, a.shape, interpolation=cv.INTER_LINEAR)
    if u() < .55:
        z = field(rng, r(2, 6), 2) * u(.4, 5) + u(-3, 3, 2)
        c = cv.remap(c, (X + z[..., 0]).astype(np.float32), (Y + z[..., 1]).astype(np.float32),
                     cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT)
    bias = u(-.29, .14)
    c = np.clip(.5 + (c - .5 + bias) * u(1.13, 3.25), 0, 1)
    if u() < .58:
        # Project onto a local colour line using the imperfect seed, not the label.
        k = r(7, 18) * 2 + 1
        def avg(w):
            z = cv.blur(w, (k, k))
            return cv.blur(rgb * w[..., None], (k, k)) / np.maximum(.001, z)[..., None], z
        fg, pf = avg(c ** 4)
        bg, pb = avg((1 - c) ** 4)
        direction = fg - bg
        contrast = (direction ** 2).sum(2)
        proj = np.clip(((rgb - bg) * direction).sum(2) / (contrast + 1), 0, 1)
        w = np.minimum(1, np.minimum(pf, pb) * 30) * contrast / (contrast + 650)
        c += u(.18, .74) * w * (proj - c)
    return c


def extra_detail(rng, alpha, fg, bg, scene, kind):
    """Training augmentation for pale tips, fur, distant shafts and bark."""
    u, r = rng.uniform, rng.integers
    if kind in ('wing', 'whisker') and u() < .44:
        # Long tapered filaments can enter a crop without a visible body.
        hi = np.zeros((SIZE * SCALE, SIZE * SCALE), np.uint8)
        phase, direction, curl = u(16, 75), u(-.41, .41), u(-9, 9)
        k = r(1, 7)
        y = phase + np.linspace(-1, 1, k) * u(11, 48)
        lengths = u(64, 185, k)
        strands(hi, -6, y, lengths, lengths * (direction + u(-.19, .19, k)),
                curl + u(-4, 4, k), u(.7, 4.8, k), r(204, 256))
        alpha = cv.resize(hi.astype(np.float32), alpha.shape, interpolation=cv.INTER_AREA) / 255
        alpha = np.ascontiguousarray(np.rot90(alpha, r(4)))
    if scene in ('grass', 'twigs', 'bark'):
        # Muted earth tones, foliage and wood grain with overlapping frequencies.
        center = np.array([u(54, 158), u(57, 141), u(24, 105)])
        fg = center + u(-21, 21, 3) + field(rng, 6)[..., None] * u(2, 8)
        bg = center + field(rng, 3)[..., None] * u(3, 10)
        for _ in range(r(1, 5)):
            angle = u(0, np.pi)
            p = X * np.cos(angle) + Y * np.sin(angle)
            grain = np.sin(p * u(.09, 1.8) + field(rng, 3) * u(.03, 1.72))
            bg += grain[..., None] * u(2, 22)
        fg += field(rng, 27)[..., None] * u(1, 5)
    else:
        tone = u(85, 235)
        sky = np.array([tone + u(-50, 8), tone + u(-9, 24), tone + u(14, 55)])
        bg = sky + field(rng, 2)[..., None] * u(.5, 6)
        center = sky + u(-32, 30, 3) if u() < .45 else u(15, 235) + u(-14, 14, 3)
        fg = center + field(rng, 7)[..., None] * u(2, 8)
    return alpha, fg.clip(0, 255).astype(np.float32), bg.clip(0, 255).astype(np.float32)


def sample(seed):
    rng = np.random.default_rng(seed)
    kind = KINDS[seed % len(KINDS)]
    scene = SCENES[(seed // len(KINDS)) % len(SCENES)]
    a = silhouette(rng, kind)
    f, b = texture(rng, scene)
    u = rng.uniform
    # Smooth skies, long primaries and panning blur are particularly easy
    # to over-sharpen. Include them at several sub-pixel phases and scales.
    if kind in ('wing', 'plume') and u() < .33:
        tips = np.zeros((SIZE * SCALE, SIZE * SCALE), np.uint8)
        tilt = u(-.7, .7)
        for root in np.linspace(u(4, 20), u(72, 94), rng.integers(2, 8)):
            reach = u(55, 125)
            strands(tips, -6, root, reach, reach * (tilt + (root - 48) * .007),
                    u(-8, 8), u(.48, 5.4))
        q = cv.resize(tips.astype(np.float32), a.shape, interpolation=cv.INTER_AREA) / 255
        if u() < .5:
            a = q
        else:
            a = np.maximum(a, q)
        a = np.ascontiguousarray(np.rot90(a, rng.integers(4)))
    if scene == 'plain' and u() < .68:
        sky = np.array([u(110, 211), u(157, 219), u(192, 248)])
        b = (sky + field(rng, 2)[..., None] * u(.3, 5)).astype(np.float32)
        f = (f * .19 + u(0, 64) if u() < .7 else f * .12 + u(194, 224)).astype(np.float32)
    if scene in ('grass', 'twigs', 'bark') and u() < .25:
        # Add high-frequency foreground detail and soft occlusion edges.
        layer = np.zeros(a.shape, np.uint8)
        for _ in range(rng.integers(1, 5)):
            x = rng.integers(0, SIZE)
            cv.line(layer, (int(x), -3), (int(x + u(-55, 55)), SIZE + 3),
                    255, int(rng.integers(1, 9)))
        a *= 1 - blur(layer.astype(np.float32) / 255, u(.2, 2.2))
        f = np.clip(f + field(rng, 24)[..., None] * u(4, 16), 0, 255)
    # Use additional procedural variations only in training. Validation
    # and test examples are stable across different training-set sizes.
    augment = TRAIN <= seed < TRAIN + 1000000 and (seed - TRAIN) // 20 % 4 == 2
    if augment:
        a, f, b = extra_detail(rng, a, f, b, scene, kind)
    if u() < (.34 if scene == 'plain' else .115):
        size = int(rng.integers(2, 11))
        angle = u(0, np.pi)
        t = np.linspace(-size, size, size * 12)
        kernel = np.zeros((2 * size + 1, 2 * size + 1), np.float32)
        np.add.at(kernel, (np.rint(size + t * np.sin(angle)).astype(int),
                           np.rint(size + t * np.cos(angle)).astype(int)), 1)
        a = cv.filter2D(a, -1, kernel / kernel.sum(), borderType=cv.BORDER_REFLECT)
    sigma = u(.06, 1.33) if u() < .9 else u(1.3, 3.1)
    a = blur(a, sigma)
    f, b = blur(f, sigma), blur(b, u(.08, .68))
    rgb = b + a[..., None] * (f - b)
    rgb += rng.standard_normal(rgb.shape, dtype=np.float32) * u(.2, 5.2)
    if u() < .34:
        encoded = cv.imencode('.jpg', byte(rgb), [cv.IMWRITE_JPEG_QUALITY, int(rng.integers(71, 100))])[1]
        rgb = cv.imdecode(encoded, cv.IMREAD_COLOR).astype(np.float32)
    if augment and u() < .65:
        k = int(rng.integers(6, 25))
        seed_alpha = cv.resize(cv.resize(a, (k, k), interpolation=cv.INTER_AREA),
                               a.shape, interpolation=cv.INTER_LINEAR)
        seed_alpha = np.clip(seed_alpha * u(.83, 1.16) + u(-.07, .018), 0, 1)
    else:
        seed_alpha = coarse(rng, a, rgb)
    return byte(np.dstack((rgb, seed_alpha * 255, a * 255)))


def chunk(args):
    offset, count = args
    return np.stack([sample(i) for i in range(offset, offset + count)])


def cache(path, start, count, workers):
    if path.exists():
        raise FileExistsError(path)
    if not 0 < count <= 1000000:
        raise ValueError('Use disjoint split sizes between 1 and 1,000,000')
    tmp = path.with_suffix('.partial.npy')
    data = np.lib.format.open_memmap(tmp, 'w+', np.uint8, (count, SIZE, SIZE, 5))
    jobs = [(start + i, min(64, count - i)) for i in range(0, count, 64)]
    t = time.monotonic()
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for i, batch in enumerate(pool.map(chunk, jobs)):
            data[64 * i:64 * i + len(batch)] = batch
            if (i + 1) % 32 == 0:
                print((i + 1) * 64, round(time.monotonic() - t, 1), 's', flush=True)
    data.flush()
    tmp.replace(path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--train', type=int, default=128000)
    parser.add_argument('--valid', type=int, default=3200)
    parser.add_argument('--workers', type=int, default=4)
    args = parser.parse_args()
    args.folder.mkdir(exist_ok=True, parents=True)
    for name, count, offset in [('valid', args.valid, VALID), ('train', args.train, TRAIN)]:
        cache(args.folder / (name + '.npy'), offset, count, args.workers)
