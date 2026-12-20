"""Export just the animal instance heads of the official RTMDet-Ins S.

This stand-alone converter uses the public MMDetection model architecture.
Weights © OpenMMLab, Apache-2.0. Changes: fold BN, crop COCO logits,
use a mix of FP16 and per-channel INT8 weights, defer dynamic masks to JS.
See THIRD_PARTY_NOTICES.md. No photos, calibration or downloads required.
"""
import argparse
import hashlib
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
import torch

SOURCE = ('https://download.openmmlab.com/mmdetection/v3.0/rtmdet/'
          'rtmdet-ins_s_8xb32-300e_coco/rtmdet-ins_s_8xb32-300e_coco_20221121_212604-fdc5d7ec.pth')
CHECKSUM = 'fdc5d7ec327cf46dba079d664be98a853e80936098c1778edf5ffb726b084908'
ANIMALS = ('bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe')


class Graph:
    def __init__(self, path, quantized):
        if hashlib.sha256(path.read_bytes()).hexdigest() != CHECKSUM:
            raise ValueError(f'Expected the official checkpoint from {SOURCE}')
        raw = torch.load(path, map_location='cpu', weights_only=True)
        assert tuple(raw['meta']['dataset_meta']['CLASSES'][14:24]) == ANIMALS
        self.params = {k: v.numpy() for k, v in raw['state_dict'].items()}
        self.nodes = []
        self.data = []
        self.q8 = quantized

    def const(self, data):
        name = f'p{len(self.data)}'
        self.data.append(numpy_helper.from_array(np.ascontiguousarray(data), name))
        return name

    def op(self, kind, *args, name='', **attrs):
        name = name or f'y{len(self.nodes)}'
        self.nodes.append(helper.make_node(kind, list(args), [name], name=name, **attrs))
        return name

    def conv(self, x, key, stride=1, plain=False):
        if plain:
            weight = self.params[key + '.weight']
            bias = self.params[key + '.bias']
            if '.rtm_cls.' in key:
                weight, bias = weight[14:24], bias[14:24]
        else:
            bn = key + '.bn.'
            scale = self.params[bn + 'weight'] / np.sqrt(self.params[bn + 'running_var'] + 1e-5)
            weight = self.params[key + '.conv.weight'] * scale[:, None, None, None]
            bias = self.params[bn + 'bias'] - scale * self.params[bn + 'running_mean']
        groups = len(weight) if 'depthwise' in key else 1
        radius = weight.shape[-1] // 2
        # Early residual blocks are sensitive to quantizing the folded
        # filters. Keep these and the depthwise filters at higher precision.
        keep = key.startswith(('backbone.stem', 'backbone.stage1', 'backbone.stage2', 'backbone.stage3'))
        if self.q8 and (keep or 'depthwise_conv' in key):
            kernel = self.op('Cast', self.const(weight.astype(np.float16)), to=TensorProto.FLOAT)
        elif self.q8:
            scale = np.maximum(1e-12, np.abs(weight).max(axis=(1, 2, 3)) / 127)
            q = np.rint(weight / scale[:, None, None, None]).astype(np.int8)
            kernel = self.op('DequantizeLinear', self.const(q), self.const(scale),
                             self.const(np.zeros(len(q), np.int8)), axis=0)
        else:
            kernel = self.const(weight)
        z = self.op('Conv', x, kernel, self.const(bias), group=groups,
                    pads=[radius] * 4, strides=[stride] * 2)
        return z if plain else self.op('Mul', z, self.op('Sigmoid', z))

    def stack(self, x, key, count):
        for i in range(count):
            x = self.conv(x, f'{key}.{i}')
        return x

    def join(self, *xs, **kwargs):
        return self.op('Concat', *xs, axis=1, **kwargs)

    def resize(self, x, scale=2, interp=False):
        factors = self.const(np.array([1, 1, scale, scale], np.float32))
        if interp:
            return self.op('Resize', x, '', factors, mode='linear', coordinate_transformation_mode='half_pixel')
        return self.op('Resize', x, '', factors, mode='nearest', nearest_mode='floor',
                       coordinate_transformation_mode='asymmetric')

    def csp(self, x, key, attention=False, residual=False):
        main = self.conv(x, key + '.main_conv')
        blocks = 2 if key in ['backbone.stage2.1', 'backbone.stage3.1'] else 1
        for block in range(blocks):
            branch = self.conv(main, key + f'.blocks.{block}.conv1')
            branch = self.conv(branch, key + f'.blocks.{block}.conv2.depthwise_conv')
            branch = self.conv(branch, key + f'.blocks.{block}.conv2.pointwise_conv')
            main = self.op('Add', branch, main) if residual else branch
        z = self.join(main, self.conv(x, key + '.short_conv'))
        if attention:
            g = self.conv(self.op('GlobalAveragePool', z), key + '.attention.fc', plain=True)
            z = self.op('Mul', z, self.op('HardSigmoid', g, alpha=1 / 6, beta=.5))
        return self.conv(z, key + '.final_conv')

    def pyramid(self):
        x = self.conv('image', 'backbone.stem.0', 2)
        x = self.conv(self.conv(x, 'backbone.stem.1'), 'backbone.stem.2')
        features = []
        for i in range(1, 5):
            key = f'backbone.stage{i}'
            x = self.conv(x, key + '.0', 2)
            if i == 4:
                p = self.conv(x, key + '.1.conv1')
                pooled = [self.op('MaxPool', p, kernel_shape=[k, k], pads=[k // 2] * 4)
                          for k in (5, 9, 13)]
                x = self.conv(self.join(p, *pooled), key + '.1.conv2')
            x = self.csp(x, key + ('.2' if i == 4 else '.1'), True, i != 4)
            if i > 1:
                features.append(x)
        for i in (0, 1):
            high = self.conv(features[2 - i], f'neck.reduce_layers.{i}')
            features[2 - i] = high
            z = self.join(self.resize(high), features[1 - i])
            features[1 - i] = self.csp(z, f'neck.top_down_blocks.{i}')
        for i in (0, 1):
            low = self.conv(features[i], f'neck.downsamples.{i}', 2)
            features[i + 1] = self.csp(self.join(low, features[i + 1]), f'neck.bottom_up_blocks.{i}')
        return [self.conv(f, f'neck.out_convs.{i}') for i, f in enumerate(features)]

    def build(self):
        def info(name, channels, side):
            return helper.make_tensor_value_info(name, TensorProto.FLOAT, [1, channels, side, side])

        feats = self.pyramid()
        z = self.join(feats[0], self.resize(feats[1], 2, True), self.resize(feats[2], 4, True))
        z = self.conv(z, 'bbox_head.mask_head.fusion_conv', plain=True)
        z = self.stack(z, 'bbox_head.mask_head.stacked_convs', 4)
        z = self.conv(z, 'bbox_head.mask_head.projection', plain=True)
        self.op('Identity', z, name='basis')
        outputs = [info('basis', 8, 80)]
        for i, f in enumerate(feats):
            # In this specific checkpoint the two stacks are identical.
            for k, v in self.params.items():
                if f'cls_convs.{i}.' in k:
                    assert np.array_equal(v, self.params[k.replace('cls_convs', 'reg_convs')])
            stem = self.stack(f, f'bbox_head.cls_convs.{i}', 2)
            cond = self.stack(f, f'bbox_head.kernel_convs.{i}', 2)
            cls = self.conv(stem, f'bbox_head.rtm_cls.{i}', plain=True)
            reg = self.conv(stem, f'bbox_head.rtm_reg.{i}', plain=True)
            params = self.conv(cond, f'bbox_head.rtm_kernel.{i}', plain=True)
            name = self.join(self.op('Sigmoid', cls), self.op('Relu', reg), params,
                             name=f'level{8 << i}')
            outputs.append(info(name, 183, 80 >> i))
        g = helper.make_graph(self.nodes, 'RTMDet-Ins S (animals only)',
                              [info('image', 3, 640)], outputs, self.data)
        model = helper.make_model(g, opset_imports=[helper.make_opsetid('', 17)],
                                  ir_version=9, producer_name='Dieying Pintu')
        model.doc_string = 'OpenMMLab RTMDet-Ins S. Apache-2.0. Modified for browser inference.'
        onnx.checker.check_model(model, full_check=True)
        return model


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkpoint', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--fp32', action='store_true', help='export a full precision reference instead')
    args = parser.parse_args()
    graph = Graph(args.checkpoint, not args.fp32)
    onnx.save(graph.build(), args.output)
    print(hashlib.sha256(args.output.read_bytes()).hexdigest(), args.output)
