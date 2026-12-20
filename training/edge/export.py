"""Export the validation-selected weights and check CPU parity in ONNX Runtime."""
import argparse
import hashlib
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch

from network import EdgeNet


def export(path, output):
    torch.set_num_threads(4)
    torch.manual_seed(212)
    model = EdgeNet()
    model.load_state_dict(torch.load(path, weights_only=True, map_location='cpu'))
    model.eval()
    spec = {2: 'height', 3: 'width'}
    torch.onnx.export(model, torch.zeros((1, 8, 96, 96)), output, dynamo=False,
                      opset_version=17, input_names=['features'], output_names=['matte'],
                      dynamic_axes={'features': spec, 'matte': spec})
    graph = onnx.load(output)
    graph.doc_string = 'Dieying Pintu. Feather and fur opacity estimator trained on procedural samples. MIT.'
    onnx.checker.check_model(graph, full_check=True)
    onnx.save(graph, output)
    runner = ort.InferenceSession(str(output), providers=['CPUExecutionProvider'])
    for h, w in [(96, 96), (224, 320), (512, 512)]:
        x = torch.rand((1, 8, h, w)) * 2 - 1
        with torch.no_grad():
            expected = model(x).numpy()
        actual, = runner.run(None, {'features': x.numpy()})
        print('shape', actual.shape, 'max difference', np.max(np.abs(actual - expected)))
        np.testing.assert_allclose(actual, expected, rtol=2e-4, atol=2e-5)
    print(hashlib.sha256(output.read_bytes()).hexdigest(), output, output.stat().st_size)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkpoint', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    export(args.checkpoint, args.output)
