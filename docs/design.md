# DoIMG 设计文档

> 本文档描述当前实现结构与关键技术决策，与 [需求文档](requirements.md) 配套。需求变更时同步更新本文档与截图/字段说明，并登记变更记录。
>
> 文档版本：v3.3　最后更新：2026-12-23

## 1. 技术选型与约束

- **纯前端、零构建**：直接双击 `index.html` 运行，不使用打包器、框架或 ESM。
- **脚本组织**：按依赖顺序加载经典 `<script>`，所有模块挂载到 `window.Doimage` 命名空间。
- **渲染**：单个 `<canvas>` 展示层 + 离屏画布保存像素数据；滤镜使用 Canvas 2D `ctx.filter`。
- **样式**：原生 CSS，按 `base → layout → components → empty → responsive` 分层。
- **语言**：界面文案与代码注释统一中文。

这样做的原因：满足离线、单文件双击可用、易审查的诉求，同时通过模块拆分避免单文件膨胀。

## 2. 目录结构

```
.
├─ index.html              入口：顶栏、舞台、视图栏、控制面板、新建弹窗
├─ css
│  ├─ base.css             主题变量、全局重置、按钮
│  ├─ layout.css           顶栏、工作区、舞台/视口、标尺、面板骨架
│  ├─ components.css       信息条、裁剪、滑块、滤镜、导出、辅助线、视图栏、弹窗
│  └─ responsive.css       900px / 520px 断点与动效偏好
└─ js
   ├─ utils.js             clamp / cloneCanvas / downloadBlob
   ├─ state.js             默认值、滤镜预设、状态工厂、滤镜字符串构建
   ├─ dom.js               元素引用、载入态切换、滑杆填充与格式化
    ├─ layer-model.js       图层数据模型：Layer 基类与 Base/Raster/Image/Text/Shape 子类、createLayer/rehydrateLayer
   ├─ renderer.js          视图缩放渲染、图层合成、渲染事件广播
   ├─ layers.js            图层数据、类型（普通/图片/文字）、面板、增删排序、文字重绘与文档级变换
   ├─ paint.js             软边/喷枪笔刷、橡皮擦、矩形、纯色/渐变填充、像素级油漆桶
   ├─ vector.js            钢笔（贝塞尔）、椭圆、多边形、直线
   ├─ shapemenu.js         形状工具：顶栏按钮激活 + 参数条类型切换（矩形/椭圆/多边形/直线）、图标与高亮同步
    ├─ select.js            选择工具：点击画布按 Alpha 命中并选中任意图层（V 快捷键）
   ├─ move.js              未启用绘制工具时拖动平移当前图层
   ├─ crop.js              裁剪模式、裁剪框拖拽、坐标换算与应用
   ├─ transform.js         旋转与镜像
   ├─ tune.js              调整滑杆与滤镜预设交互
   ├─ importer.js          文件选择/拖拽/粘贴导入
   ├─ newdoc.js            新建画布弹窗与创建流程
   ├─ exporter.js          全分辨率导出
   ├─ project.js           .doimg 工程导出与导入（多图层保存/恢复）
   ├─ controls.js          格式/画质、面板显隐、导出入口（图片/工程切换）
   ├─ zoom.js              缩放分级、适配/100%、滚轮光标锚点缩放与空格平移
   ├─ guides.js            标尺刻度、辅助线创建/拖动/删除、显示开关
   ├─ history.js           快照式撤销/重做与按钮可用状态
   ├─ shortcuts.js         全局快捷键
   └─ app.js               依赖装配、生命周期与窗口缩放
```

脚本加载顺序：`utils → state → dom → renderer → layers → paint → vector → shapemenu → move → crop → transform → tune → importer → newdoc → exporter → project → controls → zoom → guides → history → shortcuts → app`（`shapemenu` 依赖 `paint`/`vector` 已就位）。

## 3. 模块职责

| 模块 | 工厂方法 | 职责 | 依赖 |
| --- | --- | --- | --- |
| utils | - | 通用纯函数 | - |
| state | `createState` / `buildFilter` / `renderDocument` | 编辑状态、预设与滤镜串、先合成后滤镜的统一渲染流程 | - |
| layer-model | `createLayer` / `rehydrateLayer` | Layer 基类与 Base/Raster/Image/Text/Shape 子类，图层数据契约 | - |
| dom | `getElements` / `setLoaded` | DOM 引用与显示状态 | - |
| renderer | `createRenderer` | 计算缩放、合成图层到展示画布、广播渲染 | dom/state |
| layers | `createLayers` | 图层模型与类型、背景层约束、面板、增删排序、不透明度、画布尺寸调整、文字重绘、文档级裁剪/旋转/翻转 | dom/state/renderer |
| paint | `createPaint` | 软边/喷枪笔刷、橡皮擦、矩形、纯色/渐变填充、像素级油漆桶 | dom/state/renderer/layers |
| vector | `createVector` | 钢笔（贝塞尔）、椭圆、多边形、直线，栅格化为独立图层；覆盖层预览锚点/手柄 | dom/state/renderer/layers |
| shapemenu | `createShapeMenu` | 形状工具：顶栏单按钮激活/关闭当前形状，参数条类型按钮组切换五种形状并同步两份高亮、图标与禁用（幂等激活） | state/paint/vector |
| select | `createSelect` | 选择工具：点击画布按图层从顶到底做像素级 Alpha 命中并选中该层（V 快捷键），空白处选中背景；与绘制/矢量工具互斥 | state/els/layers |
| move | `createMove` | 未启用绘制工具时拖动平移当前图层（背景层除外） | dom/state/renderer/layers |
| crop | `createCrop` | 裁剪框交互与应用（背景层调 layers.cropAll，其他层调 layers.cropLayer） | state/renderer/layers |
| transform | `createTransform` | 旋转/镜像下拉菜单与操作（调用 layers） | state/renderer/crop/layers |
| tune | `createTune` | 调整与滤镜预设 | state/renderer |
| importer | `createImporter` | 图片解码与导入 | state/renderer |
| newdoc | `createNewDoc` | 新建画布、尺寸预设与背景、文件下拉（新建画布/打开图片） | state/renderer/layers |
| exporter | `createExporter` | 导出 PNG/JPG/WEBP | state |
| controls | `createControls` | 导出弹窗、面板显隐与标签页 | state/exporter |
| zoom | `createZoom` | 缩放控制（按钮、快捷键、滚轮）与空格平移 | state/renderer |
| guides | `createGuides` | 标尺与辅助线 | state/renderer |
| history | `createHistory` | 快照式撤销/重做、重置按钮状态 | state/renderer/layers/tune/crop |
| shortcuts | `createShortcuts` | 键盘映射 | 各交互模块 |
| app | IIFE | 装配与初始化 | 全部 |

各模块只暴露必要方法（如 `renderer.render/subscribe`、`guides.toggleRulers`），不直接读写彼此的私有变量。

## 4. 状态模型

`state` 为单一可变对象，由 `app.js` 创建后注入各模块。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `source` | HTMLCanvasElement \| null | 原图像素，用于重置 |
| `work` | HTMLCanvasElement \| null | 文档画布（始终等于背景层画布），缩放、标尺、裁剪、导出读取它的尺寸；当前图层另由 `activeLayerId` 指向 |
| `layers` | `{id, name, canvas, visible, opacity, isBase, type, offsetX, offsetY, rotation, bounds?, shape?}[]` | 图层列表，数组顺序从底到顶；`type` 为 `base` / `raster` / `image` / `text`；`offsetX/offsetY` 为相对画布的像素偏移（可为负），`rotation` 为绕图层中心的旋转角度（度，-180～180，背景层恒为 0），`scaleX/scaleY` 为非破坏性缩放倍率（默认 1，仅图片/空白/矩形图层可调），`bounds` 仅文字层保存文字块本地边界；`shape = { radius: {tl,tr,br,bl}, color }` 仅矩形图层保存，圆角为原图像素、四角独立 |
| `activeLayerId` | number \| null | 当前图层 ID |
| `name` | string | 文件名/文档名，用于导出文件名 |
| `adjustments` | `{brightness, contrast, saturation, hue}` | 调整参数，默认 `{100,100,100,0}` |
| `preset` | string | 当前滤镜键名，见 `D.PRESETS` |
| `cropMode` | boolean | 是否处于裁剪模式 |
| `cropRect` | `{x,y,width,height}` \| null | 裁剪框，单位为**展示像素** |
| `format` | `'png' \| 'jpeg' \| 'webp'` | 导出格式，默认 `png` |
| `quality` | number | JPG 画质 0–1 |
| `scale` | number | 当前展示像素 / 原图像素 |
| `zoom` | `'fit' \| number` | 视图缩放模式 |
| `fitScale` | number | 最近一次适配计算值 |
| `showRulers` | boolean | 标尺开关 |
| `showGuides` | boolean | 辅助线开关 |
| `guides` | `{id, axis:'h'\|'v', pos}[]` | 辅助线，`pos` 为**原图像素**坐标 |

约定：`state.guides` 的位置永远使用原图像素，展示位置在渲染时乘以 `scale`。

## 5. 坐标与缩放体系

### 5.1 两套坐标

- **原图像素**：文档的实际尺寸，等于任一图层的画布尺寸（`state.work.width/height`），导出与数据存储使用。
- **展示像素**：画布在页面上的 CSS 尺寸，交互事件使用。

换算统一通过 `state.scale`：

```
展示坐标 = 原图坐标 × state.scale
原图坐标 = 展示坐标 ÷ state.scale
```

### 5.2 缩放计算（renderer.js）

1. `measureFit()`：取舞台视口可视区减去内边距，计算 `fit = min(availW/w, availH/h, 1)` —— 适配只缩小不放大。
2. 目标比例：`state.zoom === 'fit' ? fit : Number(state.zoom)`。
3. 安全上限：单边背板不超过 `8192px`，比例被 `clamp` 到 `0.02` 以上。
4. 取整后回写 `state.scale = width / work.width`，保证交互坐标系与 DOM 尺寸一致。
5. 设备像素比最高 2；若 `width × dpr` 或 `height × dpr` 超过 4096，则降为 1，控制显存。
6. 展示比例 ≥ 2 时关闭平滑，放大后呈现像素块。

### 5.3 缩放交互（zoom.js）

- 分级比例：5%、10%、25%、50%、75%、100%、150%、200%、300%、400%、600%、800%。
- 最大比例：`max(1, min(8, 7000/宽, 7000/高))`，避免超大画布撑爆内存。
- 放大/缩小取相邻档位；「适配」写回 `'fit'`；点击百分比回到 100%。
- 缩放前后按“锚点对应的画面位置”补偿滚动；按钮缩放锚点为视口中心，滚轮缩放锚点为光标位置。
- 滚轮：监听 `.stage-viewport` 的 `wheel`（`passive: false`），`preventDefault` 后在档位表 `0.05/0.1/0.25/0.5/0.75/1/1.5/2/3/4/5/6/8` 中取相邻档（中段步长 0.5 或 1），不再连续计算比例。
- 档位上限取 `maxScale()`，已处于最高/最低档时滚轮无变化；缩放位置仍以光标为锚点。
- 裁剪模式中禁止按钮与滚轮缩放。

### 5.4 裁剪换算（crop.js）

