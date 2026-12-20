"""Small convolutional opacity estimator for the feather and fur pass."""
import torch
from torch import nn
import torch.nn.functional as F


def conv(i, o, stride=1, k=3):
    return nn.Sequential(nn.Conv2d(i, o, k, stride, k // 2, bias=False),
                         nn.BatchNorm2d(o), nn.ReLU())


def skip(a, b):
    return torch.cat((a, F.interpolate(b, scale_factor=2, mode='nearest')), dim=1)


class EdgeNet(nn.Module):
    """Output channels are opacity and predicted absolute error.

    Only coverage is predicted. RGB, per-pixel coverage limits and the user's
    protect mask are managed by the editor outside the neural network.
    """
    def __init__(self):
        super().__init__()
        self.stem = conv(8, 12)
        self.mid = nn.Sequential(conv(12, 16, 2), conv(16, 16))
        self.low = nn.Sequential(conv(16, 24, 2), conv(24, 24))
        self.context = nn.Sequential(conv(24, 32, 2), conv(32, 32), conv(32, 24))
        self.up1 = nn.Sequential(conv(48, 24), conv(24, 16))
        self.up2 = nn.Sequential(conv(32, 16), conv(16, 12))
        self.out = nn.Sequential(conv(24, 16, k=1), conv(16, 12), nn.Conv2d(12, 2, 1))

    def forward(self, x):
        a = self.stem(x)
        b = self.mid(a)
        c = self.low(b)
        d = self.up1(skip(c, self.context(c)))
        e = self.up2(skip(b, d))
        return torch.sigmoid(self.out(skip(a, e)))


def features(x):
    """RGB and opacity in [0,1]. Compute residuals with a 17×17 local mean."""
    rgb, alpha = x[:, :3], x[:, 3:4]
    delta = (rgb - F.avg_pool2d(rgb, 17, 1, 8, count_include_pad=False)) * 8
    return torch.cat((rgb * 2 - 1, alpha * 2 - 1, delta,
                      delta.abs().mean(1, keepdim=True)), 1)


def loss(pred, alpha):
    a, uncertainty = pred[:, :1], pred[:, 1:2]
    error = (a - alpha).abs()
    weight = 1 + 4 * alpha * (1 - alpha)
    # Rising local coverage and narrow low-opacity strands should not be
    # overwhelmed by the large number of easy background pixels.
    peak = F.max_pool2d(alpha, 5, 1, 2)
    weight = weight + .5 * alpha * (1 - peak) + .25 * alpha
    # First differences favour thin structures. An auxiliary error estimate
    # lets the browser attenuate corrections in ambiguous low-contrast areas.
    dx = (a[:, :, :, 1:] - a[:, :, :, :-1]) - (alpha[:, :, :, 1:] - alpha[:, :, :, :-1])
    dy = (a[:, :, 1:] - a[:, :, :-1]) - (alpha[:, :, 1:] - alpha[:, :, :-1])
    detail = dx.abs().mean() + dy.abs().mean()
    return ((error + .74 * error.square()) * weight).mean() + .38 * detail + \
        .6 * (uncertainty - error.detach()).square().mean()
