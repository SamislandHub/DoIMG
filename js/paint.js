/* 绘制组件：软边笔刷（压感/预设）、橡皮擦、矩形、纯色/渐变填充与像素级油漆桶 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createPaint = ({ els, state, renderer, layers, onCommit = () => {}, onToolOpen = () => {}, onToolChange = () => {}, getVector = () => null }) => {
    let tool = 'none';
    let brushType = 'brush'; // brush | pen（钢笔归在画笔下，由 vector 模块实现）
    let color = '#111111';
    let color2 = '#ffffff';
    let size = 16;
    let hardness = 0.8;
    let brushPreset = 'hard'; // 见 D.BRUSH_PRESETS
    let flow = 1;
    let smooth = 1;
    let fillMode = 'solid';   // solid | linear | radial
    let fillType = 'layer';   // layer（整层填充） | bucket（油漆桶连通区域）
    let tolerance = 20;
    let lockAlpha = false;
    let stroke = null;

    function activeLayer() {
      return state.layers.find((layer) => layer.id === state.activeLayerId) || null;
    }

    function canPaint(layer) {
      return !!(layer && state.work && !state.cropMode && !layer.locked);
    }

    /* 文字层/矩形层落笔后栅格化为普通像素层 */
    function rasterize(layer) {
      if (layer.type !== 'text' && !layer.shape) return;
      layer.type = 'raster';
      layer.shape = null;
      /* 与 D.Layer 数据模型保持一致：存在 RasterLayer 时同步原型，字段与行为不变 */
      if (window.Doimage.RasterLayer && window.Doimage.RasterLayer.prototype) {
        Object.setPrototypeOf(layer, window.Doimage.RasterLayer.prototype);
      }
      layers.syncPanel();
    }

    const penActive = () => {
      const vector = getVector && getVector();
      return !!(vector && vector.currentTool() === 'pen');
    };

    function syncActions() {
      const isPen = penActive();
      /* rect 也显示参数条，让形状类型选择始终可见（rect 只额外显示颜色） */
      const isRect = tool === 'rect';
      const show = !state.cropMode && (tool !== 'none' || isPen);
      els.toolActions.hidden = !show;
      const brushing = tool === 'brush' || tool === 'eraser';
      els.toolSizeGroup.hidden = !(show && brushing);
      els.toolHardnessGroup.hidden = !(show && tool === 'brush');
      els.brushPresets.hidden = !(show && tool === 'brush');
      if (els.toolFlowGroup) els.toolFlowGroup.hidden = !(show && brushing);
      if (els.toolSmoothGroup) els.toolSmoothGroup.hidden = !(show && brushing);
      const filling = tool === 'fill';
      const usesGradient = filling;
      els.toolColorGroup.hidden = !(show && tool !== 'eraser' && tool !== 'none');
      els.toolColor2Group.hidden = !(show && usesGradient && fillMode !== 'solid');
      /* 画笔类型（画笔/钢笔）与钢笔专属参数归在同一组，避免窄屏换行时类型条被孤立到上一行 */
      if (els.brushModeGroup) els.brushModeGroup.hidden = !(show && (tool === 'brush' || isPen));
      if (els.penControls) els.penControls.hidden = !(show && isPen);
      /* 填充类型（整层/油漆桶）与填充模式（纯色/线性/径向）都在填充工具下显示 */
      els.fillTypes.hidden = !(show && filling);
      els.fillModes.hidden = !(show && usesGradient);
      els.toleranceGroup.hidden = !(show && filling && fillType === 'bucket');
      /* 锁定透明度仅对填充工具生效；画笔/橡皮擦下该选项无效，不再显示 */
      els.lockAlphaGroup.hidden = !(show && filling);
    }

    function syncTools() {
      const layer = activeLayer();
      const blocked = !canPaint(layer);
      const isPen = penActive();
      brushType = isPen ? 'pen' : 'brush';
      els.brushBtn.disabled = blocked;
      els.eraserBtn.disabled = blocked;
      els.fillBtn.disabled = blocked;
      if (blocked || state.cropMode) tool = 'none';
      ['brush', 'eraser', 'fill'].forEach((t) => {
        const btn = els[t + 'Btn'];
        if (btn) btn.classList.toggle('active', tool === t);
      });
      els.brushBtn.classList.toggle('active', tool === 'brush' || isPen);
      /* 同步画笔类型与填充类型按钮高亮 */
      if (els.brushTypes) {
        [...els.brushTypes.children].forEach((b) => {
          b.classList.toggle('active', b.dataset.brushType === brushType);
          b.disabled = blocked;
        });
      }
      if (els.fillTypes) {
        [...els.fillTypes.children].forEach((b) => b.classList.toggle('active', b.dataset.fillType === fillType));
      }
      document.body.classList.toggle('painting', tool !== 'none' || isPen);
      syncActions();
      onToolChange(tool);
    }

    function setTool(next) {
      const turningOn = tool !== next;
      tool = turningOn ? next : 'none';
      if (turningOn && next !== 'none') onToolOpen();
      syncTools();
      /* 默认整层类型时，激活填充即执行一次整层填充（油漆桶则等待画布点击） */
      if (turningOn && next === 'fill' && fillType === 'layer') fill();
    }

    /* 屏幕坐标 → 当前图层本地坐标（扣除偏移，反向旋转并除缩放） */
    function toImage(event) {
      const rect = els.canvasWrap.getBoundingClientRect();
      const layer = activeLayer();
      let x = (event.clientX - rect.left) / state.scale - (layer ? layer.offsetX || 0 : 0);
      let y = (event.clientY - rect.top) / state.scale - (layer ? layer.offsetY || 0 : 0);
      if (layer) {
        const scaleX = layer.scaleX || 1;
        const scaleY = layer.scaleY || 1;
        const width = layer.canvas.width * scaleX;
        const height = layer.canvas.height * scaleY;
        if (layer.rotation) {
          const cx = width / 2, cy = height / 2;
          const rad = (-layer.rotation * Math.PI) / 180;
          const dx = x - cx, dy = y - cy;
          x = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
          y = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
        }
        x /= scaleX; y /= scaleY;
      }
      return { x, y };
    }

    /* 把 hex 颜色转为 rgb 数组 */
    function hexRgb(hex) {
      const v = String(hex).replace('#', '');
      const n = v.length === 3 ? v.split('').map((c) => c + c).join('') : v;
      const num = parseInt(n, 16);
      return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
    }

    /* 渐变几何：整层填充与油漆桶共用同一套坐标规则，避免两种填充颜色不一致 */
    function gradientGeometry(w, h) {
      if (fillMode === 'linear') {
        /* 与 createLinearGradient(0,0,w,h) 一致：t = ((x,y)·(w,h)) / (w²+h²) */
        return { mode: 'linear', x0: 0, y0: 0, x1: w, y1: h, denom: w * w + h * h || 1 };
      }
      /* 与 createRadialGradient(cx,cy,0,cx,cy,r) 一致的圆心与半径 */
      const cx = w / 2, cy = h / 2;
      return { mode: 'radial', cx, cy, radius: Math.max(w, h) / 2 || 1 };
    }

    /* 把像素坐标投影到上面的几何上，返回 0..1 的插值系数 */
    function gradientT(x, y, geo) {
      let t;
      if (geo.mode === 'linear') {
        t = ((x - geo.x0) * (geo.x1 - geo.x0) + (y - geo.y0) * (geo.y1 - geo.y0)) / geo.denom;
      } else {
        t = Math.hypot(x - geo.cx, y - geo.cy) / geo.radius;
      }
      return D.clamp(t, 0, 1);
    }

    /* 统一委托引擎笔刷：纹理预设、流量、硬度、对称与压感 */
    function stampBrush(ctx, x, y, radius, pressure) {
      D.Engine.stampBrush(ctx, x, y, {
        preset: brushPreset,
        radius,
        hardness,
        flow,
        pressure,
        color,
        erase: tool === 'eraser'
      });
    }

    function brushOptions(radius, pressure) {
      const preset = D.BRUSH_PRESETS[brushPreset] || D.BRUSH_PRESETS.hard;
      return {
        preset: brushPreset,
        radius,
        hardness,
        flow,
        spacing: preset.spacing,
        scatter: preset.scatter,
        sizeJitter: preset.sizeJitter,
        pressure,
        color,
        erase: tool === 'eraser',
        symmetry: state.symmetry,
        center: state.work ? { x: state.work.width / 2, y: state.work.height / 2 } : { x: 0, y: 0 },
        smooth: 0
      };
    }

    function down(event) {
      if (tool === 'none' || event.button !== 0) return;
      if (document.body.classList.contains('pan-ready') || document.body.classList.contains('panning')) return;
      const layer = activeLayer();
      if (!canPaint(layer)) return;
      event.preventDefault();

      if (tool === 'fill') {
        if (fillType === 'bucket') bucketFill(toImage(event));
        else fill();
        return;
      }

      if (tool === 'rect') {
        stroke = { mode: 'rect', startX: event.clientX, startY: event.clientY, moved: false };
        els.shapePreview.hidden = true;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
        return;
      }

      rasterize(layer);
      const next = D.cloneCanvas(layer.canvas);
      const ctx = next.getContext('2d');
      layer.canvas = next;

      const point = toImage(event);
      const pressure = event.pressure && event.pressure > 0 ? event.pressure : 1;
      stroke = { mode: 'free', ctx, last: point, smoothPoint: point, baseRadius: Math.max(size / 2, 0.5) };
      D.Engine.strokePoints(ctx, [point], brushOptions(stroke.baseRadius, pressure));
      renderer.render();
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    }

    function move(event) {
      if (!stroke) return;

      if (stroke.mode === 'rect') {
        const rect = els.canvasWrap.getBoundingClientRect();
        const x1 = stroke.startX - rect.left, y1 = stroke.startY - rect.top;
        const x2 = event.clientX - rect.left, y2 = event.clientY - rect.top;
        const left = Math.min(x1, x2), top = Math.min(y1, y2);
        const width = Math.abs(x2 - x1), height = Math.abs(y2 - y1);
        stroke.x2 = event.clientX; stroke.y2 = event.clientY;
        if (width < 1 || height < 1) { els.shapePreview.hidden = true; stroke.moved = false; return; }
        stroke.moved = true;
        els.shapePreview.hidden = false;
        els.shapePreview.style.left = `${left}px`;
        els.shapePreview.style.top = `${top}px`;
        els.shapePreview.style.width = `${width}px`;
        els.shapePreview.style.height = `${height}px`;
        els.shapePreview.style.backgroundColor = `${color}59`;
        els.shapePreview.style.borderColor = color;
        return;
      }

      let point = toImage(event);
      if (smooth > 0 && stroke.smoothPoint) {
        const k = 1 / (smooth + 1);
        stroke.smoothPoint = {
          x: stroke.smoothPoint.x + (point.x - stroke.smoothPoint.x) * k,
          y: stroke.smoothPoint.y + (point.y - stroke.smoothPoint.y) * k
        };
        point = stroke.smoothPoint;
      }
      const ctx = stroke.ctx;
      const pressure = event.pressure && event.pressure > 0 ? event.pressure : 1;
      /* 沿两点之间插值盖章，保证笔迹连续并支持对称与纹理 */
      D.Engine.strokePoints(ctx, [stroke.last, point], brushOptions(stroke.baseRadius, pressure));
      stroke.last = point;
      renderer.render();
    }

    function up() {
      if (!stroke) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);

      if (stroke.mode === 'rect') {
        els.shapePreview.hidden = true;
        const rect = els.canvasWrap.getBoundingClientRect();
        const finished = stroke; stroke = null;
        if (!finished.moved) return;
        const scale = state.scale || 1;
        const x = Math.round((Math.min(finished.startX, finished.x2) - rect.left) / scale);
        const y = Math.round((Math.min(finished.startY, finished.y2) - rect.top) / scale);
        const w = Math.round(Math.abs(finished.x2 - finished.startX) / scale);
        const h = Math.round(Math.abs(finished.y2 - finished.startY) / scale);
        if (w < 1 || h < 1) return;
        layers.addRectLayer(x, y, w, h, color);
        return;
      }
      stroke = null;
      layers.syncPanel();
      onCommit();
    }

    /* 整层填充：纯色 / 线性渐变 / 径向渐变，可锁定透明度 */
    function fill() {
      const layer = activeLayer();
      if (!canPaint(layer)) return;
      rasterize(layer);
      const next = D.cloneCanvas(layer.canvas);
      const ctx = next.getContext('2d');
      ctx.globalCompositeOperation = lockAlpha ? 'source-atop' : 'source-over';
      if (fillMode === 'solid') {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, next.width, next.height);
      } else {
        /* 与油漆桶共用同一渐变几何，只由 canvas 负责实际插值 */
        const geo = gradientGeometry(next.width, next.height);
        const g = geo.mode === 'linear'
          ? ctx.createLinearGradient(geo.x0, geo.y0, geo.x1, geo.y1)
          : ctx.createRadialGradient(geo.cx, geo.cy, 0, geo.cx, geo.cy, geo.radius);
        g.addColorStop(0, color); g.addColorStop(1, color2);
        ctx.fillStyle = g; ctx.fillRect(0, 0, next.width, next.height);
      }
      ctx.globalCompositeOperation = 'source-over';
      layer.canvas = next;
      layers.syncPanel();
      renderer.render();
      onCommit();
    }

    /* 像素级油漆桶：从落点按容差 flood fill 连通区域，支持锁定透明度 */
    function bucketFill(point) {
      const layer = activeLayer();
      if (!canPaint(layer)) return;
      /* 先做越界检查：越界点击不得提前栅格化文字/矩形层（那会产生无法撤销的副作用） */
      const w = layer.canvas.width, h = layer.canvas.height;
      const sx = Math.floor(point.x), sy = Math.floor(point.y);
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) return;
      rasterize(layer);
      const next = D.cloneCanvas(layer.canvas);
      const ctx = next.getContext('2d');

      const img = ctx.getImageData(0, 0, w, h);
      const data = img.data;
      const target = hexRgb(color);
      const target2 = hexRgb(color2);
      const tol = D.clamp(tolerance, 0, 100) * 2.55; // 0..255
      const idx = (x, y) => (y * w + x) * 4;
      const start = idx(sx, sy);
      const sr = data[start], sg = data[start + 1], sb = data[start + 2], sa = data[start + 3];

      const match = (i) => {
        const dr = Math.abs(data[i] - sr), dg = Math.abs(data[i + 1] - sg), db = Math.abs(data[i + 2] - sb);
        const da = Math.abs(data[i + 3] - sa);
        /* alpha 参与匹配：透明落点只匹配透明/近透明像素，不与同 RGB 的实色像素串色 */
        return Math.max(dr, dg, db, da) <= tol;
      };

      /* 按填充类型计算某像素颜色：与整层填充共用 gradientGeometry/gradientT（取像素中心） */
      const geo = fillMode === 'solid' ? null : gradientGeometry(w, h);
      const fillColorAt = (x, y) => {
        if (fillMode === 'solid') return target;
        const t = gradientT(x + 0.5, y + 0.5, geo);
        return {
          r: Math.round(target.r + (target2.r - target.r) * t),
          g: Math.round(target.g + (target2.g - target.g) * t),
          b: Math.round(target.b + (target2.b - target.b) * t)
        };
      };

      /* 扫描线 flood fill */
      const stack = [[sx, sy]];
      const seen = new Uint8Array(w * h);
      while (stack.length) {
        const [x, y] = stack.pop();
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const p = y * w + x;
        if (seen[p]) continue;
        seen[p] = 1;
        const i = idx(x, y);
        if (!match(i)) continue;
        if (!lockAlpha || data[i + 3] > 0) {
          const c = fillColorAt(x, y);
          data[i] = c.r; data[i + 1] = c.g; data[i + 2] = c.b;
          /* 未锁定透明度时才改为完全不透明；锁定时保留原 alpha，避免半透明像素被强行涂实 */
          if (!lockAlpha) data[i + 3] = 255;
        }
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      ctx.putImageData(img, 0, 0);
      layer.canvas = next;
      layers.syncPanel();
      renderer.render();
      onCommit();
    }

    function paintOutput(input, val) {
      const output = input.closest('.slider-row').querySelector('output');
      if (output) output.textContent = val;
      D.updateFill(input);
    }

    function setSize(next) {
      size = D.clamp(Number(next), 1, 120);
      els.paintSize.value = size;
      paintOutput(els.paintSize, `${size}px`);
    }

    function setColor(next) {
      color = next;
      els.paintColor.value = next;
    }

    function bind() {
      function activateBrushType(next) {
        brushType = next;
        const vector = getVector && getVector();
        if (next === 'pen') {
          if (vector && vector.currentTool() !== 'pen') vector.setTool('pen');
        } else {
          if (vector && vector.currentTool() === 'pen') vector.stop();
          if (tool !== 'brush') setTool('brush');
        }
        syncTools();
      }

      function cancelBrush() {
        const vector = getVector && getVector();
        if (vector && vector.currentTool() === 'pen') vector.stop();
        else setTool('none');
      }

      els.brushBtn.addEventListener('click', () => {
        if (tool === 'brush' || penActive()) cancelBrush();
        else activateBrushType(brushType);
      });
      if (els.brushTypes) {
        els.brushTypes.addEventListener('click', (e) => {
          const b = e.target.closest('[data-brush-type]'); if (!b) return;
          activateBrushType(b.dataset.brushType);
        });
      }
      els.eraserBtn.addEventListener('click', () => setTool('eraser'));
      /* rectBtn 已收进形状下拉，点击由 shapemenu 统一处理，避免重复 toggle */
      els.fillBtn.addEventListener('click', () => setTool('fill'));
      /* 填充类型切换：整层 <-> 油漆桶，仅改参数与高亮，不重复 toggle 工具 */
      if (els.fillTypes) {
        els.fillTypes.addEventListener('click', (e) => {
          const b = e.target.closest('.shape-type'); if (!b) return;
          const next = b.dataset.fillType;
          if (next !== fillType) { fillType = next; syncTools(); }
        });
      }
      /* 唯一的取消按钮：在画笔/钢笔/橡皮擦/填充/矩形下都要能退出 */
      els.toolCancel.addEventListener('click', cancelBrush);

      els.paintSize.addEventListener('input', () => setSize(els.paintSize.value));
      els.paintColor.addEventListener('input', () => setColor(els.paintColor.value));
      els.paintColor.addEventListener('change', () => setColor(els.paintColor.value));
      els.paintColor2.addEventListener('input', () => { color2 = els.paintColor2.value; });
      els.paintHardness.addEventListener('input', () => {
        hardness = Number(els.paintHardness.value) / 100;
        els.paintHardnessVal.textContent = `${els.paintHardness.value}%`;
        D.updateFill(els.paintHardness);
      });
      els.bucketTolerance.addEventListener('input', () => {
        tolerance = Number(els.bucketTolerance.value);
        els.bucketToleranceVal.textContent = String(tolerance);
        D.updateFill(els.bucketTolerance);
      });
      els.lockAlpha.addEventListener('change', () => { lockAlpha = els.lockAlpha.checked; });
      els.brushPresets.addEventListener('click', (e) => {
        const b = e.target.closest('.brush-preset'); if (!b) return;
        brushPreset = b.dataset.preset;
        const preset = D.BRUSH_PRESETS[brushPreset];
        if (preset && els.paintFlow) {
          flow = preset.flow;
          els.paintFlow.value = Math.round(flow * 100);
          els.paintFlowVal.textContent = `${Math.round(flow * 100)}%`;
          D.updateFill(els.paintFlow);
        }
        [...els.brushPresets.children].forEach((x) => x.classList.toggle('active', x === b));
      });
      if (els.paintFlow) els.paintFlow.addEventListener('input', () => {
        flow = Number(els.paintFlow.value) / 100;
        els.paintFlowVal.textContent = `${els.paintFlow.value}%`;
        D.updateFill(els.paintFlow);
      });
      if (els.paintSmooth) els.paintSmooth.addEventListener('input', () => {
        smooth = Number(els.paintSmooth.value);
        els.paintSmoothVal.textContent = String(smooth);
        D.updateFill(els.paintSmooth);
      });
      els.fillModes.addEventListener('click', (e) => {
        const b = e.target.closest('.fill-mode'); if (!b) return;
        fillMode = b.dataset.mode;
        [...els.fillModes.children].forEach((x) => x.classList.toggle('active', x === b));
        syncActions();
      });
      setColor(color);
      els.canvas.addEventListener('pointerdown', down);
      layers.onChange(syncTools);
      D.updateFill(els.paintSize);
      D.updateFill(els.paintHardness);
      D.updateFill(els.bucketTolerance);
      syncTools();
    }

    return {
      bind, syncTools, stop: () => setTool('none'), setTool, currentTool: () => tool,
      setColor, setSize, setBrush: (name) => {
        if (!D.BRUSH_PRESETS[name]) return;
        brushPreset = name;
        flow = D.BRUSH_PRESETS[name].flow;
        if (els.paintFlow) { els.paintFlow.value = Math.round(flow * 100); els.paintFlowVal.textContent = `${Math.round(flow * 100)}%`; }
        [...els.brushPresets.children].forEach((x) => x.classList.toggle('active', x.dataset.preset === name));
      },
      setFlow: (v) => { flow = D.clamp(Number(v), 0.01, 1); if (els.paintFlow) { els.paintFlow.value = Math.round(flow * 100); els.paintFlowVal.textContent = `${Math.round(flow * 100)}%`; } },
      setHardness: (v) => { hardness = D.clamp(Number(v), 0.02, 1); els.paintHardness.value = Math.round(hardness * 100); els.paintHardnessVal.textContent = `${Math.round(hardness * 100)}%`; },
      setFillMode: (m) => { if (['solid', 'linear', 'radial'].includes(m)) { fillMode = m; syncActions(); } },
      setFillType: (t) => { if (t === 'layer' || t === 'bucket') { fillType = t; syncTools(); } },
      setTolerance: (v) => { tolerance = D.clamp(Number(v), 0, 100); els.bucketTolerance.value = tolerance; els.bucketToleranceVal.textContent = String(tolerance); },
      getBrushType: () => brushType,
      getSettings: () => ({ tool, color, color2, size, hardness, brushPreset, brushType, flow, smooth, fillMode, fillType, tolerance, lockAlpha })
    };
  };
})();