- 裁剪框 `state.cropRect` 存在展示像素坐标下，默认等于当前图层范围：背景层为整张画布；其他图层按 `offsetX/offsetY` 与画布尺寸乘以 `state.scale`，并夹紧到画布内（`layerRect()`）。无图层时回退为内缩 12%。
- 操作条宽高输入以原图像素显示裁剪框尺寸，`change` 时换算回展示像素并夹紧到最小 24px，非旋转态再夹紧到画布剩余空间（旋转态允许越界，上限 8000），左上角保持不动；拖动裁剪框时由 `paintBox()` → `syncSizeInputs()` 实时回填（正在编辑的输入框不覆盖）。
- 角度输入（`#cropAngle`，-180～180，正值顺时针）：`enter()` 用 `layers.isBaseActive()` 判断，裁剪背景层时把值重置为 0 并禁用输入（`title` 提示“背景裁剪不支持旋转”），只有非背景图层可旋转；`paintBox()` 给 `#cropBox` 设 `transform-origin: 50% 50%` 与 `translate(x, y) rotate(角度)`，旋转的是裁剪框（遮罩）本身，`#canvas` 不再做任何旋转；四角手柄随框旋转、仍可拖动，`onPointerMove()` 将指针位移反向旋转到框坐标系（`lx = dx·cos + dy·sin`、`ly = -dx·sin + dy·cos`），按拖动的角增减宽高，并把「尺寸变化的一半」旋回屏幕作为中心位移，保证被拖动角的对角不动；旋转时整体拖动与缩放都不做画布边界夹紧。应用时角度传给 `cropAll/cropLayer`（`translate(sw/2, sh/2) → rotate(-角度) → translate(-(sx+sw/2), -(sy+sh/2))`）：预览里裁剪框顺时针旋转而内容不动，取框内内容必须用反向旋转才能输出正向画面，框外区域透明，框外区域透明；角度非 0 时 `sx/sy` 不夹紧，允许框越过画布边界，输出尺寸上限 8000。
- 应用时：`sx = clamp(round(rect.x / scale), 0, w-1)`，宽高同理并夹紧到剩余区域。
- 裁切范围取决于当前图层：背景层走 `layers.cropAll()`（重建全部图层、改变画布尺寸）；其他图层走 `layers.cropLayer()`（画布尺寸不变，仅清除框外像素）。
- 裁剪进行中由 `app.js` 的 `syncLayerLock()` 把 `.panel` 设为 `inert` 并禁用 `#textBtn/#imageBtn`、置 `state.layerLocked`，`move.js` 据此禁止拖动图层，保证裁剪目标中途不被新建、修改或切换。
- 锁定与解锁必须成对经过 `syncLayerLock()`：它由 `crop` 的 `onModeChange` 与 `transform.setOpen()` 的 `onToggle` 触发。任何地方都不允许直接修改 `#rotateActions.hidden`（会跳过 `onToggle`，使 `.panel` 的 `inert` 与 `state.layerLocked` 停在锁定状态，图层面板的排序/选择/参数全部失效）。绘制工具切换统一走 `paint` 的 `onToolOpen` 回调 → `transform.close()`。
- 四角圆角：`readRadii()` 读取裁剪操作条 `#cropTL/#cropTR/#cropBL/#cropBR` 四个输入（原图像素），`paintBox()` 把四角乘 `state.scale` 写成裁剪框的 `border-radius` 实时预览；应用时把圆角传给 `cropAll/cropLayer`，在结果画布上用 `destination-in` + `shapePath` 遮罩，圆角外像素透明。
- 最小裁剪尺寸：展示像素 24px。
- 窗口尺寸变化时 `relayout()` 先按比例归一化裁剪框，重新渲染后再还原，保证裁剪范围不漂移。

### 5.5 辅助线坐标（guides.js）

- 辅助线层 `#guideLayer` 是 `.stage` 的直接子元素（绝对定位 `inset:0`、`z-index:2`、不接收指针事件），因此线条可横跨整个舞台，包含画布外的深色区域。
- 从标尺按下时将指针位置换算为原图坐标；`state.guides` 中的 `pos` 始终是原图像素，可为负值或超过画布边长。
- 展示位置 = 画布相对舞台的偏移 + `pos × scale`：`offsetX = canvasRect.left - stageRect.left`、`offsetY = canvasRect.top - stageRect.top`，水平线 `top = offsetY + pos × scale`，垂直线 `left = offsetX + pos × scale`。
- `syncGuides()` 在渲染、视口滚动与窗口 resize 时调用，保证辅助线随画布同步滚动/缩放；`pos` 不做范围夹紧，辅助线可以位于画布之外的舞台区域，裁剪/旋转后也不会被自动过滤。
- 删除规则：拖动结束时若水平线落在顶部标尺内（≤22px）、或垂直线落在左侧标尺内（≤22px），自动删除；标尺隐藏时不触发该规则。

### 5.6 画布平移（zoom.js）

- 按住 `Space`（`event.code === 'Space'`）时进入平移待命态，`body` 加 `.pan-ready`，光标为 `grab`；按下左键后加 `.panning`，光标为 `grabbing`。
- 拖动时按指针位移更新 `state.panX/panY`，并给 `.canvas-wrap` 设置 `transform: translate(...)`；不改变缩放与画布尺寸，也不依赖滚动范围，因此在适配视图下同样可以拖动。
- 平移量不夹紧，画布可以移动到舞台任意位置；`renderer.render()` 与 `applyPan()` 都会写入同一 transform。
- 「适配窗口」先将 `panX/panY` 归零，再按适配比例渲染，使画布回到居中。
- 松开空格、窗口失焦、`pointerup/pointercancel` 均结束平移；输入框、按钮聚焦时不劫持空格，弹窗打开或裁剪模式下不触发。
- 空格按下时 `preventDefault()`，避免页面滚动或按钮被空格激活。

## 6. 渲染与事件流

`renderer.render()` 流程：

1. 计算 `fit` 与最终 `scale`（见 5.2）。
2. 设置展示画布背板尺寸与 CSS 尺寸，重设 transform。
3. 调用 `D.renderDocument(ctx, state, width, height)`：先把可见图层（`globalAlpha = opacity`、偏移/旋转/缩放）合成到离屏画布，再对**合成结果整体**应用 `ctx.filter = D.buildFilter(state)`；`D.drawLayers()` 只负责无滤镜的图层合成。这样亮度 200% 不会先被逐层钳位到 255 再与半透明层混合，预览与导出结果一致。无 `ctx.filter` 的浏览器用 `D.applyFilterFallback()` 做像素级后备。

`D.drawLayers(ctx, state, width, height)` 被预览与导出复用；隐藏或 `opacity <= 0` 的图层跳过。绘制比例以背景层（文档尺寸）为基准：`kx = width / state.work.width`，各图层按 `canvas.width × scaleX × kx` 绘制在 `offset × kx` 处，因此内容尺寸小于文档的文字/图片/矩形图层不会被拉伸。偏移只影响绘制位置，移出画布的内容仍保留在图层内，可再移回；`rotation` 以缩放后图层中心为轴心旋转，不影响偏移；缩放是非破坏性的，只影响绘制与导出。
4. 更新画布容器尺寸与缩放百分比。
5. 依次触发 `renderer.subscribe()` 注册的回调。

订阅者：

- `guides`：同步辅助线 DOM 位置、重绘标尺、刷新开关状态。
- `zoom`：无需额外处理，缩放百分比由渲染器写入。

其他触发渲染的入口：导入、新建、调整滑杆、滤镜、旋转/镜像、裁剪应用、重置、窗口尺寸变化。

窗口缩放采用 `requestAnimationFrame` 合并；若正在裁剪走 `crop.relayout()`，否则直接 `renderer.render()`。

## 7. DOM 结构与关键 ID

```
body
├─ header.topbar
│  ├─ .topbar-tools：.tool-group × 4（.tool-menu-wrap（#newBtn + #fileMenu：#fileNew #openBtn）｜#undoBtn #redoBtn #resetBtn｜#textBtn #imageBtn #rectBtn｜#cropBtn #rotateBtn #brushBtn #eraserBtn #fillBtn）
│  │                 #rotateBtn 无下拉，参数在画布底部 #rotateActions；绘制工具同理使用 #toolActions
│  └─ .topbar-actions：#exportBtn
├─ main.workspace
│  ├─ section.stage#stage
│  │  ├─ .stage-viewport#stageViewport
│  │  │  └─ .canvas-wrap#canvasWrap → #canvas、#shapePreview（矩形预览）、.layer-box#layerBox（8 个 .lb-handle 缩放手柄）、#cropLayer
│  │  ├─ #guideLayer（舞台级辅助线叠加层，通栏显示）
│  │  ├─ .ruler-wrap#rulerWrap → #rulerH/#rulerHCanvas、#rulerV/#rulerVCanvas
│  │  ├─ .view-bar#viewBar（#rulerToggle #guideToggle #zoomOut #zoomValue #zoomIn #fitBtn #panelToggle）
│  │  └─ #cropActions（宽高 #cropW #cropH 与角度 #cropAngle（`.crop-size`）、四角圆角 #cropTL #cropTR #cropBL #cropBR（`.crop-radii`）、#cancelCrop #applyCrop）
│  │  └─ #toolActions（hidden）：#toolSizeGroup（#paintSize + 输出值）、#toolColorGroup（.tool-color：原生 #paintColor）、#toolCancel（矩形颜色在右侧 #shapeGroup，不显示此条）
│  │  └─ #rotateActions（hidden）：#rotateLeft #rotateRight #flipH #flipV、#rotateClose（关闭）
│  └─ aside.panel
│  ├─ .panel-head（.panel-tabs：#tabLayers #tabCanvas）
│  ├─ #paneLayers → 图层标题行（图层 + #layerCount 紧跟标题 + 右侧 .layer-add-wrap（#layerAdd + #layerMenu：#addRaster #addImage #addText））
│  │          #layerList（行内 .layer-eye / .layer-thumb / .layer-name / .layer-kind / .layer-row-actions：.row-icon[data-action=dup|up|down|del]）
│  │          .layer-divider（图层列表与配置项的分割线）
│  │          #layerOpacity
│  │          #posGroup（hidden，非背景图层）→ #layerX #layerY
│  │          #textGroup（hidden）→ #textContent #textSize #textColor
│  │          #shapeGroup（hidden）→ 四角圆角 #shapeTL #shapeTR #shapeBL #shapeBR（`.corner-row`）+ #shapeW #shapeH + 颜色 #shapeColor（`.shape-color-row`）
│  ├─ #paneCanvas（hidden）→ 调整 #brightness #contrast #saturation #hue（#resetAdjust）、滤镜 #presets
│  └─ .panel-foot
├─ #fileInput
├─ #layerImageInput（hidden，图片图层选文件）
├─ .modal#newModal（#newPresets #newW #newH #newBg #newCreate）
└─ .modal#exportModal（#exportFormats #exportName #exportExt #exportQualityBlock #exportQuality #exportFileName #exportConfirm）
```

舞台采用分层叠加结构：

- **舞台视口**：`.stage-viewport` 绝对铺满并 `overflow:hidden`，画布由 `margin:auto` 居中；缩放或空格平移通过 `.canvas-wrap` 的 `transform` 调整位置，不使用滚动条。
- **辅助线层**：`#guideLayer` 直接挂在 `.stage` 下、绝对铺满（`inset:0`、`z-index:2`），不随视口裁剪，因此线条能通栏延伸至画布外。
- **固定标尺**：`.ruler-wrap` 悬浮在视口之上，不随内容滚动；刻度按画布实际位置绘制。
- **浮层工具**：视图栏、裁剪操作条绝对定位，层级高于画布。

## 8. 样式分层

| 文件 | 内容 |
| --- | --- |
| base.css | CSS 变量（暗色暗房主题、`--accent #e8a44c`）、字体、按钮、图标尺寸 |
| layout.css | 顶栏（左侧工具组 / 右侧操作组、旋转下拉菜单）、工作区网格（右侧 320px，`body.panel-hidden` 时单列）、舞台与视口、标尺、面板骨架 |
| components.css | 信息条、裁剪层与操作条（`.crop-radii` 四角圆角、旋转后的 `.crop-handle` 随框旋转）、绘制参数条（`.tool-actions`、原生颜色 `.tool-color`、矩形面板 `.color-input`）、旋转参数条（`.rotate-actions`）、滑块、滤镜 chips、导出、辅助线、视图栏、新建弹窗、矩形圆角输入（`.corner-row/.corner-field`） |
| responsive.css | ≤900px 面板下移、≤520px 弹窗两列/顶栏收紧、`prefers-reduced-motion` |

新增视觉组件时优先放入 components.css；仅当涉及页面骨架时才改 layout.css。

## 9. 关键交互实现

### 9.1 启动默认文档（app.js / newdoc.js）

- 页面加载后由 `app.js` 的 `init()` 调用 `newdoc.create()`，直接生成默认 1280×800 白底文档（`未命名-1-1280×800`），不展示引导页。
- 创建流程复用新建弹窗的默认值：读取 `#newW/#newH` 与背景状态，写入 `source`、由 `layers.reset()` 建立背景层，再执行 `onLoaded()` 复位缩放与辅助线。
- `D.setLoaded(els, loaded)` 仅负责画布、信息条、视图栏与编辑工具的可用态切换，不再涉及空状态画板。

### 9.2 新建画布（newdoc.js）

- 打开弹窗时聚焦宽度输入；`Esc`、遮罩、关闭按钮、取消按钮均可关闭。
- 顶栏「新建」与「打开」合并为一个下拉入口：`pointerenter` 展开，点击也可展开（触屏），移出后 140ms 收起；点击菜单项、菜单外或按 `Esc` 收起。菜单仅含「新建画布」（调用 `open()`）与「打开图片」（复用 `#openBtn` 绑定）。
- 预设与输入框双向同步；尺寸夹紧到 1–8000。
- 创建时新建离屏画布，白色背景填充或保持透明，写入 `source` 与 `work`，清空调整与滤镜。
- 调用统一 `onLoaded()`（`app.js`）→ 复位缩放为 `fit`、清空辅助线 → 渲染。

