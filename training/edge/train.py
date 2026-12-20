"""Train only on the synthetic train split. Keep validation and test separate."""
import argparse
import hashlib
import json
from pathlib import Path
import time

import numpy as np
import torch

from network import EdgeNet, features, loss
from synthetic import SIZE


def batch(samples, device):
    x = torch.from_numpy(samples).to(device=device, dtype=torch.float32).permute(0, 3, 1, 2) / 255
    return features(x[:, :4]), x[:, 4:5]


@torch.inference_mode()
def validate(model, val, device):
    model.eval()
    errors = []
    for i in range(0, len(val), 32):
        x, y = batch(val[i:i + 32], device)
        errors.append((model(x)[:, :1] - y).abs().mean((1, 2, 3)).cpu().numpy())
    return float(np.mean(np.concatenate(errors)))


def train(args):
    torch.manual_seed(args.seed)
    torch.set_num_threads(4)
    gen = np.random.default_rng(args.seed)
    train_set = np.load(args.data / 'train.npy', mmap_mode='r')
    val = np.load(args.data / 'valid.npy')
    if train_set.shape[1:] != (SIZE, SIZE, 5) or val.shape[1:] != train_set.shape[1:]:
        raise ValueError('Regenerate data using synthetic.py')
    args.out.mkdir(parents=True, exist_ok=True)
    model = EdgeNet().to(args.device)
    if args.init:
        model.load_state_dict(torch.load(args.init, weights_only=True, map_location='cpu'))
        print('initial validation MAE', validate(model, val, args.device), flush=True)
    opt = torch.optim.AdamW(model.parameters(), lr=.002, weight_decay=.002)
    steps = args.epochs * (len(train_set) // args.batch)
    schedule = torch.optim.lr_scheduler.OneCycleLR(opt, args.max_lr, steps, pct_start=.085, cycle_momentum=False)
    print(args, 'params', sum(p.numel() for p in model.parameters()), 'steps', steps, flush=True)
    previous = float(np.mean(np.abs(val[..., 4].astype(np.float32) - val[..., 3]) / 255))
    print('validation input MAE', previous, flush=True)
    best = float('inf')
    start = time.monotonic()
    for epoch in range(args.epochs):
        model.train()
        order = gen.permutation(len(train_set))
        for j in range(len(train_set) // args.batch):
            ids = order[j * args.batch:(j + 1) * args.batch]
            x, y = batch(train_set[ids], args.device)
            opt.zero_grad(set_to_none=True)
            error = loss(model(x), y)
            error.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.5)
            opt.step()
            schedule.step()
            if j == 0 or (j + 1) % 200 == 0:
                print(epoch + 1, j + 1, round(float(error.detach()), 5),
                      round(time.monotonic() - start, 1), 's', flush=True)
        result = validate(model, val, args.device)
        if result < best:
            best = result
            out = args.out / 'best.pt'
            torch.save({k: v.cpu() for k, v in model.state_dict().items()}, out)
            sha = hashlib.sha256(out.read_bytes()).hexdigest()
        record = dict(epoch=epoch + 1, mae=result, best=best, checkpoint=sha)
        print(json.dumps(record), flush=True)
        with (args.out / 'history.jsonl').open('a') as f:
            print(json.dumps(record), file=f)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('data', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--device', default='mps' if torch.backends.mps.is_available() else 'cpu')
    parser.add_argument('--epochs', type=int, default=14)
    parser.add_argument('--batch', type=int, default=32)
    parser.add_argument('--seed', type=int, default=32741)
    parser.add_argument('--init', type=Path, help='optional starting weights for the coat pass')
    parser.add_argument('--max-lr', default=.0026, type=float)
    train(parser.parse_args())
