# 叠映拼图

把一组自然摄影作品排成物种图版，给每张照片标上中文名和学名，或从连拍中提取飞鸟，放到同一张背景上。排版、抠图和导出都在浏览器本地完成。

**[打开叠映拼图](https://indanthronblue.github.io/pintu/)** · [观看分章教程](https://indanthronblue.github.io/pintu/tutorial/) · [下载完整教程 MP4](https://github.com/IndanthronBlue/pintu/releases/download/tutorial-v1.3/dieying-tutorial-1080p.mp4) · [下载跟练资料](https://indanthronblue.github.io/pintu/tutorial/practice.zip)

[![叠映拼图编辑器，三张林鸟照片排成左侧主图和右侧两张副图，左侧面板可切换布局和边界渐变](docs/editor.jpg)](https://indanthronblue.github.io/pintu/)

## 选一种做法

| 想做的作品 | 从这里开始 | 可以调整什么 |
| --- | --- | --- |
| 物种图版、观察记录 | [模板拼图](https://indanthronblue.github.io/pintu/#template) | 2 至 16 张照片，每种数量提供 18 款经典、斜线和曲线布局。拖动分隔手柄调比例，单张可缩放、平移、水平或垂直翻转。 |
| 连拍海报、自定义版式 | [自由拼图](https://indanthronblue.github.io/pintu/#free) | 用直线或贝塞尔曲线分割画布，再逐区填图。也可以自由叠放照片，画出蒙版，调整图层顺序和编组。 |
| 飞鸟合成、透明素材 | [主体合成](https://indanthronblue.github.io/pintu/#cut) | 选定背景后自动、框选或点选抠图。可以从同一张照片提取多个主体，用保留和擦除画笔修整羽缘，单独导出透明 PNG。 |

## 试做一张带学名的图版

1. 打开模板拼图，直接用示例熟悉界面，或拖入自己的照片。第一次导入会替换示例。悬停在缩略图上，点右上角的 × 可以移除一张照片。
2. 在「排版」里选布局。点「按原图」让经典布局按照片比例分配空间。需要保留整只鸟时，在「图片」中选「完整显示」。把照片拖到另一格，等目标高亮后松开即可换位。
3. 在「边界渐变」中试用线性羽化、S 形羽化、高斯羽化或多频段融合。若鸟喙或尾羽变淡，先调小渐变宽度，再调整取景。
4. 打开「标注 → 批量标注 → 一行一图」，按预览顺序粘贴物种清单。下面三行仅演示格式，请按实际照片核对物种。

   ```text
   戴胜 | Upupa epops
   珠颈斑鸠 | Spilopelia chinensis
   黑鹳 | Ciconia nigra
   ```

   第二列自动换行并设为斜体。也可以从表格复制两列，空行会保留对应照片的原标注。每张图有八个标注位置，支持局部加粗、斜体、下划线、字号、文字颜色和描边。
5. 在「水印」里添加文字署名或透明图片，两种水印可以同时显示。点「导出图片」选择 JPG 或 PNG，再选原图尺寸、高清预设或自定义像素尺寸。

**自由拼图换位**　从一个已有照片的分区拖到另一个分区，分割线保持原位。想跨区拖动取景时，起拖前按住 Alt 或 Mac 上的 Option。按 Esc 可取消。

[视频教程](https://indanthronblue.github.io/pintu/tutorial/)共 15 章，约 22 分钟。可搜索「批量标注」「交换」「翼尖」等关键词跳到具体步骤。[跟练清单](src/tutorial/practice/章节与跟练清单.md)列出了示例版式、操作时间和需要准备的照片。

## 保存与隐私

| 想保留什么 | 操作 | 文件内容 |
| --- | --- | --- |
| 最终拼图 | 导出图片 | 合成后的 JPG 或 PNG。模板拼图的「原图尺寸」根据原片像素和当前取景计算。 |
| 单张导入文件 | 模板拼图 → 图片 → 保存单张原图 | 保留导入时的文件内容，可能含拍摄位置等元数据。内置示例为 1440 × 810 的缩图。 |
| 可继续编辑的作品 | 工程 → 保存本地工程 | 自由拼图和主体合成共用 `.dieying` 工程，**内含原始照片和蒙版**。 |
| 可复用的版式 | 工程 → 保存个人模板 | `.dylayout` 记录画布与分区等设置，不含照片、抠图结果、标注或水印。 |

模板拼图请在关闭页面前导出。自由拼图与主体合成需要下次继续编辑时，请先保存本地工程。若只想分享版式，选个人模板即可。

- 在线编辑器不会上传导入的照片。首次抠图会提示下载本地计算组件，自动或框选约 15.8 MB，点选约 25.0 MB。两者共用引擎，浏览器会尝试缓存已下载的文件。
- 建议使用近期版本的桌面 Chrome 或 Edge。抠图需要 WebAssembly，超大图导出和点选模型会占用较多内存。内存紧张时可用框选或调小输出尺寸。
- 「本机字体」需要浏览器支持并授权，也可以导入 TTF、OTF、WOFF 或 WOFF2。导入的字体只在当前页面使用，重新打开工程后需要再次导入。

## 从源码运行

准备 Git 和 **Node.js 22 或更高版本**。仓库已有模型、图标、运行库和分章视频，首次下载较大。构建仅使用 Node.js 内置模块，无需安装 npm 依赖。

```sh
git clone --depth 1 https://github.com/IndanthronBlue/pintu.git
cd pintu
npm run build
npm test
npm start
```

打开 [本地编辑器](http://127.0.0.1:8080/) 或 [本地教程](http://127.0.0.1:8080/tutorial/)。预览服务只监听本机，可通过环境变量 `PORT` 改端口。按 Ctrl+C 停止服务。

| 构建结果 | 用法 |
| --- | --- |
| `dist/site/` | 可部署到静态服务器的完整网站，包含抠图模型、分章视频和跟练资料。 |
| `dist/offline/叠映拼图.html` | 内嵌模型的独立编辑器，直接双击即可离线使用。 |
| `dist/offline/叠映拼图教程导航.html` | 离线教程目录与跟练资料。将[高清 MP4](https://github.com/IndanthronBlue/pintu/releases/download/tutorial-v1.3/dieying-tutorial-1080p.mp4)改名为 `叠映拼图使用教程.mp4` 放在同一目录，或在导航页手动选择视频。 |

仓库根目录的 `index.html` 是网页版。直接双击它时浏览器无法按网页方式读取模型，请通过本地服务打开，或使用内嵌模型的离线编辑器。

## 修改与发布

| 目录 | 内容 |
| --- | --- |
| [src/](src/) | 页面、模板编辑器、布局几何、渐变融合、分图标注和分块导出 |
| [src/studio/](src/studio/) | 自由画布、图层、分区交换、工程读写、蒙版和本地抠图 |
| [src/tutorial/](src/tutorial/) | 在线与离线导航模板、播放器、章节时间、讲解索引和跟练资料 |
| [scripts/](scripts/) · [tests/](tests/) | 构建、本机预览、资料打包和自动化测试 |
| [vendor/](vendor/) · [ai/](ai/) | 第三方图标、ONNX Runtime Web、模型与许可 |
| [tutorial/media/](tutorial/media/) | 已编码的分章视频，也是构建输入 |

修改 `src/` 后运行 `npm run build` 预览。要更新 GitHub Pages，运行 `npm run pages` 同步根目录和 `tutorial/` 下的两个 `index.html`，再运行 `npm test`。测试会重新构建，检查发布页一致性、离线模型、教程时间、布局和羽化算法。确认改动后将源码与两个发布页一同提交。本站从 `main` 分支根目录发布。

- 编辑跟练资料后，先运行 `python3 scripts/pack-practice.py` 更新 `tutorial/practice.zip`。仅重新打包资料时需要 Python 3 标准库。
- 增加图标时更新 [图标表](vendor/lucide/icons.json)并保留许可。替换模型时同步检查输入输出格式、[文件清单](src/studio/models.json)和 [AI 许可](ai/LICENSES.txt)。
- 更换示例时使用有权公开的缩图，移除定位与拍摄设备等元数据，更新 [示例清单](src/samples/index.json)中的 SHA-256。构建只读取清单中的图片。

## 许可

原创软件代码按 [MIT 许可证](LICENSE) 开源。允许商用、修改、再分发和闭源集成，分发代码副本或实质性部分时须保留版权与许可声明。

**摄影作品、截图中的照片、视频、教程内容和水印图案不在 MIT 授权范围内。** 发布自己的版本时，请换用有权分发的素材或另行取得授权。第三方代码、图标和模型沿用各自的许可，详见[第三方组件与素材说明](THIRD_PARTY_NOTICES.md)。