### 9.3 导入（importer.js）

- 优先 `createImageBitmap(file, { imageOrientation: 'from-image' })`，失败回退 `Image`。
- 导入后重置调整、滤镜、缩放与辅助线（`onLoaded()`）；拖拽高亮由 `body.dragging` 给 `.stage` 描边。
- 拖拽使用 `dragenter/dragover/dragleave/drop` 计数控制高亮，避免子元素抖动。

### 9.4 裁剪（crop.js）

- 入口为顶栏左侧的 `.btn-icon#cropBtn`（普通按钮，无下拉），进入后加 `.active` 高亮；裁剪模式中按钮仍可点击退出。
- 进入裁剪模式后底部操作条 `#cropActions` 显示，单行排列：宽高 `#cropW/#cropH` 与角度 `#cropAngle`（`.crop-size`）、四个圆角输入 `#cropTL/#cropTR/#cropBL/#cropBR`（`.crop-radii`，单位为原图像素）以及 `#cancelCrop/#applyCrop`，不再显示图层/画布提示文案。`bindSize()` 在宽高 `change` 时换算并夹紧裁剪框（左上角不动）后回写实际值；`bindAngle()`/`bindRadii()` 在输入变化时调用 `paintBox()` 更新预览。退出裁剪时操作条整体隐藏，角度、圆角与宽高值保留供下次使用。
- `enter()` 显示遮罩与操作条，默认框由 `layerRect()` 取当前图层范围（背景层为整张画布，其他图层按偏移与画布尺寸换算并夹紧）；`exit()` 清理状态、移除 `body.cropping` 并把 `#cropBox` 的旋转随 `paintBox()` 复位。
- `paintBox()` 除位置尺寸外，还调用 `syncSizeInputs()` 回填宽高，并把四角圆角 × `state.scale` 写成 `border-radius: tl tr br bl`；`paintBox()` 给 `#cropBox` 设置 `translate + rotate`（`transform-origin: 50% 50%`）旋转裁剪框本身，`#canvas` 不再旋转。
- 指针事件挂在 `window` 上，拖动时按手柄方向夹紧边界。
- `apply()` 读取四角 `radius` 与 `angle`，按 `layers.isBaseActive()` 分流：背景层调用 `cropAll(sx, sy, sw, sh, radius, angle)`；其他图层调用 `cropLayer(...)`。`cropAll` 在角度为 0 时只把背景层重绘为 `sw×sh`（`drawImage` 框内区域 + `maskCorners`），其他图层的画布与 `offsetX/offsetY` 原样保留，超出新画布的内容由渲染画布边界自然裁掉；角度非 0 时必须让内容绕裁剪框中心旋转（`translate(sw/2, sh/2) → rotate(-angle) → translate(-Cx, -Cy)`，与裁剪框预览方向相反），此时所有图层按 `sw×sh` 重建以与预览一致。`cropLayer` 在有角度时把当前层输出为框大小并定位到 `(sx, sy)`，角度为 0 时保持原有交集裁剪逻辑。最后均用 `maskCorners()` 做四角圆角遮罩并提交历史。

### 9.5 标尺与辅助线（guides.js）

- 标尺用独立 canvas 绘制：主刻度间距保证 ≥64px，次刻度为主刻度 1/5；`.ruler-h/.ruler-v` 保留 1px 内侧边框（`border-bottom`/`border-right`），canvas 铺满内容区；`drawRuler()` 以 `canvas.clientHeight/clientWidth` 为绘制厚度并乘 DPR。
- 画布范围提示线不再画在 canvas 上，而是用覆盖层 `.ruler-range`（`#rangeH/#rangeV`，`position:absolute`、1px 宽/高、强调色半透明）压住内侧边框，`syncRange(startX, endX, startY, endY)` 在 `draw()` 中按画布矩形与标尺矩形换算并更新，保证无论缩放/滚动都贴齐画布边缘。
- `#guideLayer` 位于 `.stage` 层（绝对铺满、`pointer-events:none`），线条 `left/right` 或 `top/bottom` 满铺，所以显示为通栏；单条线仍可接收指针事件用于拖拽。
- 定位使用画布相对舞台的偏移：`offset = canvasRect.left/top - stageRect.left/top`，再叠加 `pos × scale`，使线条锚定在画布对应坐标。
- 视口滚动与窗口 resize 均调用 `syncGuides()`，保证线条跟随画布移动；缩放由渲染订阅触发同步。
- 拖动创建：仅标尺 `pointerdown` → 创建辅助线 → `window` 上跟踪 `pointermove` → 释放；画布外空白区域不再创建辅助线。
- 松开删除：拖动结束时把线条位置换算到舞台坐标，水平线进入顶部标尺、垂直线进入左侧标尺（≤22px）即删除；画布外其他位置允许保留。标尺隐藏时不按标尺删除。
- 双击删除；显示开关分别控制 `rulerWrap` 与 `guideLayer` 的 `hidden`。
- 标尺重绘由 `requestAnimationFrame` 合并，监听滚动、窗口缩放与渲染事件。

### 9.7 导出（exporter.js / project.js / controls.js）

- 入口：顶栏右侧唯一「导出」按钮或 `Ctrl + S`，打开 `#exportModal`（与新建弹窗同一套 `.modal` 样式）。
- 弹窗顶部 `#exportKind` 切换「图片（合并图层）/ 工程（保留图层）」：图片模式显示 `#exportImageBlock`（格式与画质），工程模式隐藏格式/画质、后缀固定 `.doimg`。`openExport()` 每次打开重置为图片模式。
- 图片模式：`#exportFormats` 选择 PNG / JPG / WEBP（默认 PNG）；`syncFormat()` 同步画质区显隐、扩展名 `#exportExt` 与文件名预览 `#exportFileName`。确认后新建与 `work` 等大的离屏画布，调用 `D.renderDocument()`（JPG 先铺白底）：先合成全部可见图层，再对整体应用调整/滤镜，与预览完全一致；`toBlob` 输出，JPG / WEBP 写入画质参数。若浏览器返回的实际 MIME 与所选格式不符（例如 WEBP 编码回退为 PNG），按 `blob.type` 修正导出扩展名；文件名 `${name}.${png|jpg|webp}`。
- 工程模式：`project.serialize()` 收集文档名、尺寸、当前 `adjustments/preset`、每层的全部元数据（名称、类型、显隐、不透明度、位置、旋转、缩放、文字、矩形参数）及 `canvas.toDataURL('image/png')`，另存 `activeLayerIndex` 与 `activeLayerId`，JSON 序列化为 Blob，`D.downloadBlob` 下载 `${name}.doimg`。导入时先严格校验每层的 `png` 必须是 `data:image/` 字符串、首层尺寸与 `width/height` 一致，任一失败即抛错且当前文档不受影响；图层按新会话 ID 创建，选中层按 `activeLayerIndex` 恢复。
- 文件名输入框 `#exportName` 打开时填入 `state.name` 并全选；输入时实时刷新预览，`Enter` 直接导出。
- `cleanName()` 去掉用户输入的图片/工程扩展名、替换 `\ / : * ? " < > |` 为 `_` 并清理末尾点/空格；留空时回退到文档名。
- 确认导出时把最终名称写回 `state.name`，下次打开弹窗沿用。
- 弹窗支持遮罩、关闭按钮、取消与 `Esc` 关闭。

### 9.8 工程导入（project.js）

- 入口：「新建」菜单「打开工程」`#openProjectBtn` → 隐藏的 `#projectFileInput`（`accept=".doimg,application/json"`）。
- `importProject(file)`：`file.text()` 解析 JSON，校验 `format === 'doimg'` 与图层数组非空；逐层用 `Image` 解码 `png` dataURL 回 canvas，再调用 `layers.loadStack(parts, name, meta)` 一次性恢复图层栈（首层为背景）与调整参数、滤镜、当前选中层。
- 恢复后重置视图（适配、清空平移与辅助线）、重建历史起点、刷新调整面板并渲染；解析或解码失败抛出错误，由 `app.js` 用 `alert` 提示且不改变当前文档。
- 导出与导入共用同一份元数据字段，保证往返一致（已验证透明度、位置、旋转、调整值均保留）。

### 9.9 旋转参数条（transform.js）

- 顶栏「旋转」为普通按钮 `#rotateBtn`，点击后在画布底部展开 `#rotateActions`（与 `#toolActions` 同位置、同单行样式）：**只有按钮** `#rotateLeft`（左转 90°）、`#rotateRight`（右转 90°）、`#flipH`（水平翻转）、`#flipV`（垂直翻转）与 `#rotateClose`（「关闭」，参数条唯一收起入口），不再有角度滑杆。
- 旋转/翻转只作用于当前图层：`transform.js` 用 `layers.isBaseActive()` 分流——选中背景层时走文档级 `rotateAll/flipAll`（重建全部图层、画布扩为旋转后的包围盒），选中其他图层时走图层级 `rotateLayer/flipLayer`，不改变画布尺寸与其他图层；任意角度只通过控制框旋转手柄（9.14）实现。
- 左转/右转：背景层调用 `layers.rotateAll(±1)`（90° 直接交换宽高）；其他图层调用 `layers.rotateLayer(±1)`，只把该图层 `rotation` 增减 90°（`normalizeAngle()` 归一到 -180～180，绕图层自身中心、位置不变）。水平/垂直：背景层 `flipAll('h'/'v')`，其他图层 `flipLayer(axis)`（翻转自身像素，文字层转为普通图层）。两者都保持参数条展开，便于连续操作。
- `#rotateClose` 只调用 `close()` 收起参数条，不撤销已应用的旋转/翻转（原有「取消」「应用」语义相同，已合并为一个「关闭」）；各变换函数不再调用 `crop.exit()`（此前它会在非裁剪态间接触发 `close()`，导致点击旋转后参数条立即收起）。
- `setOpen()` 同步 `#rotateActions.hidden`、`.active` 与 `aria-expanded`，打开时先 `crop.exit()` 并回调 `onOpen`（通知绘制工具 `stop()`）；绘制工具 `setTool()` 激活时会收起旋转条；裁剪进入与新建/导入时由 `app.js` 调用 `transform.close()`。
- 按钮带 `.edit-tool`，随 `D.setLoaded` 在未载入图片时置灰。

### 9.10 控制面板显隐（controls.js）

- `body` 初始带 `.panel-hidden`，`.workspace` 收为单列且 `.panel` 隐藏，画布占满宽度。
- 视图栏最右侧 `#panelToggle` 切换该 class，并同步 `.is-on`、`aria-pressed` 与提示文案。
- 切换后派发一次 `window.resize`，复用 app.js 的 resize 流程重新渲染、刷新标尺与裁剪框。
- 面板头部为「图层 / 画布」标签页，默认「图层」；`bindPanelTabs()` 同步 `.active`、`aria-selected` 与两个 `[role=tabpanel]` 的 `hidden`。图层页放图层列表/操作/不透明度，画布页放调整与滤镜。整体重置入口移至顶栏图标，面板头部只保留标签页。

### 9.11 画布平移交互（zoom.js）

- 与滚轮缩放共用 `zoom.js` 与 `stageViewport`，通过 `spaceHeld` 与 `panStart` 两个局部状态管理。
- `canPan()` 统一判断：有文档、非裁剪模式、无打开中的 `.modal`。
- 平移通过 `state.panX/panY` + `.canvas-wrap` 的 `transform` 实现，`applyPan()` 后调用 `onViewChange` 刷新辅助线与标尺；缩放锚点修正也改为调整 `panX/panY`。
- 拖拽监听挂在 `window` 上，结束后立即移除；`blur` 时复位空格状态，避免切换窗口后卡在抓手模式。

### 9.15 图层（layers.js）

