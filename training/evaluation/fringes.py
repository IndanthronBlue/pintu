"""Independent, procedurally drawn 512px scenes for testing the full editor.

No training imports, images or external weights. Measure a fixed trimap band,
not the large empty sky. Use the same image, guidance and region for both runs.
"""
from argparse import ArgumentParser
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
import scipy.ndimage as ndi

N, SCALE = 512, 5
GROUPS = ('dark', 'pale', 'bark', 'motion', 'fur')


def byte(x):
    return np.clip(np.round(x), 0, 255).astype('uint8')


def silhouette(rng, coat):
    u = rng.uniform
    image = Image.new('L', (SCALE * N, SCALE * N))
    draw = ImageDraw.Draw(image)

    def xy(ps):
        return [(round(x * SCALE), round(y * SCALE)) for x, y in ps]

    def stroke(ps, width, opacity=255):
        draw.line(xy(ps), fill=int(opacity), width=max(1, round(width * SCALE)), joint='curve')

    if coat:
        # Fur in tufts and isolated, much longer facial whiskers.
        r = u(128, 165)
        cx, cy = u(108, 183), u(204, 306)

        def at(t, a):
            return cx + a * np.cos(t), cy + a * np.sin(t)

        for angle in np.linspace(-1.79, 1.79, int(rng.integers(61, 104))):
            tilt = u(.03, .23)
            length = u(9, 56)
            for _ in range(int(rng.integers(11, 33))):
                t = angle + u(-.09, .09)
                size = length * u(.42, 1.18)
                curve = tilt + u(-.05, .06)
                stroke([at(t, r - 7), at(t + .3 * curve, r + size * .55),
                        at(t + curve, r + size)], u(.29, 1.75), u(134, 256))
        draw.ellipse(xy([(cx - r, cy - r), (cx + r, cy + r)]), fill=255)
        for t in np.linspace(-.51, .51, 9):
            stroke([at(t, r - 1), at(t - .05, r + 41),
                    at(t + u(-.19, .08), r + u(93, 164))], u(.48, 1.35))
    else:
        # Broad tapered primaries, thin shafts and short diverging barbs.
        y1, y2, root, turn = u(80, 115), u(398, 429), u(112, 196), u(-22, 22)
        count = int(rng.integers(5, 11))
        draw.polygon(xy([(-20, y1 + 12), (root * .8, y1), (root + 40, 218),
                         (root + 28, 297), (root * .8, y2), (-20, y2 + 12)]), fill=255)
        for i, y in enumerate(np.linspace(y1 + 13, y2 - 13, count)):
            end = y + turn + u(38, 97) * (i * 2 / (count - 1) - 1)
            tip, fan = u(329, 455), u(8, 21)
            half = (y2 - y1) / count * u(.53, .87)

            def spine(x):
                frac = (x - root) / (tip - root)
                return y + (end - y) * frac + fan * np.sin(np.pi * frac)

            a, mid = root - 34, root + u(.34, .58) * (tip - root)
            b, width = tip - u(50, 90), u(2, 19)
            draw.polygon(xy([(a, y - half), (mid, spine(mid) - half * .66),
                             (b, spine(b) - width * .44), (tip, end), (b, spine(b) + width * .67),
                             (mid, spine(mid) + half * .81), (a, y + half)]), fill=255)
            stroke([(x, spine(x)) for x in np.linspace(mid, tip + u(0, 23), 20)], u(.65, 3))
            for j in range(int(rng.integers(8, 29))):
                x, length = u(mid, tip - 15), u(11, 39)
                dy = u(5, 22) * (-1 if j % 2 else 1)
                stroke([(x, spine(x)), (x + length * .55, spine(x + length * .55) + dy * .69),
                        (x + length, spine(x + length) + dy)], u(.42, 2.1), u(156, 256))
    a = np.asarray(image.resize((N, N), Image.Resampling.BOX), float) / 255
    a = np.rot90(a, int(rng.integers(4)))
    if rng.random() > .5:
        a = a.T
    return ndi.rotate(a, angle=u(-14, 14), reshape=False, order=1, mode='nearest')


