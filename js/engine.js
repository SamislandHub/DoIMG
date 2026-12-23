/* 绘图引擎：选区、蒙版、混合模式、图层组、笔刷、对称与路径原语。
   纯数据/画布操作，不直接绑定 DOM 事件；UI 工具与 AI 编程接口共用同一套实现。 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.BLEND_MODES = [
    ['source-over', '正常'], ['multiply', '正片叠底'], ['screen', '滤色'],
    ['overlay', '叠加'], ['darken', '变暗'], ['lighten', '变亮'],
    ['color-dodge', '颜色减淡'], ['color-burn', '颜色加深'],
    ['soft-light', '柔光'], ['hard-light', '强光'], ['difference', '差值'],
    ['exclusion', '排除'], ['hue', '色相'], ['saturation', '饱和度'],
    ['color', '颜色'], ['luminosity', '明度']
  ];

  D.BRUSH_PRESETS = Object.freeze({
    hard:      { label: '硬边',   hardness: 1.00, flow: 1.00, spacing: 0.25, scatter: 0,    texture: 'none',     sizeJitter: 0 },
    soft:      { label: '柔边',   hardness: 0.35, flow: 0.70, spacing: 0.20, scatter: 0,    texture: 'none',     sizeJitter: 0 },
    airbrush:  { label: '喷枪',   hardness: 0.15, flow: 0.22, spacing: 0.10, scatter: 0.55, texture: 'spray',    sizeJitter: 0.25 },
    pencil:    { label: '铅笔',   hardness: 0.95, flow: 0.85, spacing: 0.15, scatter: 0.12, texture: 'grain',    sizeJitter: 0.15 },
    chalk:     { label: '蜡笔',   hardness: 0.75, flow: 0.55, spacing: 0.22, scatter: 0.28, texture: 'grain',    sizeJitter: 0.35 },
    charcoal:  { label: '炭笔',   hardness: 0.55, flow: 0.45, spacing: 0.25, scatter: 0.35, texture: 'grain',    sizeJitter: 0.40 },
    watercolor:{ label: '水彩',   hardness: 0.20, flow: 0.28, spacing: 0.18, scatter: 0.18, texture: 'wash',     sizeJitter: 0.20 },
    marker:    { label: '马克笔', hardness: 0.90, flow: 0.50, spacing: 0.12, scatter: 0,    texture: 'none',     sizeJitter: 0 },
    spray:     { label: '喷溅',   hardness: 0.25, flow: 0.35, spacing: 0.30, scatter: 0.95, texture: 'spray',    sizeJitter: 0.60 }
  });

  D.BLEND_TOOLS = Object.freeze({
    none: '无', blur: '模糊', sharpen: '锐化', dodge: '减淡', burn: '加深',
    smudge: '涂抹', stamp: '图章'
  });

  const maskCache = new WeakMap();

  function hexRgb(hex) {
    const v = String(hex || '#000000').replace('#', '');
    const n = v.length === 3 ? v.split('').map((c) => c + c).join('') : v;
    const num = parseInt(n, 16);
    if (!Number.isFinite(num)) return { r: 0, g: 0, b: 0 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgbToHex(r, g, b) {
    const h = (n) => Math.round(D.clamp(n, 0, 255)).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function rgba(hex, a) {
    const c = hexRgb(hex);
    return `rgba(${c.r},${c.g},${c.b},${D.clamp(a, 0, 1)})`;
  }

  function parseColor(value) {
    if (typeof value !== 'string') return { r: 0, g: 0, b: 0, a: 1 };
    if (value[0] === '#') return { ...hexRgb(value), a: 1 };
    const m = value.match(/rgba?\(([^)]+)\)/i);
    if (!m) return { ...hexRgb(value), a: 1 };
    const p = m[1].split(',').map((s) => parseFloat(s));
    return { r: p[0] || 0, g: p[1] || 0, b: p[2] || 0, a: p[3] == null ? 1 : p[3] };
  }

  function colorToString(c, a) {
    const alpha = a == null ? c.a : a;
    if (alpha >= 1) return rgbToHex(c.r, c.g, c.b);
    return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${D.clamp(alpha, 0, 1)})`;
  }

  /* 颜色序列插值：stops = [{t:0..1, color:'#..'}] */
  function colorAt(stops, t) {
    const arr = (stops || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0));
    if (!arr.length) return '#000000';
    const x = D.clamp(t, 0, 1);
    if (x <= (arr[0].t || 0)) return arr[0].color;
    for (let i = 1; i < arr.length; i++) {
      const p = arr[i - 1], n = arr[i];
      if (x <= (n.t == null ? 1 : n.t)) {
        const span = Math.max(1e-6, (n.t == null ? 1 : n.t) - (p.t || 0));
        const k = D.clamp((x - (p.t || 0)) / span, 0, 1);
        const a = parseColor(p.color), b = parseColor(n.color);
        return colorToString({
          r: a.r + (b.r - a.r) * k,
          g: a.g + (b.g - a.g) * k,
          b: a.b + (b.b - a.b) * k,
          a: a.a + (b.a - a.a) * k
        });
      }
    }
    return arr[arr.length - 1].color;
  }

  /* 图层蒙版合成缓存：mask 或画布变化后自动失效 */
  function composeLayer(layer) {
    if (!layer || !layer.mask) return layer ? layer.canvas : null;
    const mv = layer.maskVersion || 0;
    const hit = maskCache.get(layer.canvas);
    if (hit && hit.mv === mv && hit.w === layer.canvas.width && hit.h === layer.canvas.height) return hit.out;
    const out = document.createElement('canvas');
    out.width = layer.canvas.width;
    out.height = layer.canvas.height;
    const ctx = out.getContext('2d');
    ctx.drawImage(layer.canvas, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(layer.mask, 0, 0, out.width, out.height);
    ctx.globalCompositeOperation = 'source-over';
    maskCache.set(layer.canvas, { mv, w: out.width, h: out.height, out });
    return out;
  }

  /* 按数组顺序展开图层组：组本身不绘制，只把可见性/不透明度传递子层 */
  function flattenLayerOrder(layers) {
    const list = layers || [];
    const groups = new Map();
    list.forEach((l) => { if (l.isGroup) groups.set(l.id, l); });
    const result = [];
    const emittedGroups = new Set();
    function childrenOf(groupId) { return list.filter((l) => !l.isGroup && l.groupId === groupId); }
    list.forEach((l) => {
      if (l.isGroup) {
        if (emittedGroups.has(l.id)) return;
        emittedGroups.add(l.id);
        if (!l.visible || l.opacity <= 0) return;
        childrenOf(l.id).forEach((c) => result.push({ layer: c, groupOpacity: l.opacity, groupBlend: l.blend || 'source-over' }));
        return;
      }
      if (l.groupId && groups.has(l.groupId)) return;
      result.push({ layer: l, groupOpacity: 1, groupBlend: 'source-over' });
    });
    return result;
  }

  /* 选区遮罩：文档尺寸的 alpha 画布，羽化用 blur 柔化边界 */
  function selectionMask(state) {
    const sel = state && state.selection;
    if (!sel || !sel.mask) return null;
    const feather = Math.max(0, Number(sel.feather) || 0);
    if (!feather) return sel.mask;
    const key = `${feather}:${sel.version || 0}`;
    if (sel._featherKey === key && sel._featherCanvas) return sel._featherCanvas;
    const out = document.createElement('canvas');
    out.width = sel.mask.width;
    out.height = sel.mask.height;
    const ctx = out.getContext('2d');
    if ('filter' in ctx) {
      ctx.filter = `blur(${feather}px)`;
      ctx.drawImage(sel.mask, 0, 0);
      ctx.filter = 'none';
    } else {
      ctx.drawImage(sel.mask, 0, 0);
    }
    sel._featherKey = key;
    sel._featherCanvas = out;
    return out;
  }

  function hasSelection(state) {
    return !!(state && state.selection && state.selection.mask);
  }

  function baseSize(state) {
    if (state && state.work) return { w: state.work.width, h: state.work.height };
    return { w: 1, h: 1 };
  }

  /* 生成选区外遮罩（文档尺寸：选区外 255，选区内 0） */
  function outsideMask(state) {
    const { w, h } = baseSize(state);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    const sel = selectionMask(state);
    if (sel) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.drawImage(sel, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
    return out;
  }

  /* 把选区映射到图层本地坐标（抵消偏移/旋转/缩放），返回图层本地尺寸的选区遮罩 */
  function layerSelectionMask(state, layer) {
    const sel = selectionMask(state);
    if (!sel || !layer) return null;
    const out = document.createElement('canvas');
    out.width = layer.canvas.width;
    out.height = layer.canvas.height;
    const ctx = out.getContext('2d');
    const sx = layer.scaleX || 1, sy = layer.scaleY || 1;
    const w = out.width * sx, h = out.height * sy;
    ctx.save();
    if (layer.rotation) {
      ctx.translate(w / 2, h / 2);
      ctx.rotate((-layer.rotation * Math.PI) / 180);
      ctx.translate(-w / 2, -h / 2);
    }
    ctx.scale(sx, sy);
    ctx.drawImage(sel, -(layer.offsetX || 0), -(layer.offsetY || 0));
    ctx.restore();
    return out;
  }

  /* 绘制收尾时：选区内保留本次绘制，选区外恢复为 before 快照，从而约束所有绘制/擦除/填充工具 */
  function clipToSelection(state, layer, before) {
    if (!hasSelection(state) || !layer || !before || before === layer.canvas) return;
    const localMask = layerSelectionMask(state, layer);
    if (!localMask) return;
    const w = layer.canvas.width, h = layer.canvas.height;
    /* 选区内：本次绘制结果 ∩ 选区遮罩 */
    const inside = document.createElement('canvas');
    inside.width = w; inside.height = h;
    const ictx = inside.getContext('2d');
    ictx.drawImage(layer.canvas, 0, 0);
    ictx.globalCompositeOperation = 'destination-in';
    ictx.drawImage(localMask, 0, 0);
    /* 选区外：before 快照 − 选区遮罩 */
    const outside = document.createElement('canvas');
    outside.width = w; outside.height = h;
    const octx = outside.getContext('2d');
    octx.drawImage(before, 0, 0);
    octx.globalCompositeOperation = 'destination-out';
    octx.drawImage(localMask, 0, 0);
    /* 合并写回：两份结果都已按蒙版预乘，用 lighter 相加才等于 before*(1-m)+next*m，
       用 source-over 会得到 m+(1-m)²，羽化带内 alpha 不足 1，出现半透明暗环 */
    const ctx = layer.canvas.getContext('2d');
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(outside, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(inside, 0, 0);
    ctx.restore();
    layer.maskVersion = (layer.maskVersion || 0) + 1;
  }

  /* 用上一次历史快照约束本次被修改的图层；不改动历史栈本身 */
  function enforceSelection(state, prevEntry) {
    if (!hasSelection(state) || !prevEntry || !Array.isArray(prevEntry.layers)) return;
    const prevById = new Map(prevEntry.layers.map((l) => [l.id, l]));
    state.layers.forEach((layer) => {
      const prev = prevById.get(layer.id);
      if (prev && prev.canvas && prev.canvas !== layer.canvas) clipToSelection(state, layer, prev.canvas);
    });
  }

  /* 蒙版操作：white 全显、black 全隐、selection 由当前选区生成、invert 取反 */
  function createMask(layer, mode, state) {
    const c = document.createElement('canvas');
    c.width = layer.canvas.width;
    c.height = layer.canvas.height;
    const ctx = c.getContext('2d');
    ctx.fillStyle = mode === 'black' ? '#000000' : '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    if ((mode === 'selection' || mode === 'invert') && state) {
      const local = layerSelectionMask(state, layer);
      if (local) {
        if (mode === 'invert') {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.drawImage(local, 0, 0);
        } else {
          ctx.globalCompositeOperation = 'source-over';
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.drawImage(local, 0, 0);
        }
      }
    }
    layer.mask = c;
    layer.maskVersion = (layer.maskVersion || 0) + 1;
    return c;
  }

  function removeMask(layer) {
    if (!layer) return;
    layer.mask = null;
    layer.maskVersion = (layer.maskVersion || 0) + 1;
  }

  /* 生成选区：rect / ellipse / lasso / magic（魔棒按颜色容差连通填充） */
  function buildSelection(state, opts = {}) {
    const { w, h } = baseSize(state);
    const type = opts.type || 'rect';
    let mask = document.createElement('canvas');
    mask.width = w; mask.height = h;
    const ctx = mask.getContext('2d');
    ctx.fillStyle = '#ffffff';
    if (type === 'rect') {
      const x = Math.round(opts.x || 0), y = Math.round(opts.y || 0);
      const rw = Math.max(1, Math.round(opts.w || 1)), rh = Math.max(1, Math.round(opts.h || 1));
      ctx.fillRect(x, y, rw, rh);
    } else if (type === 'ellipse') {
      const cx = (opts.x || 0) + (opts.w || 1) / 2;
      const cy = (opts.y || 0) + (opts.h || 1) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(0.5, Math.abs(opts.w || 1) / 2), Math.max(0.5, Math.abs(opts.h || 1) / 2), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'lasso' || type === 'polygon') {
      const pts = opts.points || [];
      if (pts.length >= 3) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fill();
      }
    } else if (type === 'magic') {
      const source = opts.canvas || D.compositeDocument(state);
      if (source) magicMask(source, opts.x || 0, opts.y || 0, opts.tolerance == null ? 30 : opts.tolerance, opts.contiguous !== false, ctx);
    }
    state.selection = {
      type, mask, feather: opts.feather == null ? (state.selection ? state.selection.feather : 0) : opts.feather,
      points: opts.points || null, version: (state.selection ? state.selection.version || 0 : 0) + 1
    };
    return state.selection;
  }

  /* 魔棒：按 RGB 距离容差做可选连通区域泛洪 */
  function magicMask(canvas, x, y, tolerance, contiguous, ctx) {
    const sx = Math.floor(x), sy = Math.floor(y);
    if (sx < 0 || sy < 0 || sx >= canvas.width || sy >= canvas.height) return;
    const w = canvas.width, h = canvas.height;
    let data;
    try { data = canvas.getContext('2d').getImageData(0, 0, w, h).data; } catch { return; }
    const idx = (sy * w + sx) * 4;
    const seed = [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
    const tol = Math.max(0, tolerance) * 3.5;
    const hit = (i) => {
      const dr = data[i] - seed[0], dg = data[i + 1] - seed[1], db = data[i + 2] - seed[2], da = data[i + 3] - seed[3];
      return Math.abs(dr) + Math.abs(dg) + Math.abs(db) + Math.abs(da) * 0.5 <= tol;
    };
    const out = ctx.createImageData(w, h);
    const od = out.data;
    if (!contiguous) {
      for (let i = 0; i < w * h; i++) {
        if (hit(i * 4)) { od[i * 4] = 255; od[i * 4 + 1] = 255; od[i * 4 + 2] = 255; od[i * 4 + 3] = 255; }
      }
      ctx.putImageData(out, 0, 0);
      return;
    }
    const seen = new Uint8Array(w * h);
    const stack = [sy * w + sx];
    seen[sy * w + sx] = 1;
    while (stack.length) {
      const p = stack.pop();
      const i = p * 4;
      if (!hit(i)) continue;
      od[i] = 255; od[i + 1] = 255; od[i + 2] = 255; od[i + 3] = 255;
      const px = p % w, py = (p - px) / w;
      if (px > 0 && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
      if (px < w - 1 && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
      if (py > 0 && !seen[p - w]) { seen[p - w] = 1; stack.push(p - w); }
      if (py < h - 1 && !seen[p + w]) { seen[p + w] = 1; stack.push(p + w); }
    }
    ctx.putImageData(out, 0, 0);
  }

  function invertSelection(state) {
    const sel = state.selection;
    if (!sel || !sel.mask) return buildSelection(state, { type: 'rect', x: 0, y: 0, w: 1, h: 1, feather: 0 });
    const { w, h } = baseSize(state);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(selectionMask(state) || sel.mask, 0, 0);
    sel.mask = out;
    sel.version = (sel.version || 0) + 1;
    return sel;
  }

  function clearSelection(state) {
    state.selection = null;
  }

  function selectAll(state) {
    const { w, h } = baseSize(state);
    return buildSelection(state, { type: 'rect', x: 0, y: 0, w, h, feather: 0 });
  }

  function setFeather(state, px) {
    if (!state.selection) return;
    state.selection.feather = Math.max(0, Number(px) || 0);
    state.selection.version = (state.selection.version || 0) + 1;
  }

  /* 合成文档的可见像素（不含选区/控制框），供吸管与魔棒取色 */
  function compositeDocument(state) {
    if (!state.work) return null;
    const out = document.createElement('canvas');
    out.width = state.work.width;
    out.height = state.work.height;
    const ctx = out.getContext('2d');
    D.drawLayers(ctx, state, out.width, out.height);
    return out;
  }

  function sampleColor(state, x, y) {
    const doc = compositeDocument(state);
    if (!doc) return null;
    const px = Math.floor(x), py = Math.floor(y);
    if (px < 0 || py < 0 || px >= doc.width || py >= doc.height) return null;
    const d = doc.getContext('2d').getImageData(px, py, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3], hex: rgbToHex(d[0], d[1], d[2]), alpha: d[3] / 255 };
  }

  /* 笔迹平滑：Chaikin 迭代，保留首尾 */
  function smoothPoints(points, iterations = 2) {
    let pts = (points || []).map((p) => ({ x: p.x, y: p.y, pressure: p.pressure == null ? 1 : p.pressure }));
    if (pts.length < 3) return pts;
    const n = D.clamp(Math.round(iterations), 0, 4);
    for (let k = 0; k < n; k++) {
      const next = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25, pressure: a.pressure * 0.75 + b.pressure * 0.25 });
        next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75, pressure: a.pressure * 0.25 + b.pressure * 0.75 });
      }
      next.push(pts[pts.length - 1]);
      pts = next;
    }
    return pts;
  }

  /* 对称点生成：mirror-x / mirror-y / quad / radial(N) */
  function symmetryVariants(point, cfg, center) {
    const out = [point];
    if (!cfg || !cfg.mode || cfg.mode === 'none') return out;
    const cx = center ? center.x : 0, cy = center ? center.y : 0;
    const dx = point.x - cx, dy = point.y - cy;
    if (cfg.mode === 'mirror-x') out.push({ ...point, x: 2 * cx - point.x });
    else if (cfg.mode === 'mirror-y') out.push({ ...point, y: 2 * cy - point.y });
    else if (cfg.mode === 'quad') {
      out.push({ ...point, x: 2 * cx - point.x });
      out.push({ ...point, y: 2 * cy - point.y });
      out.push({ ...point, x: 2 * cx - point.x, y: 2 * cy - point.y });
    } else if (cfg.mode === 'radial') {
      const n = D.clamp(Math.round(cfg.sectors || 6), 2, 24);
      for (let i = 1; i < n; i++) {
        const a = (i * Math.PI * 2) / n;
        const cos = Math.cos(a), sin = Math.sin(a);
        out.push({ ...point, x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos });
      }
    }
    return out;
  }

  /* 单次笔刷盖章：支持预设纹理、流量、硬度和颗粒 */
  function stampBrush(ctx, x, y, opts = {}) {
    const preset = D.BRUSH_PRESETS[opts.preset] || D.BRUSH_PRESETS.hard;
    const radius = Math.max(0.5, opts.radius || 8);
    const hardness = D.clamp(opts.hardness == null ? preset.hardness : opts.hardness, 0.02, 1);
    const flow = D.clamp(opts.flow == null ? preset.flow : opts.flow, 0.01, 1);
    const pressure = opts.pressure == null ? 1 : opts.pressure;
    const color = opts.color || '#111111';
    const erase = !!opts.erase;
    const c = hexRgb(color);
    const alpha = flow * pressure * (opts.opacity == null ? 1 : opts.opacity);

    ctx.save();
    if (erase) ctx.globalCompositeOperation = 'destination-out';
    else ctx.globalCompositeOperation = opts.composite || 'source-over';

    if (preset.texture === 'spray') {
      const count = Math.max(6, Math.round(radius * 1.5));
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * radius;
        const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr;
        const pr = Math.max(0.6, radius * (0.08 + Math.random() * 0.20));
        ctx.fillStyle = erase ? `rgba(0,0,0,${alpha * 0.55})` : `rgba(${c.r},${c.g},${c.b},${alpha * 0.55})`;
        ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      return;
    }

    const inner = D.clamp(hardness, 0.02, 0.98);
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    const tint = erase ? '0,0,0' : `${c.r},${c.g},${c.b}`;
    g.addColorStop(0, `rgba(${tint},${alpha})`);
    g.addColorStop(inner, `rgba(${tint},${alpha})`);
    g.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();

    if (preset.texture === 'grain' || preset.texture === 'wash') {
      const grain = preset.texture === 'wash' ? 0.35 : 0.55;
      const count = Math.max(4, Math.round(radius * 1.2));
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * radius * 0.9;
        const pr = Math.max(0.5, radius * (preset.texture === 'wash' ? 0.16 : 0.07));
        ctx.globalCompositeOperation = preset.texture === 'wash' && !erase ? 'destination-out' : (erase ? 'destination-out' : 'source-over');
        ctx.fillStyle = `rgba(0,0,0,${alpha * grain * (1 - rr / radius)})`;
        if (preset.texture === 'wash' && !erase) {
          /* 水彩颗粒：在已着色区域轻微挖空，形成纸纹 */
          ctx.fillStyle = `rgba(0,0,0,${alpha * 0.12})`;
        }
        ctx.beginPath();
        ctx.arc(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /* 沿折线连续盖章，支持对称与笔迹平滑 */
  function strokePoints(ctx, points, opts = {}) {
    const pts = smoothPoints(points, opts.smooth == null ? 1 : opts.smooth);
    if (!pts.length) return;
    const preset = D.BRUSH_PRESETS[opts.preset] || D.BRUSH_PRESETS.hard;
    const radius = opts.radius || 8;
    const spacing = D.clamp(opts.spacing == null ? preset.spacing : opts.spacing, 0.02, 1);
    const scatter = opts.scatter == null ? preset.scatter : opts.scatter;
    const sizeJitter = opts.sizeJitter == null ? preset.sizeJitter : opts.sizeJitter;
    const center = opts.center || { x: 0, y: 0 };
    const stamp = (p) => {
      const variants = symmetryVariants(p, opts.symmetry, center);
      variants.forEach((v) => {
        const sx = scatter ? v.x + (Math.random() - 0.5) * radius * scatter * 2 : v.x;
        const sy = scatter ? v.y + (Math.random() - 0.5) * radius * scatter * 2 : v.y;
        const jr = sizeJitter ? radius * (1 + (Math.random() - 0.5) * sizeJitter * 2) : radius;
        stampBrush(ctx, sx, sy, { ...opts, radius: Math.max(0.5, jr), pressure: v.pressure == null ? 1 : v.pressure });
      });
    };
    stamp(pts[0]);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const step = Math.max(0.8, radius * spacing);
      const n = Math.max(1, Math.ceil(dist / step));
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        stamp({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, pressure: (a.pressure || 1) + ((b.pressure || 1) - (a.pressure || 1)) * t });
      }
    }
  }

  /* 通用路径绘制：commands 支持 ['M',x,y], ['L',x,y], ['C',x1,y1,x2,y2,x,y], ['Q',x1,y1,x,y], ['Z'] */
  function tracePath(ctx, commands) {
    ctx.beginPath();
    (commands || []).forEach((cmd) => {
      const op = String(cmd[0]).toUpperCase();
      if (op === 'M') ctx.moveTo(cmd[1], cmd[2]);
      else if (op === 'L') ctx.lineTo(cmd[1], cmd[2]);
      else if (op === 'C') ctx.bezierCurveTo(cmd[1], cmd[2], cmd[3], cmd[4], cmd[5], cmd[6]);
      else if (op === 'Q') ctx.quadraticCurveTo(cmd[1], cmd[2], cmd[3], cmd[4]);
      else if (op === 'Z') ctx.closePath();
    });
  }

  function fillStyleFrom(ctx, style, w, h) {
    if (!style || typeof style === 'string') return style || '#111111';
    if (style.type === 'linear') {
      const g = ctx.createLinearGradient(
        style.x0 == null ? 0 : style.x0, style.y0 == null ? 0 : style.y0,
        style.x1 == null ? w : style.x1, style.y1 == null ? h : style.y1
      );
      (style.stops || []).forEach((s) => g.addColorStop(D.clamp(s.t, 0, 1), s.color));
      return g;
    }
    if (style.type === 'radial') {
      const cx = style.cx == null ? w / 2 : style.cx;
      const cy = style.cy == null ? h / 2 : style.cy;
      const r = style.r == null ? Math.max(w, h) / 2 : style.r;
      const g = ctx.createRadialGradient(cx, cy, style.r0 || 0, cx, cy, Math.max(1, r));
      (style.stops || []).forEach((s) => g.addColorStop(D.clamp(s.t, 0, 1), s.color));
      return g;
    }
    return '#111111';
  }

  /* 绘制备份：所有 AI/UI 绘制前调用，便于统一做选区裁剪与历史提交 */
  function prepareLayer(layer) {
    return layer ? D.cloneCanvas(layer.canvas) : null;
  }

  D.Engine = {
    hexRgb, rgbToHex, rgba, parseColor, colorToString, colorAt,
    composeLayer, flattenLayerOrder,
    selectionMask, outsideMask, layerSelectionMask, hasSelection,
    clipToSelection, enforceSelection, createMask, removeMask,
    buildSelection, invertSelection, clearSelection, selectAll, setFeather,
    compositeDocument, sampleColor,
    smoothPoints, symmetryVariants, stampBrush, strokePoints,
    tracePath, fillStyleFrom, prepareLayer
  };
})();