- 数据模型：`state.layers` 从底到顶排列，`state.activeLayerId` 指向当前层；`state.work` 始终指向背景层画布，代表文档尺寸，与当前选中图层无关。图层统一由 `js/layer-model.js` 的 `Layer` 基类派生：`BaseLayer`（背景、`type: 'base'`）、`RasterLayer`（普通栅格）、`ImageLayer`（图片）、`TextLayer`（文字）、`ShapeLayer`（矩形）。基类持有所有图层共享字段（id/name/canvas/visible/opacity/isBase/type/offsetX/offsetY/rotation/scaleX/scaleY/shape），子类按用途扩展文字样式或矩形几何；`type` 只是持久化/兼容用的类型标识。`D.createLayer()` 是唯一创建入口；历史快照只拷贝自有数据字段，撤销时由 `D.rehydrateLayer()` 恢复原型。图层被像素操作破坏语义后即 `rasterizeLayer()` 转回 `RasterLayer`（如文字绘制后、矩形裁剪后）。ID 由模块内计数器单调递增，`reset()` 与工程导入都不回退，避免撤销/导入后重复 ID；工程导入按 `activeLayerIndex` 恢复选中层。
- 选择工具：`select.js` 提供 `hitTest(clientX, clientY)`，把屏幕坐标换算为文档坐标后对可见非背景图层从上到下做反向变换（偏移/旋转/缩放）并读取该像素 Alpha（按 canvas 对象缓存 ImageData），命中即 `layers.select(id)`；空白区域回退到背景层。顶栏 `#selectBtn` 或 `V` 切换，激活时停止画笔/矢量工具并关闭旋转参数条；`move.js` 在 `down()` 中先调用命中测试，因此点击选中后可直接拖动该层，点控制框手柄则跳过命中以免影响缩放/旋转。关键约束：`.layer-box` 默认 `pointer-events: auto` 且覆盖整个当前图层（背景层即整张画布），必须在 `body.selecting` 时设为 `none`（手柄仍保留 `auto`），否则点击永远落在控制框上、只能选到背景层。非背景层不可见的透明像素会“穿透”选中下方图层。
- 背景层：`reset()` 生成 `isBase: true` 的最底层；该层不可删除、不可上移/下移，其他图层也不能移动到它下方。背景层画布即文档尺寸，只有背景层与空白/普通图层的画布与文档同尺寸，内容型图层按自身内容尺寸存储。
- 文档尺寸恒定：由 `state.work`（背景层画布）决定；切换选中图层、增删内容层都不会改变缩放、标尺与裁剪范围。文档级裁剪/旋转/翻转/调整画布会把各图层（含偏移）先烘焙为文档尺寸再统一变换。
- 面板：标题行「图层」紧接数量 `#layerCount`，唯一的加号新建按钮包在 `.layer-add-wrap` 中并通过 `.layer-head .layer-add-wrap { margin-left: auto }` 推到标题行最右侧（右对齐），下拉菜单 `.layer-menu` 用 `right: 0` 与加号右对齐；`.layer-list` 反向渲染（顶层在上），行内包含眼睛按钮、缩略图、名称、类型标签与行末 `.layer-row-actions`（复制/上移/下移/删除 `.row-icon`，带 `data-action`，悬停或选中行时淡入显示，背景行按规则禁用）；行内点击通过 `#layerList` 事件委托分发：`dup/up/down/del` 作用于该行图层且不改变当前选中层，其余点击为选中。`syncPanel()` 重建列表并刷新不透明度滑杆，末尾调用 `syncControls()`、`syncPositionPanel()`、`syncTextPanel()`、`syncShapePanel()` 与 `notifyChange()`；检测到当前图层 ID 变化时置 `forcePanelSync` 标志，各 `sync*Panel` 据此跳过“正在编辑不覆盖”的焦点判断并强制回填新图层数值（画布 `pointerdown` 会 `preventDefault`，旧输入框会保持聚焦，否则新图层的属性会显示成旧值），同步完成后复位。列表下方用 `.layer-divider`（1px `var(--line)`）分割，线以下依次是 `#layerOpacity`、`#posGroup`（非背景图层的位置 X/Y）与当前图层的专属设置（`#textGroup`/`#shapeGroup`）；画笔等工具的笔触/颜色改由顶栏按钮悬停下拉设置，面板不再有「画笔设置」分组。标题行的 `.layer-add-wrap` 显式 `opacity: 1`，避免继承 `.group-title > span` 的透明度而形成层叠上下文、导致下拉菜单被下方图层列表盖住。
- 位置：`syncPositionPanel()` 在选中非背景图层时显示 `#posGroup` 并回填 `layer.offsetX/offsetY`（正在编辑的输入框不覆盖），背景层隐藏；`bindPositionPanel()` 在 X/Y 的 `change` 时取整写回偏移、重绘并 `onCommit()`；`move.js` 每次 `pointermove` 调用轻量的 `syncPosition()` 实时刷新数值（只写两个输入框，不重建列表），拖动结束再 `syncPanel()`。
- 旋转角度：作为图层内部几何参数保存在 `layer.rotation`（度，-180～180，背景层恒为 0），**不再在右侧面板提供输入**；只在控制框上方圆形手柄上拖动（见 9.14），`transform.js` 的左转/右转与任意角度也只改这个值。`D.drawLayers()` 绕图层中心旋转绘制，预览与导出共用；控制框 `#layerBox` 同步 `rotate(角度)` 以贴合内容；画笔 `toImage()` 按 `-角度` 反向旋转指针坐标，保证在旋转图层上落笔位置正确；裁剪前 `bakeTransform()` 把缩放与角度烘焙为轴对齐画布（画布扩为包围盒、中心与偏移不变），文档级变换的 `replaceAll/resizeAll` 同样先烘焙并重置为 1/0。
- 缩放与拉伸：`scaleX/scaleY` 保存在图层上（默认 1），只有图片与空白（含矩形）图层可调；拖控制框四角等比缩放、四边单轴拉伸，`move.js` 的 `startResize/onResize` 把指针位移投影到图层本地轴，固定对侧边/角并反算新中心与偏移，最小 8 原图像素、倍率限制 0.02～40；文字层与背景层不显示手柄；历史比较已纳入两个倍率。
- 「新建」为下拉菜单 `.layer-add-wrap`：**鼠标经过加号（`pointerenter`）即展开**，`pointerleave` 后延迟 140ms 收起（便于跨过按钮与菜单间 6px 间隙），点击加号同样展开（兼容触摸与键盘）；空白图层（`addLayer`）、图片图层（触发 `#layerImageInput`）、文字图层（`addTextLayer`）；点击菜单外关闭。
- 图片图层：`addImageLayer(file)` 校验 MIME，按图片原始尺寸新建画布（不缩放），默认偏移为 `(文档宽高 - 图片尺寸) / 2` 居中；图层名取文件主名；`ObjectURL` 在 `onload/onerror` 中释放。
- 文字图层：文字属性（`text/fontSize/color`）独立保存，`renderText(layer)` 用 `measureText` 计算文字块尺寸并新建贴合内容的画布：字体 `500 <size>px`、按 `\n` 分行、居中、行高 1.3，四周留 `0.3 × 字号` 内边距；`updateText()` 合并属性后重绘，并按原中心重新计算偏移，避免改字号时位置跳动。创建时自动展开面板、切到图层页并聚焦全选 `#textContent`。
- 矩形图层：`addRectLayer(x, y, w, h, color)` 创建普通图层并记录 `shape = { radius: {tl:0,tr:0,br:0,bl:0}, color }`，`paintShape()` 按宽高与四角圆角（`shapePath` 用 `arcTo` 逐角绘制）填色生成 `w×h` 画布，偏移即矩形在文档中的左上角，插入到当前层上方并自动展开面板。选中带 `shape` 的图层时 `#shapeGroup` 显示：四角圆角输入（左上/右上/左下/右下）、宽、高与颜色（原生 `#shapeColor`）；`cornerRadii()` 兼容旧数字值并按 `min(宽, 高)/2` 分别限幅四角，`syncShapePanel()` 同步 `max`、当前值与颜色（正在编辑的输入框不覆盖）。`bindShapePanel()` 每次 `change` 读取四个输入整体写入 `patch.radius`（颜色单独写 `patch.color`），`updateShape()` 合并后重建画布并保持左上角不动，`shape` 以新对象赋值避免影响历史快照；矩形工具不再显示底部参数条，颜色统一在右侧面板调整。绘制、裁剪、旋转、翻转、调整画布后 `shape` 置空（几何已改变），图层回到普通像素层。
- 裁剪、旋转、翻转通过 `cropAll` / `rotateAll` / `flipAll` 对每个图层做同样变换，避免图层错位；`replaceAll` / `resizeAll` 会把文字层降级为 `raster`，因为像素已栅格化，属性不再可用。
- `resizeAll(w, h, fill)`：全部图层按文档中心的位移量整体平移后重建为文档尺寸；`fill` 为 `white`/`transparent` 时重设背景层，为 `keep` 时保留原内容。
- 调整与滤镜不写入像素，渲染与导出时用滤镜串作用于合成结果；顶栏「重置」调用 `layers.reset()` 回到单背景层，并作为一次历史提交。

### 9.12 撤销 / 重做（history.js）

- 快照内容：图层元数据（含画布引用）、当前图层 id、调整值与滤镜预设；图层画布在每次操作时整体替换、从不原地修改，因此快照无需克隆像素。画笔、橡皮擦、填充与图层移动遵循同一约定：先 `D.cloneCanvas` 得到新画布再绘制/位移，松手时提交；文字编辑与移动由 `renderText()` 生成新画布。
- `commit()` 在每次编辑完成后调用（图层增删排序、可见性、不透明度松手、裁剪应用、旋转/翻转、滤镜与调整松手、文字编辑、画笔/橡皮擦/填充、图层移动、重置）；与当前快照相同则跳过，超过 40 条时丢弃最旧记录。
- `undo()` / `redo()` 移动游标并 `apply()`：用 `D.rehydrateLayer()` 从数据快照恢复图层原型与 `state.layers`，再恢复 `activeLayerId`、`state.work`、调整与滤镜，调用 `layers.syncPanel()`、`tune.sync()` 与 `renderer.render()` 刷新界面；若处于裁剪模式会先退出。
- `reset()` 在新建或导入后重建历史起点；`syncButtons()` 根据游标位置置灰顶栏「上一步 / 下一步」。
- 快捷键在 `shortcuts.js` 中处理：`Ctrl + Z` 撤销，`Ctrl + Shift + Z` 或 `Ctrl + Y` 重做；输入框聚焦或裁剪模式下不触发。

### 9.13 绘制（paint.js）

- 顶栏第三组（与裁剪、旋转同组）含画笔 `#brushBtn`、橡皮擦 `#eraserBtn`、填充 `#fillBtn` 三个图标按钮，同一时间最多激活一个工具。矩形 `#rectBtn` 位于第二组之后的「新增」分组中，也参与同一套工具互斥与禁用逻辑。激活时按钮加 `.active`、`body` 加 `.painting`，画布光标变为十字。
- 点击工具立即生效：`setTool(id)` 在 `tool !== id` 时启用该工具（`tool = id`，填充额外调用一次 `fill()`），再次点击同一按钮则置为 `none` 退出；`syncTools()` 统一刷新按钮 `.active`、`body.painting` 与参数条。
- 工具与旋转参数条互斥：启用工具时 `setTool()` 调用注入的 `onToolOpen()`（`app.js` 中为 `transform.close()`），由 `transform.setOpen(false)` 收起参数条并触发 `onToggle` → `syncLayerLock()` 解锁 `.panel` 与 `state.layerLocked`；不要在 `paint.js` 里直接写 `rotateActions.hidden`。
- 参数条 `#toolActions` 在工具激活且非裁剪模式时显示，单行排列（`flex-wrap: nowrap`，与 `#cropActions` 同一位置）；`syncActions()` 按当前 `tool` 显示画笔/橡皮擦的 `#toolSizeGroup`（`#paintSize`，1–120px）与 `#toolColorGroup`：填充只显示颜色，画笔显示笔触与颜色，橡皮擦只显示笔触，矩形不显示参数条（颜色在右侧 `#shapeGroup`）；条尾「取消」`#toolCancel` 直接 `setTool('none')` 退出工具。参数调整即时生效，无需确认。
- 颜色使用浏览器原生颜色选择器：`#toolColorGroup` 内是可见的 `<input type="color" id="paintColor">`（`.tool-color` 样式，点击弹出系统取色器），`input/change` 时 `setColor(value)` 更新内部共用色；画笔、矩形、填充共用这一个颜色，文字/矩形图层的默认色也读 `els.paintColor.value`。
- 落笔流程：按 `canvasWrap` 位置与 `state.scale` 把指针换算为原图坐标 → `D.cloneCanvas(layer.canvas)` 得到新画布并替换当前层 → 在新画布上绘制圆点/连线 → `renderer.render()`；`pointermove` 挂在 `window` 上，松手或取消时移除监听、复位 `globalCompositeOperation`、`layers.syncPanel()` 并 `onCommit()`。
- 画笔用 `source-over`；橡皮擦用 `destination-out`，擦除结果为透明而非白色。
- 矩形：`stroke.mode = 'rect'` 时按下不改动任何图层，只记录起点；拖动时把指针位移换算为 CSS 像素，更新 `.canvas-wrap` 内的 `#shapePreview`（半透明填充 + 实色边框）；松手后用 `state.scale` 把预览矩形换算为文档坐标，调用 `layers.addRectLayer(x, y, w, h, color)` 生成独立矩形图层并提交一步历史。只点击未拖出面积时不生成图层。矩形工具在绘制后保持激活，可连续添加多个矩形；随后可在面板调整圆角与宽高，调整宽高时画布尺寸与左上角位置同步更新。
- 填充：`#fillBtn` 启用时把 `tool` 置为 `fill` 并立即按当前颜色填充一次（`fill()` 克隆当前层画布 → `fillRect` 整层填当前颜色 → 替换画布并 `syncPanel()`、渲染、提交，一次启用即为一步历史）；之后在画布上点击可继续填充，需改色时保持参数条即可。
- 图层类型覆盖：普通、图片、文字、矩形图层均可绘制；文字层在落笔/填充前调用 `rasterize()` 把 `type` 改为 `raster` 并 `syncPanel()`，文字设置区随之隐藏，像素内容保留。
- 守卫：`syncTools()` 在裁剪模式或无文档时禁用四个工具并退出当前工具；裁剪进入/退出通过 `createCrop` 的 `onModeChange` 回调触发 `paint.syncTools()`；空格平移（`body.pan-ready/panning`）时忽略按下事件；图层切换通过 `layers.onChange(syncTools)` 同步按钮状态。

