# DoIMG

浏览器端多图层图片编辑器与绘图工具 —— 打开即用、界面克制；从轻量修图到选区、矢量、混合模式与编程绘图，全部在本地完成。当前版本 **v3.3**。

- **纯前端、零构建、零后端**：双击 `index.html` 即可使用，不需要安装依赖或启动服务。
- **本地优先**：图片不上传、没有后端接口，所有编辑与导出都在浏览器内完成；仅页面字体从 Google Fonts 加载，离线时自动回退系统字体。
- **模块化实现**：按功能拆分为独立脚本与样式，避免单文件膨胀。
- **可编程**：暴露 `window.DoIMG` 编程接口，AI 或自动化脚本可以直接调用绘图原语生成图像，结果仍可继续在界面里编辑（见下文）。

## 功能特性

**打开与新建**

- 打开本地图片、拖拽导入、`Ctrl + V` 粘贴导入，自动读取 EXIF 方向
- 「图片图层」支持一次选择多张图片逐层导入；打开 `.doimg` 工程恢复完整多图层文档
- 新建指定尺寸的空白画布，可设置常见预设与背景色

**画布调整**

- 亮度、对比度、饱和度、色相实时调整，单项可复位
- 滤镜预设：原图、黑白、胶片、清淡、冷调、暖调、反色

**图层**

- 背景固定在最底层，支持新建空白 / 图片 / 文字图层，复制、删除、上移下移、显隐、不透明度
- 图层缩略图、类型标签（图片 / 文字 / 矩形）
- 点哪拖哪：未启用绘制工具时，在画布上按下即按像素命中选中指针下的图层并拖动它，点空白处选中背景（不会误移当前层）；控制框内拖动始终操作当前激活层
- 选择工具（顶栏箭头按钮或 `V`）：显式切换点选模式，点击画布按像素命中选中任意图层，点击空白处选中背景；与其他绘制工具互斥
- 文字图层可直接编辑内容、字体、字号、颜色、粗体 / 斜体、对齐、描边与阴影，画布贴合文字内容
- 双击画布任意图层自动切到选择工具并切换选中该图层；双击文字层同时聚焦右侧输入框直接改字，绘制工具激活或裁剪/锁定时不打断绘制
- 矩形工具拖拽生成独立图层，可调颜色、四角圆角与宽高
- 图层级非破坏性缩放（`scaleX/scaleY`）与旋转：控制框 8 个手柄缩放/拉伸，上方圆形手柄拖动旋转并实时预览
- 图层位置 X/Y 精确输入；绘制工具激活时控制框与手柄保持显示，画布仍可正常落笔
- 16 种图层混合模式（正常/正片叠底/滤色/叠加/柔光/颜色减淡等）、图层蒙版（全显/全隐/按选区生成/删除）、图层组、双击改名、图层锁定（禁止绘制、移动与删除）
- 矢量图层保留路径数据，可在「历史」面板重新填充、描边重绘

**绘制**

- 选区系统（`M`）：矩形 / 椭圆 / 套索 / 魔棒（容差与连通性），支持羽化、反选（`Ctrl+Shift+I`）、全选（`Ctrl+A`）、取消（`Ctrl+D`），所有绘制/填充/擦除自动限制在选区内
- 吸管取色（`I`）与最近使用色板，取色同步更新画笔、矢量与文字颜色
- 画笔 9 种预设（硬边/柔边/喷枪/铅笔/蜡笔/炭笔/水彩/马克笔/喷溅），硬度、流量、平滑、压感可调，笔触 1–120px；橡皮擦擦为透明
- 涂抹组（`S`）：模糊、锐化、减淡、加深、涂抹、图章（Alt+点击设取样点），半径与强度可调
- 对称绘制：垂直轴 / 水平轴 / 四象限 / 径向 N 份，作用于画笔与几何绘制
- 填充工具：顶栏一个按钮，下方选类型「整层 / 油漆桶」——整层填充把当前图层整体填满，油漆桶按容差做像素级连通区域填充；两者都支持纯色 / 线性渐变 / 径向渐变、终点色与锁定透明度
- 形状工具组：顶栏一个「形状」按钮（图标随当前形状切换），点击激活/关闭；矩形、椭圆、多边形、直线在下方参数条的「类型」里切换；填充色与描边色/线宽独立可调，输出为独立图层，矢量形状保留可编辑路径
- 画笔与钢笔：顶栏「画笔」按钮下以「画笔 / 钢笔」类型切换；画笔含 9 种笔刷预设与压感/流量/平滑，钢笔为贝塞尔曲线（点击加点、拖动出曲线手柄、点起点闭合、双击/Enter/ESC 结束），填充色与描边色/线宽独立可调，输出为独立图层
- 矩形工具带实时预览，松手才生成图层

**变换与裁剪**

- 左转 / 右转 90°、水平 / 垂直翻转：选中普通图层时只作用于该图层，选中背景时作用于整个文档
- 裁剪支持自由拖拽、四角圆角、旋转裁剪框（仅非背景层），可按 `Enter` 应用、`Esc` 取消

