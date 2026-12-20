# 野生动物抠图的模型、训练与验证

[使用指南](../docs/野生动物抠图.md) · [评测结果](results/) · [已发布的模型清单](../src/studio/models.json) · [许可](../THIRD_PARTY_NOTICES.md)

编辑器先找动物，再沿可见轮廓估计透明度。两步可以分开做，适合先检查脚、喙和尾巴，再决定是否处理细毛。以下开发工具只供复现实验。直接使用在线版或离线版都无需下载数据集或安装 Python。

| 阶段 | 代码和权重 | 用途及来源 |
| --- | --- | --- |
| 个体分割 | [模型转换](wildlife/convert.py) · [浏览器推理](../src/studio/wildlife-worker.js) · [约 12 MB](../ai/rtmdet-ins-s-animals.onnx) | 来自 OpenMMLab 预训练的 RTMDet-Ins S。转换后保留 COCO 十个动物通道，未用本项目的照片微调。 |
| 局部校对 | [推理入口](../src/studio/segment-worker.js) · [U²-NetP](../ai/u2netp.onnx) | 检查动物框里可能漏掉的翅膀、尾巴等显著区域。原有通用一键识别也可以独立使用。 |
| 羽毛和毛发 | [训练代码](edge/) · [浏览器特征](../src/studio/edge-worker.js) · [约 244 KB](../ai/feather-fur-v1.onnx) | 本项目从随机权重训练的 59,426 参数卷积网络。训练只用程序生成的透明度样本，没有使用用户照片、相机陷阱照片或下文的评测集。 |
| 合成与保护 | [范围、分块](../src/studio/local-process.js) · [逐像素融合](../src/studio/detail-worker.js) | 在原片上估计前景、背景和边缘透明度，在低把握度区域降低修改幅度，单独处理杂色。手绘保护区禁止写入。 |

## 结果怎么读

详见[逐项指标与限制](results/)。分割看默认结果和标注的重合度，单只识别另外检查一一匹配。羽毛细节用有明确半透明真值的程序化图测量。真实照片的二值标注无法证明每根羽枝的透明度。

- 目标薄、运动模糊或伪装特别强时，可能误收草叶或漏掉脚趾。建议先看保留的主体，再切换深浅底或者灰度蒙版。请用「上一版」对照。
- 多个个体紧贴、相互遮住时仍会合并。模型识别的类别只用来选择候选，不用于鉴定物种或统计数量。默认结果也可能来自通用模型。
- 画面里没有动物时仍可能返回显著物体。下述真实照片测试只包含有目标的图片，不能推断空场景误报率、物种泛化能力或野外调查精度。

## 准备可选开发环境