### 9.14 图层控制框、移动与缩放（move.js）

- 控制框：`#layerBox` 位于 `.canvas-wrap` 内，绝对定位，位置/尺寸 = `(图层偏移, 图层画布尺寸 × scaleX/scaleY) × state.scale`，并按 `layer.rotation` 绕中心 `rotate` 与内容贴合。因文字图层画布已贴合文字，控制框自然紧贴文字；图片/矩形同理紧贴内容。因此框图可以显示在画布之外；背景层仍显示但边框更淡，且不可拖动。
- 显示时机：`updateBox()` 订阅 `renderer.subscribe`，并在 `layers.onChange`/`sync()` 时刷新；隐藏于裁剪模式、无文档时；绘制工具激活时**保持显示**，但 `body.painting .layer-box` 置 `pointer-events:none` 使画布上正常落笔，`.lb-handle`/`.lb-rotate` 单独恢复 `pointer-events:auto` 仍可拖拽。`#layerBox` 设 `pointer-events:auto`，框内空白处可拖动移动；8 个 `.lb-handle`（统一 10×10 方块，四边手柄仅光标方向不同）用于缩放/拉伸，控制框上方居中的圆形手柄 `.lb-rotate`（带 17px 连接线）用于旋转；背景层与文字层通过 `.is-base`/`.no-scale` 隐藏缩放手柄，`.is-base` 同时隐藏旋转手柄（文字层仍可旋转）。
- 触发条件：`canMove()` 要求当前层不是背景层、存在 `state.work`、不在裁剪模式、且 `body` 不含 `.painting`；缩放/旋转手柄改用 `canHandle()`（同样要求非背景层、有文档、非裁剪/锁定，但**不排除绘制态**），因此绘制工具激活时仍可拖手柄缩放/旋转。`sync()` 维护 `body.layer-move`，CSS 据此把画布光标设为 `move`。
- 拖动：按下记录起点与 `offsetX/offsetY` 原值，位移超过 3px 才生效；移动时只更新 `Math.round(原偏移 + 位移 / scale)` 并重渲染，不改动画布像素，因此移出画布的内容仍保留，可从框内拖回。
- 缩放/拉伸：四角拖动时取两轴比例的平均值等比缩放，四边只改单轴；`onResize()` 将屏幕位移除以视图比例后投影到旋转后的图层轴，按固定对侧边/角反算新中心，写回 `scaleX/scaleY` 与 `offsetX/offsetY`（`Math.round`），实时重绘并刷新面板 X/Y；松手 `syncPanel()` + `onCommit()`。
- 旋转：`startRotate()` 以控制框（已随角度旋转）的屏幕中心为圆心，记录按下时的指针极角与 `layer.rotation` 基准；`onRotate()` 用 `atan2` 求极角差并补正 ±180° 跨越，按住 Shift 吸附 15°，结果归一到 -180～180 写回 `layer.rotation` 并实时重绘（控制框同步旋转，形成实时预览）；松手 `syncPanel()` + `onCommit()`，位移不足 1° 不记历史。
- 松手时 `layers.syncPanel()` 刷新缩略图并 `onCommit()` 提交一步历史；`history` 的快照比较已纳入 `offsetX/offsetY`、`rotation` 与 `scaleX/scaleY`。空格平移（`pan-ready/panning`）优先级更高，按下时直接忽略。

## 10. 已知限制

- 「重置」只能回到 `source` 的单一背景图层，新增图层会被丢弃；该操作可撤销。
- 历史快照上限 40 条，超出后最旧记录不可再撤销。
- 无选区、套索与图层混合模式、蒙版；矩形支持实心填充与四角独立圆角，暂不支持描边，绘制/裁剪/旋转/翻转后矩形参数失效、不可再调整几何。
- 图层可拖到画布之外，但超出画布的部分在预览与导出中不可见（仍保留在图层内，可移回）；图片大于文档时同样只能看到画布内的部分；文档级裁剪/旋转/翻转会先把偏移烘焙进画布，画布外的内容随之丢弃。
- 文字图层只能在面板修改内容/字号/颜色或拖动位置，不支持描边、阴影；裁剪、旋转、翻转、画笔或填充后文字转为普通图层，无法再编辑文字属性。
- 标尺刻度精度受展示缩放限制，极大缩放时标签为近似整数值。
- 新建弹窗未实现焦点陷阱（焦点循环），仅保证可键盘操作与 `Esc` 关闭。
- 超大图片在极低缩放下仍以完整分辨率保存在内存中。

## 11. 扩展指引

新增功能时按以下顺序处理：

1. 在 `requirements.md` 增加/修改需求条目与验收场景。
2. 判断归属模块：像素处理放新模块（如 `draw.js`），视图类放 `zoom.js`/`guides.js`，面板交互放 `tune.js`/`controls.js`。
3. 在 `dom.js` 补充元素引用，在 `index.html` 添加结构，在对应 CSS 文件添加样式。
4. 在 `app.js` 装配新模块；如需渲染后同步，使用 `renderer.subscribe`。
5. 在 `design.md` 更新模块表、状态字段、坐标说明与目录结构。
6. 两份文档的“变更记录”都要登记。

## 12. 变更记录