**视图**

- 5%–800% 分级缩放、滚轮以光标为锚点缩放、适配窗口、回到 100%
- 顶部与左侧标尺、可拖出的水平 / 垂直辅助线、空格 + 拖动平移画布
- 右侧控制面板分「图层」「画布」「历史」三个标签页，可整体隐藏；历史面板支持点击任意步骤回跳，并可载入不参与导出的浮动参考图

**历史与导出**

- 快照式撤销 / 重做，覆盖调整、滤镜、裁剪、旋转翻转、图层增删排序与变换、绘制、文字编辑等操作
- 导出 PNG / JPG / WEBP，可设置 JPG/WEBP 画质、自定义文件名，按原图分辨率输出
- 工程保存：导出 `.doimg` 单文件工程（内嵌各图层 PNG 与位置/旋转/缩放/不透明度/文字/调整参数），再次打开可完整恢复多图层文档
- 导出弹窗内「图片 / 工程」切换，「新建」菜单「打开工程」入口

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `V` | 选择工具（按像素点选图层） |
| `M` | 选区工具（矩形 / 椭圆 / 套索 / 魔棒） |
| `I` | 吸管取色 |
| `S` | 涂抹 / 图章组 |
| `空格` + 拖动 | 平移画布 |
| `Ctrl + A` / `Ctrl + D` / `Ctrl + Shift + I` | 全选 / 取消选区 / 反选 |
| `Ctrl + Z` / `Ctrl + Shift + Z` 或 `Ctrl + Y` | 上一步 / 下一步 |
| `Ctrl + N` / `Ctrl + O` / `Ctrl + S` | 新建画布 / 打开图片 / 导出 |
| `Ctrl + 0` / `Ctrl + 1` / `Ctrl + +` / `Ctrl + -` | 适配窗口 / 100% / 放大 / 缩小 |
| `R` / `G` | 显示或隐藏标尺 / 辅助线 |
| `Enter` / `Esc` | 应用裁剪、结束钢笔 / 取消当前操作 |

在输入框中输入文字时，单键工具快捷键不生效。

## AI 编程接口（`window.DoIMG`）

除鼠标交互外，编辑器暴露稳定的编程接口，AI 可直接调用绘图原语生成任意图，结果与手动绘制完全共用图层、选区、蒙版、混合模式、历史与 `.doimg` 工程管线，之后仍可在界面里继续编辑。坐标统一为文档像素，全部操作在本地浏览器内完成，不发出网络请求；可在浏览器控制台或 Playwright 等自动化脚本中调用。

```js
DoIMG.newDoc(800, 600, '#fff8ee');
DoIMG.fillAll(DoIMG.linearGradient(0, 0, 800, 600, ['#d8ecff', '#fff1d6']), { newLayer: true, name: '天空' });
DoIMG.ellipse(400, 260, 120, 130, '#f2a65a', { newLayer: true, name: '头部', stroke: '#5a3418', strokeWidth: 4 });
DoIMG.bezier([['M', 370, 290], ['Q', 400, 310, 430, 290]], { color: '#5a3418', size: 3 });
DoIMG.stroke([[80, 500], [140, 440], [200, 500]], { color: '#3a9d5d', size: 6, brush: 'chalk' });
DoIMG.text('标题文字', { x: 400, y: 540, size: 40, bold: true });
DoIMG.addLayer({ name: '光晕', blend: 'soft-light', opacity: 0.7 });
DoIMG.ellipse(400, 260, 180, 180, DoIMG.radialGradient(400, 260, 180, ['#ffd27a', '#ffffff00']));
DoIMG.addMask(null, 'white');
DoIMG.exportProject('作品');
```

主要方法：
- **文档与图层**：`newDoc / openImage / addLayer / selectLayer / removeLayer / duplicateLayer / setLayer / reorderLayer / addMask / removeMask / listLayers`
- **绘制**：`stroke / line / bezier / fillPath / rect / roundRect / ellipse / polygon / fillAll / bucket / linearGradient / radialGradient / text / addImage / setPixels / smudge`（`setPixels` 直接写入 RGBA 像素数组或 base64，用于逐像素精确复刻）
- **选区与工具**：`selectRegion / selectAll / deselect / invertSelection / feather / sample / setColor / setBrush / setFlow / setSize / setSymmetry / setBlend / setAdjustments`
- **辅助与输出**：`setReference / clearReference / redrawVector / undo / redo / jumpTo / historyInfo / exportDataURL / exportPNG / serializeProject / exportProject / run(commands)`

## 快速开始

1. 下载或克隆本仓库；
2. 双击 `index.html`（或拖进浏览器）即可使用。

无需 Node.js、无需安装依赖、无需构建。建议使用较新版本的 Chrome / Edge / Firefox / Safari。

## 目录结构