以下命令从仓库根目录运行。在 Apple Silicon、Python 3.12.16 上验证。若只转换或训练模型，可以将依赖文件改成 `training/requirements.txt`。训练缓存在 `training/runs/`，已从 Git 排除。

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r training/evaluation/requirements.txt
mkdir -p training/runs
```

### 转换动物分割模型

[原始权重](https://download.openmmlab.com/mmdetection/v3.0/rtmdet/rtmdet-ins_s_8xb32-300e_coco/rtmdet-ins_s_8xb32-300e_coco_20221121_212604-fdc5d7ec.pth)由 OpenMMLab 提供，遵循 [Apache 2.0](../ai/LICENSES.txt)。先在本地取得授权使用的原文件，然后运行转换器。脚本只接受校验值与官方文件匹配的输入。

```sh
python training/wildlife/convert.py /path/to/rtmdet-ins_s_8xb32-300e_coco_20221121_212604-fdc5d7ec.pth training/runs/animals.onnx
```

- 将批归一化参数折入卷积。主干入口、前三阶段、深度卷积权重用 FP16 存储，其他卷积采用按输出通道的 INT8 权重。推理图恢复为浮点计算。`--fp32` 可另导出全精度参照。
- 按长边 640 等比适配，右侧及底部补齐，采用原模型的 BGR 均值和方差归一化。三个步幅输出每个位置的十个分数、四边距离和 169 个动态蒙版参数。浏览器按框筛选，结合八通道原型解码实例。
- 首次结果弱时对镜像和明暗拉伸视图、中央裁剪再识别。手动「分区细搜」另查四个重叠区域，剔除被内部接缝截断的候选。多视图按蒙版和框去重，抑制同类完整身体里重复检出的单独肢体。
- 每个目标有独立的局部坐标。最多给出六只，排名前三的个体另用 U²-NetP 在带余量的框内校对。局部重合度过低就保留实例轮廓。最后按相邻颜色统计细化，压低远离轮廓的微弱残影，按原片从左到右排列。误检或漏检时可改用框选和正负点。

### 从头训练羽毛与毛发网络

```sh
python training/edge/synthetic.py training/runs/data --train 128000 --valid 3200
python training/edge/train.py training/runs/data training/runs/edge --epochs 14 --batch 32 --seed 32741
python training/edge/coats.py training/runs/coats --train 48000 --valid 2400
python training/edge/train.py training/runs/coats training/runs/coat-pass --epochs 6 --batch 32 --seed 73129 --init training/runs/edge/best.pt --max-lr .00048
python training/edge/export.py training/runs/coat-pass/best.pt training/runs/edge.onnx
python training/edge/evaluate.py ai/feather-fur-v1.onnx --offset 12000 --count 12000
python training/edge/evaluate.py ai/feather-fur-v1.onnx --dense --count 3000
```

1. [样本生成器](edge/synthetic.py)按整数编号独立生成 96 × 96 像素图块，四倍采样细羽、绒毛、长须与飞羽。前景覆盖度经光学模糊后作真值，与树皮、草叶、细枝、素色和失焦背景合成。加入近色、噪声、JPEG 压缩、运动模糊及粗蒙版误差。缓存约 6 GB。为防止意外覆盖，重复生成请换新目录。
2. 训练编号从 1,100,000 开始，验证从 3,300,000 开始，测试从 5,500,000 开始。每段最多 1,000,000 个编号。增强的弱对比长丝和粗蒙版扰动只在训练段中启用。最初 12,000 个测试编号用于开发和候选对比。发布评测从 5,512,000 开始另取 12,000 个编号。
3. [网络](edge/network.py)的八通道输入为 RGB、初始透明度、与 17 × 17 局部均值的三通道差、差的平均绝对值。三层下采样，多尺度跳连。输出是透明度和估计的绝对误差。后者用于抑制不确定的修改，不能当作校准概率。
4. [训练](edge/train.py)使用 AdamW 和 OneCycleLR，最高学习率 0.0026，共 56,000 个更新步。损失包括加权透明度误差、水平和垂直一阶差分、辅助误差回归。按验证集平均绝对误差选取权重。默认使用可用的 MPS 或 CPU，也可显式指定 `--device cpu` 或适合本机的设备。
5. 第一阶段对密集毛束的半透明部分估计偏硬。第二阶段[补充训练](edge/coats.py)加入方向相近、长短交叠的毛束、针毛和细须，覆盖不同透明度、噪声和背景纹理。新增 48,000 个训练样本和 2,400 个验证样本，缓存约 2.3 GB。其中 40% 从编号 7,700,000 和 9,900,000 开始抽取密集毛束，其余 60% 在原训练和验证编号的起点各加 250,000 后抽取。由第一阶段最佳权重继续训练 9,000 步，最大学习率 0.00048。另从 12,100,000 开始取 3,000 个密集毛束样本，检查补训前后的差别。
6. [导出](edge/export.py)采用 ONNX opset 17，在 96 × 96、224 × 320 和 512 × 512 上核对 PyTorch 和 ONNX Runtime 输出。生产环境按 8 像素对齐，每个 512 像素块四周保留 64 像素上下文。网络只估计边缘，颜色和保护区由编辑器处理。

重训的数值会受硬件和算子实现影响。要复核本次发布请直接评测 `ai/` 中的权重，文件大小与 SHA-256 由构建程序验证。更换权重时，先在独立路径导出并验证，再同步修改模型及清单。

## 复现评测

从仓库根目录构建离线 HTML。下面的 Node 测试只需额外安装 Playwright 和本地浏览器。参考运行使用 Playwright 1.62.1 和桌面 Chrome 159.0.8154.110。若改用 Playwright 预装的 Chromium，可省去 `CHROME_CHANNEL` 设置。浏览器测试先禁止网络，读取本地文件，导出结果到指定目录。不同版本的图像解码和缩放可能带来小差异。

```sh
npm run build
npm install --prefix training/runs/tools playwright@1.62.1
export NODE_PATH="$PWD/training/runs/tools/node_modules"
export CHROME_CHANNEL=chrome
```

只想验证发布版是否能抠图时，运行 `node scripts/check-wildlife.cjs` 即可。也可以传入解压后的离线 HTML 路径。脚本将两张公开示例缩图在内存里并排，直接打开未改动的离线网页。它检查双鸟拆层、撤销重做、两个原尺寸透明 PNG、精修后的像素变化和重新打开工程后导出的一致性，全程禁止联网。这项功能检查不计入下方的实拍评分。

### 真实场景的主体分割和一一匹配

评测数据不随仓库发布。请在遵守原作者授权、数据用途和照片许可的前提下自行准备。COD10K 仅用于本地非商业研究评测。下列来源及 SHA-256 用来确认样本顺序和标注转换版本。仓库的 MIT 许可证不适用于这些数据。

| 数据来源 | 本地文件 | 选择范围 |
| --- | --- | --- |
| [COD10K 原项目](https://dpfan.net/camouflage/) · [评测用的转换版本](https://huggingface.co/datasets/nobg/COD10K/tree/a01d11407b31228fefb05d895508f3f1aaf4cf9e/data) | `test-00000-of-00002.parquet` 和 `test-00001-of-00002.parquet` | 按[固定类别表](evaluation/prepare.py)选取鸟类、哺乳类的 510 张图和原始蒙版。 |
| [COCO 2017](https://cocodataset.org/#termsofuse) · [评测用的转换版本](https://huggingface.co/datasets/train-org/coco-val2017-instance/tree/ed57c589da90e67393132d14980910a473da4410/data) | `validation-00000-of-00002.parquet` 和 `validation-00001-of-00002.parquet` | 1,016 张含有动物个体的图。只计转换后连续编号 14 至 23 的非 crowd 实例，按多边形生成二值蒙版。 |

每个数据集按原分片和行顺序过滤，零起始序号为 10 的倍数时留作开发，其余进入报告。开发阶段仅使用第一分片的部分 COCO 开发图，其余预留图同样排除。留出数据没有参与训练。调试时查看过前一版识别的汇总结果，本报告是同一批图片上的版本对比，外部评估请再用独立照片。

```sh
r=training/runs
e=training/evaluation
python "$e"/prepare.py cod /path/to/cod-test "$r"/cod
python "$e"/prepare.py coco /path/to/coco-validation "$r"/coco
node "$e"/infer.cjs "$r"/cod "$r"/cod-pred
node "$e"/infer.cjs "$r"/coco "$r"/coco-pred
python "$e"/score.py "$r"/cod "$r"/cod-pred --paired
python "$e"/score.py "$r"/coco "$r"/coco-pred --paired
python "$e"/score.py "$r"/coco "$r"/coco-pred --multi --paired
```

- `infer.cjs` 直接调用离线版的 Worker，测试「一键抠图」与「野生动物」。每张图固定采用首个输出，不用标注挑最好结果。没有输出按空蒙版算。多只时优先比较合并轮廓。没有人工框选、点选、羽毛精修或笔画。
- 还原到原图坐标，在 8 位透明度 128 处分界。IoU 为交并比，召回率为命中的真值面积占比，精确率为预测面积中正确的占比。逐图计算后等权平均。`--paired` 按图片成对重采样 2,000 次，区间仅描述这批图片的波动。COCO 一张图有不同动物类别时按第一条保留的标注分组，指标仍覆盖该图全部保留实例。
- 另按 [Cheng 等，Boundary IoU，CVPR 2021](https://openaccess.thecvf.com/content/CVPR2021/html/Cheng_Boundary_IoU_Improving_Object-Centric_Image_Segmentation_Evaluation_CVPR_2021_paper.html) 计算轮廓内侧的带状区域交并比。以图片对角线的 2% 四舍五入为侵蚀次数，至少一次。使用 3 × 3 方形核，图外按背景计算。非常细小的物体可能整体落在这条带内。
- `--multi` 另统计有两只及以上标注动物的 COCO 图。排除合并候选，计算独立蒙版与真值之间 IoU 至少 0.5 的最大一一匹配。没有独立候选时，回退蒙版最多匹配一只。通用模式也允许使用已有的连通域拆分功能。汇总匹配数、候选数和真值数后计算个体级 F1。`all_found` 只要求全部真值被匹配，未扣除多余候选。
- `--dev` 和 `--deep` 需在推理和评分时同时指定，分别评估开发图或手动分区细搜。不同设置请换输出目录。若分片并行，设置相同的 `EVAL_SHARDS` 和从 0 开始、不重复的 `EVAL_SHARD`，等所有分片完成后统一评分。

### 从粗蒙版到最终渲染

[独立绘制程序](evaluation/fringes.py)用另一套几何、噪声与颜色生成 200 张 512 × 512 的真值图。每组跳过开发用的前 20 张，另取 40 张。先把透明度缩小到 40、48、64 或 80 像素，作为两版编辑器完全相同的初始蒙版。[浏览器脚本](evaluation/fringes.cjs)只给一次性测试副本加入口，直接调用自动修边，确认并用编辑器的透明图层渲染器读取结果。编辑器明确提示没有可修改区域时，保留原粗蒙版计分。对比真值的 12 像素边缘带，含所有半透明像素，按图等权计算平均绝对误差。此项不评价动物识别。

```sh
r=training/runs
e=training/evaluation
python "$e"/fringes.py "$r"/fringes --offset 20 --count 40
node "$e"/fringes.cjs "$r"/fringes "$r"/rendered
python "$e"/fringes.py "$r"/fringes --offset 20 --count 40 --results "$r"/rendered
```

要比较升级前的自动修边，请在另一目录构建 [b2e5e9a](https://github.com/IndanthronBlue/pintu/tree/b2e5e9a8412d2a8a38acdd6bc4c4c51175e26119) 的离线编辑器。运行 `fringes.cjs` 时将第三个参数设置成该 HTML 的路径，并换一个结果目录。最后一条评分命令加上 `--baseline 旧版结果目录` 可获得逐图差值的配对统计。测试框架依赖这两个版本的内部接口。

## 数据边界与许可

公开的[汇总结果](results/)只含数值及校验信息。请不要提交本地照片、工程、数据集、生成的测试图或未审查的权重。自行编写的代码和从头训练的羽毛与毛发网络使用 [MIT](../LICENSE)。动物模型、U²-NetP、SlimSAM、ONNX Runtime Web 及其上游许可见[第三方说明](../THIRD_PARTY_NOTICES.md)。