| 日期 | 版本 | 变更内容 |
| --- | --- | --- |
| 2026-12-23 | v3.3 | 参数条收紧：移除 `index.html` 的 `#penCancel` 及 `dom.js`/`vector.js` 引用，`paint.js` 的 `#toolCancel` 改走 `cancelBrush()` 成为唯一取消入口；新增 `#brushModeGroup` 包住 `#brushTypes` 与 `#penControls`（`paint.syncActions` 控制其 `hidden`），CSS 加竖线分隔、缩减 gap/内边距/线宽滑块至 108px、提示缩为「Enter 结束」并带 title 完整说明，`.tool-actions` 改为 `max-width: calc(100% - 8px)`，确保窄宽度下类型条与参数成组不割裂。宽屏 1400px 实测单行 643px、高 28px；静态资源版本升至 `v=3.3`，12 项交互断言全过、零 JS 异常。 |
| 2026-12-23 | v3.2 | 钢笔从 `shapemenu` 的 `SHAPES` 与两份 `#shapeTypes*` 移除，归入 `paint` 画笔参数条：`#brushTypes`（画笔/钢笔）+ `#penControls`（`#penFill/#penStroke/#penWidth/#penFilled/#penStroked/#penCancel`）；`paint.js` 注入 `getVector()`，用 `penActive()` 统一控制 `#brushBtn` 高亮、`body.painting`、`#toolActions` 显隐，并负责 `#brushBtn` 点击与类型切换；`vector.js` 在 `tool==='pen'` 时隐藏 `#vectorActions`，通过 `paramInputs()/syncParamInputs()` 让钢笔与形状共用填充/描边/线宽/勾选参数并双向同步；`app.js` 中 vector 的 `onToolChange` 追加 `paintRef.syncTools()`；CSS `.tool-actions` 改为允许换行并扩展 `.vec-check/.vec-tip` 到 `.pen-controls`。同步 FR-10.21/10.27、验收 38，静态资源版本升至 `v=3.2`，26 项 Edge 无头交互回归通过、零 JS 异常。 |
| 2026-12-23 | v3.1 | `js/ai-api.js` 新增 `nextLayerId()`：为 `text` / `addImage` / `setPixels` 创建的图层分配唯一 id，修复多文字层偏移互相覆盖；静态资源版本升至 `v=3.1` |
| 2026-12-23 | v3.0 | `js/engine.js` 的 `clipToSelection` 重写：`inside = 本次绘制 ∩ 选区遮罩`、`outside = before − 选区遮罩`，写回时先 `source-over` 画 outside 再用 `lighter` 叠加 inside（两份都已按遮罩预乘，相加即线性插值；原 `source-over` 合并得到 `m+(1-m)²`，羽化带内 alpha 不足 1，会留下一圈半透明暗环）；原先清空后只画 outside，选区内的新绘制被丢弃。`js/ai-api.js` 新增 `setPixels({ width, height, data })`，`data` 支持 RGBA 字节数组或 base64，直接 `putImageData` 成图层。静态资源版本升至 `v=3.0`，选区回归（选区内生效 / 选区外不变 / 羽化带 alpha=255 / 无选区正常）与全流程出图验证通过。 |
| 2026-12-23 | v2.8 | 引入 `js/engine.js` 统一绘图引擎：`selectionMask/layerSelectionMask/clipToSelection/enforceSelection` 让所有绘制工具通过 `commit()` 自动受选区约束（绘制前 canvas 由历史快照提供，恢复选区外像素而不侵入各工具）；`composeLayer` 缓存蒙版合成；`flattenLayerOrder` 处理图层组可见性与不透明度；`stampBrush/strokePoints/smoothPoints/symmetryVariants` 提供纹理笔刷与对称；`D.drawLayers` 支持混合模式、蒙版与组，预览与导出复用。新增 `selection.js`、`extratools.js`、`pro-features.js`、`ai-api.js`；图层模型与 `.doimg` v2 增加 blend/mask/maskPng/groupId/isGroup/locked/vector；`history.js` 增加 `jump/info/describe/subscribe`；`vector.js` 提交时保存可编辑路径。静态资源版本升至 `v=2.8`，全功能无头回归通过。 |
| 2026-12-23 | v2.7 | `js/app.js` 双击逻辑从「仅文字层」扩展为全图层：拆分 `textLayerByBounds()` 包围盒兜底与 `layerAtDouble()`（先 `selectRef.hitTest()` 像素命中，顶层为背景或笔画间隙时才走文字包围盒，否则返回命中层/背景层）；双击命中后 `selectRef.setTool(true)` 自动切回选择工具、`layers.select(hit.id)` 切换选中，仅 `type === 'text'` 时展开面板并聚焦 `#textContent`。仍沿用 `#canvasWrap` 400ms 双 `pointerdown` 判定以绕过 `#layerBox` 覆盖与 `preventDefault` 抑制兼容事件；静态资源版本号升至 `v=2.7`。真实命中路径回归通过。 |
| 2026-12-23 | v2.6 | `js/move.js` 的 `down()` 去掉 `select.isActive()` 限制：非绘制工具、非裁剪/锁定时，画布按下（`fromBox=false`）统一调用 `select.hitTest()` 命中并 `layers.select()` 选中指针下图层，随后拖动新激活层；命中背景层时 `canMove()` 为 false，不会误移其他层。控制框内 `fromBox=true` 保持拖动当前层，手柄缩放/旋转逻辑不变。静态资源版本同步 `v=2.6`。真实命中路径回归通过。 |
| 2026-12-23 | v2.5 | 在 `js/app.js` 的 `init()` 中为 `#canvasWrap` 增加双击文字直达编辑：400ms 内同点两次 `pointerdown` 判定双击（绕过 `#layerBox` 兄弟节点不冒泡 `dblclick` 及 `move.down` 的 `preventDefault` 抑制兼容事件），排除 `[data-handle]`、绘制工具、裁剪与锁定态；`textLayerAt()` 先做像素 Alpha 命中，落在笔画间隙且顶层为背景时按文字层包围盒（含旋转/缩放反算）兜底；命中后 `layers.select()`、展开图层面板、聚焦全选 `#textContent`。静态资源版本号同步至 `v=2.5` 避免预览缓存。真实命中路径无头回归通过。 |
| 2026-11-25 | v2.4 | 新增选择工具（`js/select.js`、顶栏 `#selectBtn`、`V` 快捷键）：按图层从上到下做像素级 Alpha 命中，点击选中任意图层、空白处选中背景，与画笔/矢量工具互斥，选中后可直接拖动；补出 `layers.select()` 导出。54 项无头浏览器回归全部通过。 |
| 2026-11-25 | v2.3 | 图层数据模型重构为 `js/layer-model.js` 中的 `Layer` 基类与 `Base/Raster/Image/Text/Shape` 子类，`D.createLayer()` 统一创建、`D.rehydrateLayer()` 恢复历史快照原型；图层 ID 改为全局单调递增，工程导入按 `activeLayerIndex` 恢复选中层。修复：滤镜改为先合成再整体应用（预览/导出共用 `D.renderDocument()`，旧浏览器像素后备）；钢笔拖手柄状态与连线颜色；油漆桶 Alpha 匹配/锁定透明度/越界栅格化；适配窗口居中、缩小下限、按钮空格与 R/G/Ctrl+S 快捷键边界；新建/导入后停止画笔；工程损坏校验与 WebP 扩展名回退；裁剪旋转方向与宽高夹紧；缩放上限钳位。全部 52 项无头浏览器回归通过。 |
| 2026-11-24 | v2.2 | 顶栏填充按钮合并：`index.html` 删除 `#bucketBtn`，仅留 `#fillBtn`（图标 `#i-fill`）；参数条 `#toolActions` 增 `#fillTypes`（`.shape-type` + `data-fill-type=layer/bucket`），新图标 `#i-fill-layer` 表示整层。`dom.js` 以 `fillTypes` 替换 `bucketBtn`。`paint.js` 新增 `fillType` 状态，`syncActions` 中填充类型条/容差按 `tool==='fill'` 与 `fillType` 控制显隐，`syncTools` 同步类型高亮并移除 `bucketBtn` 引用，`down()` 按 `fillType` 分派 `fill()`/`bucketFill()`，类型点击绑定只改状态并 `syncTools()`（不 toggle 工具）。关键坑：`shapemenu.js` 用 `.shape-type` 全局选择/委托，会误伤新增的填充类型按钮——选择器限定 `#shapeTypesPaint/.shape-type, #shapeTypesVector .shape-type`、委托限定 `.shape-type[data-shape]`。经 HTTP 同源无头验证：单填充按钮、类型切换高亮/容差、油漆桶填色、整层径向渐变、切画笔取消高亮，形状回归全部通过 |
| 2026-11-24 | v2.1 | 修正形状类型条显示时机：`shapemenu.syncTypeButtons()` 依据 `activeShape()` 控制 `#shapeTypesPaint`/`#shapeTypesVector` 的 `hidden`——仅当对应模块的形状工具激活时显示该组（rect→paint 组，椭圆/多边形/直线/钢笔→vector 组），非形状工具时两组都隐藏；`dom.js` 新增两个类型条的 DOM 引用；同步 FR-10.27 与验收 38。回归验证形状绘制与油漆桶渐变未受影响 |
| 2026-11-24 | v2.0 | 形状交互重构为「顶栏单按钮 + 参数条类型选择」：`index.html` 删除 `#shapeMenu` 下拉与 caret，顶栏只留 `#shapeMainBtn`（点击 toggle 当前形状）；`#toolActions` 与 `#vectorActions` 各加一份 `.shape-type` 类型按钮组（data-shape=rect/ellipse/polygon/line/pen），由 `shapemenu.js` 用 document 事件委托统一处理点击、`syncTypeButtons()` 同步两份 active/disabled、`activeShape()` 决定主按钮高亮与图标；paint 的 `syncActions` 让 rect 模式也显示参数条（便于切换类型且显示颜色），vector 的 `syncTools` 去掉对已移除 penBtn 等的引用；`dom.js` 移除 rectBtn/shapeMenu/penBtn 等失效引用；油漆桶复用 `#fillModes` 增加纯色/线性/径向填充类型，`bucketFill` 引入 `fillColorAt(x,y)` 按像素坐标在 color/color2 间插值（径向按到中心距离、线性按 x+y 归一化），终点色控件随渐变显示。经 HTTP 同源无头验证：五种形状切换/图标/双份高亮、画笔取消高亮、绘制生成图层、油漆桶径向中心黑边缘白均通过；更新 README/requirements（FR-10.26~10.29、验收 38/39）/design |
| 2026-11-24 | v1.99 | 新增 `js/shapemenu.js`：把矩形/椭圆/多边形/直线/钢笔收进顶栏「矩形」主按钮下拉，`SHAPES` 映射各形状的所属模块（paint/vector）、图标与标题；主按钮图标随选中形状切换，展开/收起支持悬停/点击/菜单外/Esc；`syncMain()` 以 `activeShape()`（实际激活的形状工具）为准设置高亮，切到非形状工具自动取消；`selectShape()`/`onMainClick()` 改用幂等激活（先判 `currentTool()` 再 `setTool`），消除 setTool 的 toggle 抵消；`refresh()` 由 paint/vector 的 `onToolChange` 回调驱动；移除 `paint.js`/`vector.js` 中这 5 个按钮的重复 click 绑定，由下拉统一入口；`index.html`/`dom.js`/`app.js`/`layout.css` 同步新增元素与样式；更新目录、加载顺序、模块表、需求对应条目 |
| 2026-11-24 | v1.98 | 新增 `js/vector.js`（钢笔贝塞尔 + 椭圆/多边形/直线）：覆盖层 canvas 实时绘制锚点/手柄/预览，路径与形状栅格化到覆盖整文档的新 raster 图层，经 `layers.addDrawnLayer` 插入，零新图层类型；`paint.js` 重写为径向渐变笔尖（硬边/柔边/喷枪 + 硬度 + 压感 + 插值盖章），填充扩展线性/径向渐变，新增扫描线 flood fill 油漆桶（容差 + lockAlpha → source-atop/像素改写）；文字 `renderText` 支持 fontFamily/bold/italic/textAlign/stroke/shadow，工程序列化同步扩展；参数条新增笔刷预设、填充模式、容差、锁定透明度控件。经 UI 事件实测用工具画出 25 图层灰太狼（assets/wolf-by-tools.png） |
| 2026-11-24 | v1.96 | 新增 `js/project.js` 工程模块：`serialize()` 收集各层画布 dataURL + 元数据，`exportProject()` 下载 `.doimg`（JSON Blob），`importProject()` 解码 dataURL 并调用 `layers.loadStack` 按元数据恢复（含调整/滤镜/选中层/几何参数）；导出弹窗 `#exportKind` 图片/工程切换、`#exportImageBlock` 显隐、`cleanName` 支持 doimg；新建菜单 `#openProjectBtn` + `#projectFileInput`；`layers.loadStack` 扩展恢复元数据；新增 9.8、扩展 9.7，原图层章节 9.8→9.15 |
| 2026-11-24 | v1.95 | 「图片图层」支持多选批量导入：`#layerImageInput` 加 `multiple`；`layers.insert(layer, commit)` 增加可选提交参数，`addImageLayer(file, commit)` 返回 Promise，`addImageLayers(files)` 顺序插入并最后统一提交一条历史 |
| 2026-11-23 | v1.93 | 绘制工具激活时控制框不再隐藏：删除 `body.painting .layer-box { display:none }`，改为 `pointer-events:none` + 手柄 `pointer-events:auto`；`move.js` 新增 `canHandle()`（不排除 `.painting`），`startResize`/`startRotate` 改用它；更新 9.14 |
| 2026-11-23 | v1.92 | 旋转参数条去掉角度滑杆：删除 `#rotateAngle/#rotateAngleVal`、`syncAngle()`、`rotateByAngle()`、`layers.rotateBy/rotateLayerBy` 及 `dom.js` 引用，参数条只保留左转/右转/水平/垂直/关闭；`setOpen()` 不再处理滑杆禁用；更新 7、9.9 |
| 2026-11-23 | v1.91 | 图层旋转改为控制框直接拖拽：`#layerBox` 新增 `.lb-rotate`（`data-handle="rotate"`），`move.js` 新增 `startRotate/onRotate/endRotate`（atan2 极角差、±180° 补正、Shift 吸附 15°、实时预览、松手记历史）；删除 `#layerRotateGroup`/`#layerAngle`、`syncRotatePanel()`、`bindRotatePanel()` 及 `dom.js` 引用，`layer.rotation` 保留为内部几何参数；更新 7、9.13、9.14 |
| 2026-11-23 | v1.90 | 旋转/翻转改为只作用于当前图层：新增 `rotateLayer/rotateLayerBy/flipLayer`，`transform.js` 按 `isBaseActive()` 分流（背景层仍走文档级 `rotateAll/rotateBy/flipAll`）；非背景层左转/右转只改 `rotation`（`normalizeAngle` 归一到 -180～180），任意角度累加到图层角度，翻转只镜像自身像素，均不改画布尺寸与其他图层；更新 9.9 |
| 2026-11-23 | v1.89 | `.lb-n/.lb-s/.lb-e/.lb-w` 由 8×18/18×8 长条改为 10×10 方块（偏移 -5px），与四角手柄尺寸一致；更新 9.14 |
| 2026-11-23 | v1.88 | 旋转参数条合并「取消」「应用」为「关闭」：两者原本都只是 `close()`，删除 `#rotateApply`（DOM、`dom.js`、`transform.js`），仅保留 `#rotateClose`（文案「关闭」）；更新 7、9.9 |
| 2026-11-23 | v1.87 | 修复面板被永久锁定导致图层上移/下移等全部失效：`paint.setTool()` 原直接设 `#rotateActions.hidden = true`，绕过 `transform.onToggle`，`.panel.inert` 与 `state.layerLocked` 停留在锁定状态；改为注入 `onToolOpen` → `transform.close()` 正常收起并解锁；更新 5.4、9.13 |
| 2026-11-23 | v1.86 | 修复连续绘制矩形时面板仍显示旧矩形属性：`syncPanel()` 在活动图层变化时置 `forcePanelSync`，各 `sync*Panel` 强制回填数值，不再被聚焦输入的“正在编辑不覆盖”拦截；更新 9.13 |
| 2026-11-23 | v1.85 | 图层新增 `scaleX/scaleY` 非破坏性缩放：`#layerBox` 改为 8 个 `.lb-handle`（四角等比、四边拉伸），框内拖动移动；`move.js` 按旋转后的本地轴固定对侧反算偏移，文字/背景层隐藏手柄；`drawLayers` 应用倍率，画笔坐标逆缩放，`bakeTransform` 烘焙缩放+角度，`replaceAll/resizeAll` 同步；裁剪默认框改用变换后包围盒；更新 4、6、7、9.13、9.14 |
| 2026-11-23 | v1.84 | 图层新增公共参数 `rotation`：`#layerRotateGroup`/`#layerAngle` 在右侧面板调节非背景图层角度（-180～180，实时预览、松手记历史）；`drawLayers` 绕图层中心绘制、`#layerBox` 同步旋转、画笔坐标反向旋转；`bakeRotation()` 供裁剪与 `replaceAll/resizeAll` 烘焙角度；缩略图/复制/历史同步；更新 4、6、7、9.13 |
| 2026-11-23 | v1.83 | `#rotateActions` 新增「应用」`#rotateApply`，删除 `rotate/flip/rotateByAngle` 中的 `crop.exit()`（其回调会误触发 `close()`），点击左转/右转/水平/垂直/角度后参数条保持展开，仅「取消」「应用」收起；更新 7、9.9 |
| 2026-11-23 | v1.82 | 恢复标尺边框；新增 `.ruler-range/#rangeH/#rangeV` 覆盖层与 `syncRange()`，`drawRuler()` 不再绘制范围线；更新 7、9.5 |
| 2026-11-23 | v1.81 | `.ruler-h/.ruler-v` 移除 CSS 边框，canvas 铺满 22px，画布范围线落在最后一像素行/列；更新 9.5 |
| 2026-11-23 | v1.80 | `drawRuler()` 改用 `canvas.clientHeight/clientWidth` 作为标尺厚度（修正 22px 画布被 1px 边框压缩导致的偏移），画布线改到 `size - 0.5`；更新 9.4 |
| 2026-11-23 | v1.79 | `setOpen()` 打开时用 `layers.isBaseActive()` 决定 `#rotateAngle` 是否禁用（背景层归零并禁用，`title` 提示），`rotateByAngle()` 增加 `disabled` 判断；更新 9.9 |
| 2026-11-23 | v1.78 | 新增 `syncLayerLock()`：裁剪/旋转进行中给 `.panel` 设 `inert`、禁用 `#textBtn/#imageBtn`，`state.layerLocked` 供 `move.js` 阻止图层拖动；`transform.setOpen()` 增加 `onToggle` 回调；更新 5.4、9.9、9.13 |
| 2026-11-23 | v1.77 | 移除 `#rotateMenu` 与悬停菜单，新增底部 `#rotateActions`（`#rotateAngle/#rotateAngleVal`、`#rotateLeft/#rotateRight/#flipH/#flipV/#rotateClose`）与 `.rotate-actions` 样式；`transform.js` 重写为参数条逻辑，`layers.rotateBy(angle)` 新增任意角度旋转；`app.js` 用 `transformRef/paintRef` 解决循环依赖；更新 7、8、9.9 |
| 2026-11-23 | v1.76 | 矩形颜色移到右侧面板：`#shapeGroup` 新增 `.shape-color-row` 与原生 `#shapeColor`，`syncShapePanel()` 回填、`bindShapePanel()` 在 `change` 时 `updateShape({color})`；`syncActions()` 不再为 `rect` 显示底部参数条；更新 7、8、9.8、9.13 |
| 2026-11-23 | v1.75 | 删除 `#toolApply` 与 `pending/snapshot` 模型：`setTool(id)` 立即启用工具，参数条常驻到退出，`#toolCancel` 直接 `setTool('none')`；填充启用即 `fill()`；更新 7、9.13 |
| 2026-11-23 | v1.74 | `enter()` 中对背景层裁剪禁用 `#cropAngle`（值归零并设 `title`），非背景层保持可用；更新 5.4 |
| 2026-11-23 | v1.73 | 删除 `.crop-box.rotated .crop-handle{display:none}`，旋转时保留手柄；`onPointerMove()` 新增旋转分支：指针位移逆旋到框坐标（`lx/ly`）用于增减宽高，中心位移取尺寸变化一半并旋回屏幕；更新 5.4、8 |
| 2026-11-23 | v1.72 | 裁剪角度改为旋转遮罩：`paintBox()` 用 `#cropBox` 的 `translate + rotate` 替代 `#canvas` 旋转，`.crop-box.rotated` 隐藏手柄，旋转时拖动不做边界夹紧；`apply()` 旋转时 `sx/sy` 不夹紧、输出上限 8000；删除 `.canvas-wrap.cropping`；更新 5.4、8、9.4 |
| 2026-11-23 | v1.71 | 新增 `.btn-accent`（主题色文字与描边、悬停 `--accent-soft` 底色），`#applyCrop`、`#toolApply` 使用 `btn btn-accent`，保持 56px 定宽；更新 8 |
| 2026-11-23 | v1.70 | `#applyCrop`、`#toolApply` 去掉 `btn-primary`，与「取消」统一为幽灵按钮 `.btn`，避免填充色与字重造成的视觉大小差异；更新 7 |
| 2026-11-23 | v1.69 | 参数条按钮补 `flex: none`，防止 flex 收缩把「取消/应用」压成文字宽度；保持 56px 定宽；更新 8 |
| 2026-11-23 | v1.68 | `.crop-actions .btn`、`.tool-actions .btn` 固定 `width:56px`、`padding:0`（绘制条高 26px），使「取消」「应用」同宽同高；更新 8 |
| 2026-11-23 | v1.67 | 补齐 `.crop-size, .crop-radii { display:flex; flex:none; }`，修复裁剪条内两组输入纵向堆叠导致的换行；更新 8 |
| 2026-11-23 | v1.66 | 参数条统一单行：`.crop-actions`/`.tool-actions` 改为 `flex-wrap: nowrap`、`max-width: calc(100% - 24px)`，裁剪输入宽 48px；`#toolActions` 增加 `#toolCancel/#toolApply`，`paint.js` 引入 `pending/snapshot` 与 `openTool/applySettings/cancelSettings`（点击工具先展开参数，应用才启用并填充时立即填一次，取消还原/退出），按钮高亮取 `pending || tool`；裁剪按钮文案改为「应用」；更新 5.4、7、8、9.4、9.13 |
| 2026-11-23 | v1.65 | 参数条颜色改用原生 `<input type="color" id="paintColor">`（`.tool-color`），删除自定义画板 DOM、`.color-plane/.color-hue/.color-knob/.color-meta/.color-preview/.color-hex-input` 样式与 `paint.js` 的 HSV/十六进制取色代码，`setColor()` 只同步输入框值；更新 7、8、9.13 |
| 2026-11-23 | v1.64 | 背景层裁剪不再整层重建：`cropAll` 角度为 0 时只把背景层裁为 `sw×sh` 并重置其偏移，其他图层画布与 `offsetX/offsetY` 保持不变，超出画布部分由渲染/导出边界裁掉；角度非 0 时仍用 `replaceAll` 重建全部图层以匹配旋转预览；更新 9.4 |
| 2026-11-23 | v1.63 | 裁剪操作条移除 `#cropTip` 提示文案（删除 DOM、`dom.js` 引用、`enter()` 赋值与 `.crop-tip` 样式），操作条只保留宽高、角度、四角圆角与取消/应用；更新 7、9.4 |
| 2026-11-23 | v1.62 | 裁剪新增角度参数 `#cropAngle`（-180～180）：`paintBox()` 以裁剪框中心为原点给 `#canvas` 设 CSS 旋转做预览，`.canvas-wrap.cropping` 裁掉溢出边角；`cropAll/cropLayer` 增加 `angle` 参数，用 `translate/rotate/translate` 将内容绕框中心旋转后裁出，留空透明，非背景层输出为框大小并定位到 `(sx,sy)`；新增 `maskCorners()` 统一圆角遮罩；更新 5.4、7、8、9.4 |
| 2026-11-23 | v1.61 | 画笔/橡皮擦/填充参数从悬停下拉改为画布底部 `#toolActions` 参数条（与裁剪操作条同位置）：移除 `#brushMenu/#eraserMenu/#fillMenu`、`.tool-menu-settings`、`.tool-menu-confirm`、`#eraserSize/#fillColor` 及双颜色画板，改为单画板 `#toolColorGroup` 与 `#toolSizeGroup`，`syncTools()` 末尾调用 `syncActions()` 显隐；填充改为工具模式（点击按钮即填一次并保持选中，画布点击可再次填充）；更新 7、8、9.13 |
| 2026-11-23 | v1.60 | 裁剪默认框改为当前图层范围（`layerRect()`，背景层为整张画布），移除 12% 内缩；操作条新增宽高输入 `#cropW/#cropH`（`.crop-size`），`bindSize()` 修改后夹紧并回写，`paintBox()` 调 `syncSizeInputs()` 随拖动回填；`layers` 导出 `activeLayer`；更新 5.4、7、9.4 |
| 2026-11-23 | v1.59 | 裁剪圆角输入从按钮悬停下拉移到裁剪操作条：恢复 `#cropBtn` 为普通按钮并移除 `#cropMenu`，`#cropActions` 内新增 `.crop-radii`（`#cropTL/TR/BL/BR`）；`css` 增加操作条圆角样式与换行；`bindMenu` 改为 `bindRadii`；更新 5.4、7、8、9.4 |
| 2026-11-23 | v1.58 | 裁剪按钮改为悬停下拉（`#cropMenu`），内含四角圆角输入 `#cropTL/TR/BL/BR`，`paintBox()` 用 `border-radius` 实时预览；`cropAll/cropLayer` 新增 `radius` 参数，用 `destination-in` + `shapePath` 使圆角外透明；矩形 `shape.radius` 改为 `{tl,tr,br,bl}`，新增 `cornerRadii()` 兼容旧值与限幅，面板改为 `#shapeTL/TR/BL/BR` 四输入；新增 `.corner-row/.corner-field` 样式；更新 4、5.4、7、8、9.4、9.8、10 |
| 2026-11-23 | v1.57 | 拖动时实时同步位置数值：新增 `layers.syncPosition()`（只刷新 `#layerX/#layerY`），`move.js` 的 `move()` 在每次 pointermove 渲染后调用；更新 9.8 |
| 2026-11-23 | v1.56 | 面板新增 `#posGroup`（`#layerX/#layerY`）：`syncPositionPanel` 显示/回填非背景图层偏移，`bindPositionPanel` 在 change 时写回并提交历史；修复 `.layer-add-wrap` 因继承 `opacity: 0.9` 形成层叠上下文导致下拉被图层列表遮挡；更新 7、9.8 |
| 2026-11-23 | v1.55 | 确认按钮缩小为 22px 高、11px 字号；`#brushConfirm/#eraserConfirm` 点击后选中对应工具，`#fillConfirm` 直接执行填充；更新 9.13 |
| 2026-11-23 | v1.54 | 颜色改为直接展示的自定义画板：`.color-plane`（饱和度/明度方块）+ `.color-hue`（色相条）+ 十六进制输入，Pointer Capture 拖拽取色，HSV 互转（`rgbToHsv/hsvToHex`），`setColor(hex, source)` 同步两个画板；移除预设色与展开切换；更新 7、9.13 |
| 2026-11-23 | v1.53 | 下拉颜色改为可展开内嵌色板：`createColorField()` 生成 `.color-toggle` + `.color-board`（`#paintGrid/#fillGrid` 12 个预设色、`#paintHex/#fillHex`），`setColor` 同步预览/文本/高亮/隐藏原生控件；新增 `color-*` 样式；更新 7、9.13 |
| 2026-11-23 | v1.52 | 画笔/橡皮擦/填充下拉底部新增 `.tool-menu-confirm`（`#brushConfirm #eraserConfirm #fillConfirm`），点击收起下拉；新增 `tool-menu-confirm` 样式；更新 7、9.13 |
| 2026-11-23 | v1.51 | 移除面板「画笔设置」分组；画笔/橡皮擦/填充按钮改为 `.tool-menu-wrap` + 悬停下拉（`#brushMenu #eraserMenu #fillMenu`），新增 `#eraserSize #fillColor`，画笔与橡皮擦共用笔触、画笔与填充共用颜色并双向同步；更新 7、9.8、9.13 |
| 2026-11-23 | v1.50 | 图层列表下方新增 `.layer-divider` 分割线；`#textGroup`/`#shapeGroup` 移到不透明度之后、「画笔设置」之前；更新 7、9.8 |
| 2026-11-23 | v1.49 | 图层标题行加号改为悬停展开：`.layer-add-wrap` 监听 `pointerenter` 展开、`pointerleave` 延迟 140ms 收起，点击仍展开；更新 9.8 |
| 2026-11-23 | v1.48 | 图层标题行加号改为右对齐：`.layer-head .layer-add-wrap { margin-left: auto }`，数量仍紧跟「图层」；`.layer-menu` 改为 `right: 0` 与加号对齐；更新 7、9.8 |
| 2026-11-23 | v1.47 | 复制/上移/下移/删除从标题行移到每个图层行末 `.layer-row-actions`（悬停或选中显示），`duplicate/move/remove` 支持传入目标图层，行操作不改变选中层；标题行仅保留加号；更新 7、9.8 |
| 2026-11-23 | v1.46 | 图层面板标题行改为「图层 + 数量 + 图标工具」（`#layerAdd` 加号下拉、`#layerDup/#layerUp/#layerDown/#layerDel`），新增 `#i-copy/#i-arrow-up/#i-arrow-down/#i-trash`，移除 `.layer-actions`/`.layer-btn`；更新 7、9.8 |
| 2026-11-23 | v1.45 | 矩形改为普通图层 + `shape = { radius, color }`（不再是 `rect` 类型），`paintShape/updateShape` 支持圆角与宽高调整并保持左上角；面板新增 `#shapeGroup #shapeRadius #shapeW #shapeH`；绘制/裁剪/旋转/翻转/调整画布后清空 `shape`；更新 4、7、9.8、9.13 |
| 2026-11-23 | v1.44 | 文档尺寸改由背景层固定（`state.work` 不随选中层变化）；图片图层画布=图片原始尺寸、文字图层画布贴合文字（`renderText` 用 `measureText` 计算并预留内边距）、矩形改为 `addRectLayer` 独立图层并带 `#shapePreview` 预览；`drawLayers` 按文档比例绘制各层；`replaceAll/resizeAll/cropLayer` 适配可变尺寸画布；更新 4、6、9.8、9.13、9.14、10 |
| 2026-11-23 | v1.43 | 新增分组中间的按钮改回「图片」`#imageBtn`，触发 `#layerImageInput` 添加图片图层（不再是空白图层）；更新 7 与 9.2 |
| 2026-11-23 | v1.42 | 「新建」下拉缩为新建画布/打开图片；撤销组后新增「新增」分组 `#textBtn`、图片、`#rectBtn`；移除顶栏文字/图片按钮及菜单添加入口；`paint.js` 新增矩形工具（`mode:'rect'`、原始画布重绘预览、空拖不提交）；新增 `#i-rect`；更新 3、7、9.2、9.13 |
| 2026-11-23 | v1.41 | 顶栏第三组新增 `#textBtn`、`#imageBtn`，`layers.bindAddMenu()` 绑定到 `addTextLayer()` 与 `#layerImageInput`；更新 7、9.13 |
| 2026-11-23 | v1.40 | `guides.js` 移除 `.stage-viewport` 空白区域拖拽创建（`onStageDown/onPendingMove`、`insideCanvas`），辅助线仅能从标尺拖出；更新 9.5 |
| 2026-11-23 | v1.39 | 新增图层控制框 `#layerBox`（4 条 `.lb-edge` 可拖动）；图层移动改用 `offsetX/offsetY`，像素留在画布内，控制框可显示在画布外；`drawLayers` 按偏移绘制、画笔坐标扣除偏移；`replaceAll/resizeAll/cropLayer` 烘焙或重置偏移；`history` 比较偏移；文字层记录 `bounds`；更新 4、6、7、9.4、9.14、10 |
| 2026-11-23 | v1.38 | 新增 `move.js`（`createMove`）：未启用绘制工具时拖动画布平移当前图层，背景层除外；普通/图片层从原始画布重绘位移，文字层走 `layers.updateText` 更新坐标；`body.layer-move` 提供 move 光标；`app.js` 在 `onModeChange` 中同步 `move.sync()`；更新 2、3、9.14、10 |
| 2026-11-23 | v1.37 | 裁剪改为图层维度：新增 `layers.cropLayer()`（克隆画布→清空→按原坐标回填框内像素）与 `layers.isBaseActive()`；`crop.apply()` 按背景层/普通层分流；`#cropTip` 动态提示；更新 5.4、9.4、模块表 |
| 2026-11-23 | v1.36 | `#exportBtn` 描边改为透明，保留 `--accent` 文字/图标与 hover 淡橙底 |
| 2026-11-23 | v1.35 | 新增 `#fileMenu`：`#newBtn` 包进 `.tool-menu-wrap`，菜单含新建画布/打开图片/添加图层（空白、图片、文字）；`newdoc.bindFileMenu()` 负责悬停、点击、外侧点击与 Esc；`layers.bindAddMenu()` 绑定 `#addRasterTop/#addImageTop/#addTextTop`；`open()` 先收起菜单；通用化 `.tool-menu-wrap .caret` 与 `> .btn.is-open` 样式；新增 `#i-text`；更新 7、9.2 |
| 2026-11-23 | v1.34 | `#exportBtn` 移除 `btn-primary`，改由 layout.css 定义：透明底、`--accent` 文字/图标、淡橙描边，hover 用 `--accent-soft`；弹窗主按钮保持填充样式 |
| 2026-11-23 | v1.33 | `.tool-group` 去掉边框、底色、内边距与圆角，`.tool-group + .tool-group` 改用 `border-left` 竖线分隔（左侧留 10px）；窄屏留白降为 5px；更新 8 |
| 2026-11-23 | v1.32 | 画笔/橡皮擦/填充按钮从面板移至顶栏第三组，面板改为「画笔设置」（`#paintSize`/`#paintColor`）；`paint.canPaint` 放开文字图层并在落笔/填充时 `rasterize()`；`createCrop` 新增 `onModeChange` 回调用于同步绘制按钮禁用态；更新 7、9.13 |
| 2026-11-23 | v1.31 | `.topbar` 高度 40px → 44px，工作区高度同步，按钮保持 28px 以获得上下留白；更新 8 |
| 2026-11-23 | v1.30 | `.topbar` 高度 48px → 40px，工作区同步；`.topbar .btn` 高度 28px、`.topbar .btn-icon` 宽度 30px；`.tool-group` 内边距 2px、圆角 8px；更新 8 |
| 2026-11-23 | v1.29 | `.topbar` 高度 60px → 48px，`.workspace` 高度改为 `calc(100vh - 48px)` / `calc(100dvh - 48px)`；更新 8 |
| 2026-11-23 | v1.28 | `.tool-group` 内按钮取消自身描边（含 hover 与 active），边界统一由分组容器提供；更新 7 |
| 2026-11-23 | v1.27 | 新增 `paint.js`（画笔/橡皮擦/填充）与图层类型：`layers` 增加 `type` 字段、`addImageLayer`、`addTextLayer`/`renderText`/`updateText`、`onChange` 订阅；面板新增「新建」菜单、绘制分组与文字设置；`history` 与绘制协作采用克隆画布；更新 2、3、4、7、9.8、9.12，新增 9.13 |
| 2026-11-23 | v1.26 | 顶栏工具改为 `.tool-group` 三组容器（去掉 `.topbar-divider`）；`transform.js` 增加悬停展开与 140ms 延迟收起；更新 7、9.9 |
| 2026-11-23 | v1.25 | 修复空格平移：`state.panX/panY` + `.canvas-wrap` 的 `transform` 取代 `stageViewport` 滚动；`.stage-viewport` 改为 `overflow:hidden`；缩放锚点与「适配窗口」改用平移量修正；`guides.refresh()` 在平移时同步标尺/辅助线；更新 5.6、7、9.11 |
| 2026-11-23 | v1.24 | `guides.js` 去掉辅助线坐标夹紧与越界过滤，允许停在画布外；`endDrag()` 改为按舞台坐标判断是否落入对应标尺（≤22px）并删除；更新 5.5、9.5 |
| 2026-11-23 | v1.23 | 导出弹窗新增 `#exportName/#exportExt` 文件名编辑：`controls.js` 增加 `cleanName/outputBase` 与实时预览，`Enter` 导出；`exporter.exportImage(name)` 改用自定义名称，去掉 `-doimg` 后缀；更新 9.7 |
| 2026-11-23 | v1.22 | `guides.js` 新增画布外创建：在 `.stage-viewport` 空白区拖动超过 4px 后按主方向判定轴向并复用 `startDrag`；避开滚动条与空格平移；更新 9.5 |
| 2026-11-23 | v1.21 | 新增 `history.js` 快照式撤销/重做：顶栏加 `#undoBtn/#redoBtn/#resetBtn`，移除面板 `#resetAll`；各编辑模块通过 `onCommit` 提交历史，新增 9.12；`shortcuts.js` 支持 `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` |
| 2026-11-23 | v1.20 | 辅助线改为通栏显示：`#guideLayer` 从 `#canvasWrap` 移到 `.stage` 下并绝对铺满（`inset:0`、`z-index:2`）；`syncGuides()` 改用画布相对舞台的偏移定位，滚动/resize 均同步；更新 5.5、7、9.5 |
| 2026-11-23 | v1.19 | 控制面板改为「图层 / 画布」标签页：新增 `.panel-tabs` 与 `#paneLayers/#paneCanvas`，`controls.js` 新增 `bindPanelTabs()`，默认图层页；调整/滤镜移入画布页；补充 9.10 说明 |
| 2026-11-23 | v1.17 | 移除底部状态栏：删除 `#stageMeta` 及名称/尺寸就地编辑逻辑、`#fileMeta/#nameInput/#sizeMeta/#sizeW/#sizeH` 引用与样式；`renderer` 不再更新尺寸文字；静态资源加 `?v=1.17` 版本查询避免缓存旧脚本 |
| 2026-11-23 | v1.16 | 裁剪统一视为修改画布尺寸（`cropAll` 框外裁掉）；画布尺寸与尺寸编辑改读 `layers.topLayer()`；默认名改为 `未命名-序号-宽×高`；名称改为双击编辑；移除对比相关的 `startCompare/endCompare`、`i-split`、`compareBtn` 与 `state.compare` |
| 2026-11-23 | v1.15 | 状态栏名称就地编辑：`#fileMeta` 改为按钮并新增 `#nameInput`，`controls.js` 新增 `bindNameEditor()`；改名写入 `state.name` 并同步导出文件名；补充 5.8 |
| 2026-11-23 | v1.14 | 状态栏尺寸就地编辑：`#sizeMeta` 改为按钮，`controls.js` 新增 `bindSizeEditor()` 与 `#sizeW/#sizeH` 输入；Enter/失焦应用、Esc 取消；补充 5.7 |
| 2026-11-23 | v1.13 | 默认文档改为 1280×800：`#newModal` 的 `#newW/#newH` 初值与 `active` 预设改为 1280×800，`newdoc.create()` 启动时沿用该默认值 |
| 2026-11-23 | v1.12 | 移除空状态画板与 `empty.css`：`app.js` 启动即调用 `newdoc.create()` 进入默认文档编辑态；`dom.js` 删除 `pickBtn/startNewBtn/dropzoneOverlay` 引用；9.1 改为启动默认文档说明 |
| 2026-11-23 | v1.11 | 滚轮缩放改为档位步进：`zoom.js` 新增 `WHEEL_STEPS` 与 `nextStep()`，按 0.5/1 倍步长取相邻档；更新 5.3 |
| 2026-11-23 | v1.10 | 最底层固定为 `isBase` 背景层（不可删除/移动，其他层不可下移至其下）；`layers.resizeAll()` 支持随时调整画布尺寸与背景；`newdoc.js` 新增 `#canvasModal` 与画布设置入口；补充 9.12 |
| 2026-11-23 | v1.9 | 新增空格 + 拖动平移：`zoom.js` 管理 `spaceHeld/panStart`，拖动修改 `stageViewport` 滚动位置；输入框/弹窗/裁剪模式不触发；补充 5.6 与 9.11 |
| 2026-11-23 | v1.8 | 预览区支持滚轮缩放：`zoom.js` 的 `apply()` 支持锚点参数，`wheel` 以光标为锚点连续缩放并保持画面位置；补充 5.3 |
| 2026-11-23 | v1.7 | 控制面板默认隐藏：`body.panel-hidden` + 单列工作区；视图栏新增 `#panelToggle`，controls.js 负责切换并派发 resize 重新适配；补充 9.10 |
| 2026-11-23 | v1.6 | 顶栏重排为新建/打开/裁剪/旋转下拉，右侧仅导出；新增 `#rotateMenu`（左转/右转/水平翻转/垂直翻转）与 `transform.js` 菜单逻辑；移除面板导出区，新增 `#exportModal`（PNG/JPG/WEBP，默认 PNG）与 `controls.js` 导出弹窗逻辑；`Ctrl + S` 改为打开弹窗；补充 9.9 |
| 2026-11-23 | v1.5 | 新增 `layers.js` 与图层模型（`state.layers/activeLayerId`）：渲染与导出改为 `D.drawLayers` 合成；裁剪/旋转/翻转改为对全部图层执行；面板新增「01 图层」（后续编号顺延）；补充 9.8 说明与限制 |
| 2026-11-23 | v1.4 | 移除顶栏品牌 logo；顶栏改为左侧常用工具组（新建/裁剪/旋转/翻转）+ 右侧打开与导出，图标按钮用 `.btn-icon`，空状态由 `editTools` 统一禁用；面板移除变换区（04→03）；≤560px 隐藏按钮文字 |
| 2026-11-23 | v1.3 | 空状态改为画板：新增 `css/empty.css`（`.start-board#startBoard`，含 `#startNewBtn`/`#pickBtn` 双入口），移除旧 `#dropzone` 引用；补充纸感样式、拖拽高亮、窄屏/矮屏适配与 9.1 说明；`body.is-empty` 控制空状态下窄屏面板让位 |
| 2026-11-23 | v1.2 | logo 重设计：橙色圆角徽章 + 透明镂空 D（SVG mask），移除细线画框；尺寸保持 30px |
| 2026-11-23 | v1.1 | 品牌改为 DoIMG：顶栏品牌区改为内联 SVG logo，移除文字标题与黄色圆点；导出后缀改为 `-doimg`；`window.Doimage` 命名空间保持不变 |
| 2026-11-23 | v1.0 | 初版：记录零构建架构、模块职责、状态模型、坐标与缩放体系、视图/标尺/辅助线实现与扩展约定 |