```
.
├─ index.html            入口：顶栏、舞台、视图栏、控制面板、弹窗
├─ css
│  ├─ base.css           主题变量、全局重置、按钮
│  ├─ layout.css         顶栏、工作区、舞台/视口、标尺、面板骨架
│  ├─ components.css     裁剪、滑块、滤镜、导出、辅助线、视图栏、弹窗等组件
│  └─ responsive.css     900px / 520px 断点与动效偏好
├─ js
│  ├─ utils.js           通用工具（clamp / cloneCanvas / downloadBlob）
│  ├─ state.js           状态工厂、滤镜预设、图层合成绘制
│  ├─ dom.js             元素引用、载入态切换、滑杆填充与格式化
│  ├─ engine.js          共享绘图引擎：选区、蒙版、混合、图层组、笔刷、对称与路径
│  ├─ layer-model.js     图层数据模型：Layer 基类与 Base/Raster/Image/Text/Shape/Group 子类
│  ├─ renderer.js        视图缩放渲染与渲染事件广播
│  ├─ layers.js          图层数据、增删排序、文字与矩形、混合/蒙版/组/改名/锁定
│  ├─ paint.js           9 种笔刷预设、橡皮擦、矩形、纯色/渐变填充、像素级油漆桶
│  ├─ vector.js          钢笔（贝塞尔）、椭圆、多边形、直线，保留可编辑路径
│  ├─ shapemenu.js       形状工具：顶栏按钮激活 + 参数条类型切换（矩形/椭圆/多边形/直线）与图标同步
│  ├─ select.js          选择图层工具：点击画布按 Alpha 命中并选中任意图层
│  ├─ selection.js       选区工具：矩形/椭圆/套索/魔棒、羽化、反选与蚂蚁线
│  ├─ extratools.js      吸管与色板、涂抹组、对称绘制设置
│  ├─ move.js            图层移动、8 手柄缩放与旋转手柄
│  ├─ crop.js            裁剪模式与裁剪框交互
│  ├─ transform.js       旋转参数条（左转/右转/翻转）
│  ├─ tune.js            调整滑杆与滤镜预设
│  ├─ importer.js        文件选择 / 拖拽 / 粘贴导入
│  ├─ newdoc.js          新建画布弹窗与创建流程
│  ├─ exporter.js        全分辨率导出
│  ├─ project.js         .doimg 工程导出与导入（多图层保存/恢复）
│  ├─ controls.js        格式与画质、面板显隐、导出入口
│  ├─ zoom.js            缩放、滚轮锚点缩放、空格平移
│  ├─ guides.js          标尺与辅助线
│  ├─ history.js         快照式撤销 / 重做、历史条目与任意步骤回跳
│  ├─ pro-features.js    历史面板、浮动参考图、矢量改色重绘
│  ├─ ai-api.js          window.DoIMG 编程绘图接口
│  ├─ shortcuts.js       全局快捷键
│  └─ app.js             依赖装配与生命周期
└─ docs
   ├─ requirements.md    需求文档（与实现同步）
   └─ design.md          设计文档（架构、状态模型、关键交互）
```

## 架构要点

- **脚本组织**：按依赖顺序加载经典 `<script>`，各模块挂载到 `window.Doimage` 命名空间；`app.js` 负责装配与生命周期。
- **图层数据模型**：`layer-model.js` 定义统一的 `Layer` 基类，包含全部图层共享的画布、可见性、不透明度、偏移、旋转与缩放字段；`BaseLayer / RasterLayer / ImageLayer / TextLayer / ShapeLayer` 按用途继承扩展，`D.createLayer()` 是唯一创建入口。`type` 字段仅作持久化标识，历史快照与普通数据拷贝不会丢失原型（撤销时由 `D.rehydrateLayer()` 恢复）。
- **渲染**：单个 `<canvas>` 作为展示层，每个图层各自持有离屏画布；先把可见图层从底到顶合成到离屏画布，再对**合成结果整体**应用亮度/对比度/饱和度/色相与滤镜（`D.renderDocument()`，预览与导出共用），避免逐层钳位造成色差。
- **状态与历史**：集中式 `state`；撤销 / 重做为整份快照，提交时比较快照差异，避免无意义记录。
- **样式**：原生 CSS，按 `base → layout → components → responsive` 分层，主题色与尺寸由 CSS 变量控制。

## 文档

- [需求文档](docs/requirements.md)：功能编号、边界条件、验收场景与变更记录
- [设计文档](docs/design.md)：技术约束、模块职责、状态模型、关键交互实现

两份文档与实现保持同步：功能变更时同步更新文档并在变更记录登记，`index.html` 中静态资源的 `?v=` 查询参数随版本递增。

## 贡献

欢迎提交 Issue 和 Pull Request。改动功能时请同步更新 `docs/requirements.md` 与 `docs/design.md`，并在 `index.html` 中递增静态资源的 `?v=` 版本号，避免浏览器缓存旧脚本。

## 许可

本项目基于 [MIT License](LICENSE) 开源。
