# 第三方组件与素材说明

[MIT 许可证](LICENSE)适用于 IndanthronBlue 的原创软件代码，包括编辑器、教程播放器、构建脚本和测试。下列组件和内容各有其权利归属。

## 软件与模型

| 组件 | 本仓库中的用途 | 作者与许可 |
| --- | --- | --- |
| [Lucide 1.8.0](https://github.com/lucide-icons/lucide) · [Feather](https://github.com/feathericons/feather) | [界面图标的 SVG 路径](vendor/lucide/icons.json) | Lucide Icons and Contributors，ISC。源自 Feather 的图标由 Cole Bemis 等提供，MIT。见[完整声明](vendor/lucide/LICENSE)。 |
| [jpeg-js 0.4.4](https://github.com/jpeg-js/jpeg-js) | [分行 JPEG 编码器](src/jpeg-rows.js)，改为增量输入以支持大图导出 | Eugene Ware 和 Adobe Systems Incorporated。BSD 三条款许可与免责声明保留在文件开头。 |
| [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0) | [JavaScript 加载器](vendor/onnxruntime-web/)和 [WebAssembly 引擎](ai/)。构建时将加载器与推理 Worker 合并，支持本地文件运行。 | Microsoft Corporation，[MIT](vendor/onnxruntime-web/LICENSE)。运行库所含其他组件的声明收录于 [ai/LICENSES.txt](ai/LICENSES.txt)。 |
| [U²-Net / U2NETP](https://github.com/xuebinqin/U-2-Net) | 自动与框选抠图。使用 [rembg 分发](https://github.com/danielgatis/rembg/releases/tag/v0.0.0)的 `u2netp.onnx` | Xuebin Qin 等，Apache License 2.0。 |
| [SlimSAM-77-uniform](https://github.com/czg1225/SlimSAM) | 点选主体。使用 [Xenova 导出](https://huggingface.co/Xenova/slimsam-77-uniform)的量化图像编码器与掩码解码器，来源为 [nielsr 的模型](https://huggingface.co/nielsr/slimsam-77-uniform)。 | Zigeng Chen、Gongfan Fang、Xinyin Ma 和 Xinchao Wang，Apache License 2.0。 |
| [RTMDet-Ins S](https://github.com/open-mmlab/mmdetection/tree/main/configs/rtmdet) | 野生动物实例分割。将[官方 COCO 权重](https://download.openmmlab.com/mmdetection/v3.0/rtmdet/rtmdet-ins_s_8xb32-300e_coco/rtmdet-ins_s_8xb32-300e_coco_20221121_212604-fdc5d7ec.pth)转换为 ONNX，折叠批归一化，保留十个动物分类通道，混合使用 FP16 和逐通道 INT8 权重，在 Worker 中解码实例蒙版。见[转换程序](training/wildlife/convert.py)。 | OpenMMLab / MMDetection Contributors，[Apache License 2.0](https://github.com/open-mmlab/mmdetection/blob/main/LICENSE)。 |
| [叠映羽毛与毛发模型](training/) | 从随机权重训练的边缘透明度估计器。仅使用程序生成的数据。 | IndanthronBlue，代码与 `feather-fur-v1.onnx` 按 [MIT](LICENSE) 分发。 |

U²-NetP 和 SlimSAM 权重按上述来源原样分发。RTMDet-Ins S 的衍生模型仍按 Apache License 2.0 分发。[模型清单](src/studio/models.json)记录了文件名、字节数和 SHA-256。[ai/LICENSES.txt](ai/LICENSES.txt)包含模型来源、修改说明、许可全文及运行库声明。在线部署时请保留该文件，离线编辑器会将它一并内嵌。

COD10K 和 COCO 的实拍评测图像及标注没有包含在本仓库、发布包或精修模型的训练数据中。其各自的授权条件仍然适用。详见[模型与评测说明](training/README.md)。

## 用户自行选择的实验模型

「只修这里」可在本机识别特定版本的 ViTMatte Small Composition-1k 量化 ONNX 文件。仓库、网站和离线构建均不包含该权重，编辑器也不会自动请求或分发它。原模型见 [HUST-VL/ViTMatte](https://github.com/hustvl/ViTMatte)，转换文件的身份信息见[本地导入模块](src/studio/enhancement.js)。文件校验只确认版本，不授予使用或再分发权。请仅选择自己有权使用的文件，遵守原模型、转换文件及相关数据的适用条款。

## 摄影作品与教程

摄影作品 © IndanthronBlue。公开示例仅含三张去除元数据的缩图。摄影作品及其缩图、界面截图中的摄影内容、教程视频、封面、章节缩略图、旁白、字幕、跟练内容和水印图案均不随代码授予 MIT 许可。教程播放器与导航的程序代码适用 MIT。

在其他网站、产品或发行包中使用这些内容前，请确认已有相应授权，或替换为自己有权分发的内容。检查范围包括 [示例图片](src/samples/)、[文档截图](docs/)、[教程素材](src/tutorial/)、[分章视频和资料包](tutorial/)，以及由这些文件生成的网页和离线 HTML。