def render(group, seed):
    rng = np.random.default_rng(seed)
    u = rng.uniform
    a = silhouette(rng, group == 'fur')
    y, x = np.mgrid[0:N, 0:N] / N

    def tex():
        return np.sin(u(32, 200) * x + u(-41, 83) * y + np.cos(y * u(12, 21) + x * u(3, 10)) * 3)

    def noise(std):
        return rng.normal(0, std, (N, N, 3))

    pattern = (tex() * u(3, 7) + tex() * u(1, 4))[:, :, None]
    fg = np.array([u(24, 78), u(20, 62), u(18, 51)]) + pattern + noise(u(.5, 3))
    bg = np.array([u(132, 187), u(164, 210), u(215, 237)])
    bg = bg + ((x - .5) * u(-22, 22) + (y - .5) * u(-14, 14))[:, :, None] + noise(u(.5, 3))
    if group == 'pale':
        fg = np.array([u(225, 245), u(220, 242), u(211, 238)]) + pattern + noise(u(.5, 3))
        bg = np.array([u(191, 224), u(210, 227), u(222, 239)])
        bg = bg + (x * u(2, 12) + y * u(-11, 14))[:, :, None] + noise(u(.5, 2.5))
    elif group in ('bark', 'fur'):
        base = np.array([u(81, 120), u(64, 105), u(40, 71)])
        bg = base + (tex() * u(7, 18) + tex() * u(7, 9) + tex() * u(2, 6))[:, :, None] + noise(u(2, 5))
        diff = 15 if group == 'bark' else 60
        fg = base + rng.uniform(-diff, diff, 3) + pattern + noise(u(1, 3))
    elif group == 'motion':
        angle, length = u(0, np.pi), u(6, 19)
        offsets = np.linspace(-length / 2, length / 2, 31)
        a = sum(ndi.shift(a, [np.sin(angle) * j, np.cos(angle) * j],
                          order=1, mode='nearest') for j in offsets) / len(offsets)
    target = byte(255 * a)
    t = target[:, :, None] / 255
    return byte(byte(fg) * t + byte(bg) * (1 - t)), target


def generate(folder, count, offset):
    folder.mkdir(exist_ok=True, parents=True)
    records = []
    for j, group in enumerate(GROUPS):
        for i in range(offset, offset + count):
            seed = 872310 + j * 1000 + i
            image, target = render(group, seed)
            q = [40, 48, 64, 80][i % 4]
            name = f'{group}-{i + 1:04d}'
            Image.fromarray(image).save(folder / (name + '.png'))
            original = Image.fromarray(target)
            original.save(folder / (name + '-target.png'))
            coarse = original.resize((q, q), Image.Resampling.BOX)
            (folder / (name + '.seed')).write_bytes(coarse.tobytes())
            records.append(dict(name=name, q=q, seed=seed, group=group))
    (folder / 'manifest.json').write_text(json.dumps(records, indent=2))
    print(len(records), 'synthetic cases')


def evaluate(folder, results, count, offset, baseline=None):
    stats = []
    deltas = []
    for group in GROUPS:
        for i in range(offset, offset + count):
            name = f'{group}-{i + 1:04d}'
            a = np.asarray(Image.open(folder / (name + '-target.png')), float) / 255
            edge = ndi.binary_dilation(a > 0, iterations=12)
            edge &= ~ndi.binary_erosion(a == 1, iterations=12, border_value=1)
            def measure(directory):
                raw = (directory / (name + '.alpha')).read_bytes()
                b = np.frombuffer(raw, np.uint8).reshape(a.shape) / 255
                return float(np.abs(a - b)[edge].mean())

            stats.append(measure(results))
            if baseline:
                deltas.append(stats[-1] - measure(baseline))
    scores = np.reshape(stats, (len(GROUPS), count))
    summary = dict(n=len(stats), offset=offset, band_mae=float(np.mean(scores)),
                   by_scene=dict(zip(GROUPS, scores.mean(axis=1).tolist())))
    if baseline:
        rng = np.random.default_rng(1081)
        paired = {}
        for i, group in enumerate((*GROUPS, 'all')):
            d = np.asarray(deltas if group == 'all' else deltas[i * count:(i + 1) * count])
            boot = rng.choice(d, (2000, len(d)), replace=True).mean(axis=1)
            paired[group] = dict(difference=float(d.mean()), ci95=np.quantile(boot, [.025, .975]).tolist(),
                                 improved=int((d < 0).sum()), worse=int((d > 0).sum()), tied=int((d == 0).sum()))
        summary['paired'] = paired
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--results', type=Path)
    parser.add_argument('--baseline', type=Path, help='optional earlier results for paired comparisons')
    parser.add_argument('--count', type=int, default=20, help='images per scene')
    parser.add_argument('--offset', type=int, default=0, help='number of images skipped in each scene')
    args = parser.parse_args()
    if args.offset < 0 or args.count <= 0 or args.offset + args.count > 1000:
        parser.error('Use a range within the first 1000 images per scene')
    if args.baseline and not args.results:
        parser.error('Use --baseline with --results')
    if args.results:
        evaluate(args.folder, args.results, args.count, args.offset, args.baseline)
    else:
        generate(args.folder, args.count, args.offset)
