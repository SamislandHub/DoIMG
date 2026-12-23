/* AI 编程接口：window.DoIMG。
   所有绘图走与界面工具相同的图层/选区/蒙版/混合/历史/工程管线，坐标系统一为文档像素。
   典型用法：DoIMG.newDoc(800,600); DoIMG.rect(40,40,200,120,'#e74c3c',{newLayer:true});
             DoIMG.stroke([[100,100],[200,180]],{color:'#111',size:6}); DoIMG.exportPNG(); */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.installAPI = (ctx) => {
    const { els, state, renderer, layers, paint, vector, select, selection, extra,
      crop, transform, history, project, exporter, newdoc, tune, proFeatures, commit, onLoaded } = ctx;
    const E = D.Engine;

    function docSize() {
      if (!state.work) throw new Error('请先新建或打开文档');
      return { w: state.work.width, h: state.work.height };
    }

    function layerOf(ref) {
      if (!ref) return layers.activeLayer();
      if (typeof ref === 'number') {
        return state.layers.find((l) => l.id === ref) || state.layers[ref] || null;
      }
      if (typeof ref === 'object' && ref.id != null) return state.layers.find((l) => l.id === ref.id) || null;
      return state.layers.find((l) => l.name === ref || String(l.id) === String(ref)) || null;
    }

    function makeCanvas(w, h) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    }

    /* AI 接口直接构造的图层不经过 layers.makeLayer，这里补独立 id 段，
       否则多个文字/图片/像素层的 id 会都是 undefined，导致 selectLayer/setLayer 命中错层 */
    let apiIdSeq = 0;
    function nextLayerId() {
      let id;
      do {
        apiIdSeq += 1;
        id = 900000000 + (Date.now() % 90000000) * 10 + (apiIdSeq % 10);
      } while (state.layers.some((l) => l.id === id));
      return id;
    }

    /* 文档坐标 → 图层本地坐标（反向抵消偏移、旋转、缩放） */
    function toLocal(layer, x, y) {
      let lx = x - (layer.offsetX || 0), ly = y - (layer.offsetY || 0);
      const sx = layer.scaleX || 1, sy = layer.scaleY || 1;
      const w = layer.canvas.width * sx, h = layer.canvas.height * sy;
      if (layer.rotation) {
        const rad = (-layer.rotation * Math.PI) / 180;
        const cx = w / 2, cy = h / 2;
        const dx = lx - cx, dy = ly - cy;
        lx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
        ly = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
      }
      return { x: lx / sx, y: ly / sy };
    }

    /* 对称变换：在目标 ctx 上按 state.symmetry 重复执行 fn */
    function withSymmetry(ctx, fn) {
      fn();
      const cfg = state.symmetry;
      if (!cfg || !cfg.mode || cfg.mode === 'none') return;
      const { w, h } = docSize();
      const cx = w / 2, cy = h / 2;
      ctx.save();
      if (cfg.mode === 'mirror-x') {
        ctx.translate(2 * cx, 0); ctx.scale(-1, 1); fn();
      } else if (cfg.mode === 'mirror-y') {
        ctx.translate(0, 2 * cy); ctx.scale(1, -1); fn();
      } else if (cfg.mode === 'quad') {
        ctx.translate(2 * cx, 0); ctx.scale(-1, 1); fn(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.translate(0, 2 * cy); ctx.scale(1, -1); fn(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.translate(2 * cx, 2 * cy); ctx.scale(-1, -1); fn();
      } else if (cfg.mode === 'radial') {
        const n = D.clamp(Math.round(cfg.sectors || 6), 2, 24);
        for (let i = 1; i < n; i++) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.translate(cx, cy);
          ctx.rotate((i * Math.PI * 2) / n);
          ctx.translate(-cx, -cy);
          fn();
        }
      }
      ctx.restore();
    }

    /* 统一绘制事务：准备克隆画布、执行绘制、应用选区约束、刷新与提交历史 */
    function withDraw(fn, opts = {}) {
      const { w, h } = docSize();
      let layer = opts.layer ? layerOf(opts.layer) : layers.activeLayer();
      if (!layer) throw new Error('没有可用图层');
      if (layer.locked) throw new Error('图层已锁定，无法绘制');
      if (opts.newLayer) {
        layer = layers.addCustomLayer({
          name: opts.name || `AI 图层 ${state.layers.length}`,
          blend: opts.blend,
          opacity: opts.opacity
        }, false);
      }
      const before = E.prepareLayer(layer);
      const next = D.cloneCanvas(layer.canvas);
      layer.canvas = next;
      const ctx = next.getContext('2d');
      if (opts.globalAlpha != null) ctx.globalAlpha = D.clamp(opts.globalAlpha, 0, 1);
      if (opts.composite) ctx.globalCompositeOperation = opts.composite;
      const mapped = (x, y) => toLocal(layer, x, y);
      withSymmetry(ctx, () => fn(ctx, layer, mapped));
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      E.clipToSelection(state, layer, before);
      layers.syncPanel();
      renderer.render();
      if (opts.commit !== false) commit();
      return layer.id;
    }

    function colorStyle(ctx, style, w, h) {
      if (style == null) return paint.getSettings().color;
      if (typeof style === 'string') return style;
      return E.fillStyleFrom(ctx, style, w, h);
    }

    function pointsOf(input) {
      if (!Array.isArray(input)) return [];
      return input.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1], pressure: p[2] == null ? 1 : p[2] } : { x: p.x, y: p.y, pressure: p.pressure == null ? 1 : p.pressure }));
    }

    const api = {
      /* ---------- 状态与文档 ---------- */
      get state() { return state; },
      get layers() { return state.layers; },
      get selection() { return state.selection; },
      getInfo: () => ({
        name: state.name,
        width: state.work ? state.work.width : 0,
        height: state.work ? state.work.height : 0,
        layerCount: state.layers.length,
        activeLayerId: state.activeLayerId,
        hasSelection: E.hasSelection(state),
        symmetry: { ...state.symmetry },
        adjustments: { ...state.adjustments },
        preset: state.preset
      }),
      newDoc(width, height, background = 'white') {
        const w = D.clamp(Math.round(Number(width) || 800), 1, 8000);
        const h = D.clamp(Math.round(Number(height) || 600), 1, 8000);
        const canvas = makeCanvas(w, h);
        if (background !== 'transparent') {
          const c = canvas.getContext('2d');
          c.fillStyle = typeof background === 'string' ? background : '#ffffff';
          c.fillRect(0, 0, w, h);
        }
        crop.exit();
        if (transform) transform.close();
        if (paint) paint.stop();
        if (vector) vector.stop();
        if (select) select.stop();
        if (selection) selection.stop();
        if (extra) extra.stop();
        E.clearSelection(state);
        state.source = D.cloneCanvas(canvas);
        state.name = `画布-${w}×${h}`;
        layers.reset(canvas, '背景');
        state.adjustments = { ...D.DEFAULTS };
        state.preset = 'none';
        if (tune && tune.sync) tune.sync();
        if (onLoaded) onLoaded();
        renderer.render();
        return api.getInfo();
      },
      openImage(source, name = '图片') {
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const canvas = makeCanvas(img.naturalWidth, img.naturalHeight);
            canvas.getContext('2d').drawImage(img, 0, 0);
            crop.exit();
            state.source = D.cloneCanvas(canvas);
            layers.reset(canvas, name || '背景');
            state.adjustments = { ...D.DEFAULTS };
            state.preset = 'none';
            if (onLoaded) onLoaded();
            renderer.render();
            resolve(api.getInfo());
          };
          img.onerror = () => reject(new Error('图片解码失败'));
          img.src = typeof source === 'string' ? source : source.src || source.toDataURL('image/png');
        });
      },

      /* ---------- 图层 ---------- */
      listLayers: () => state.layers.map((l, i) => ({ index: i, id: l.id, name: l.name, type: l.type, visible: l.visible, opacity: l.opacity, blend: l.blend || 'source-over', hasMask: !!l.mask, isGroup: !!l.isGroup, groupId: l.groupId || null, locked: !!l.locked, offsetX: l.offsetX || 0, offsetY: l.offsetY || 0, width: l.canvas.width, height: l.canvas.height })),
      findLayer: (ref) => layerOf(ref),
      selectLayer(ref) {
        const layer = layerOf(ref);
        if (!layer) throw new Error(`找不到图层 ${ref}`);
        layers.select(layer.id);
        return layer.id;
      },
      addLayer(opts = {}) {
        docSize();
        const created = layers.addCustomLayer({
          name: opts.name,
          type: opts.type || 'raster',
          isGroup: !!opts.group,
          blend: opts.blend,
          opacity: opts.opacity,
          visible: opts.visible,
          groupId: opts.groupId,
          locked: opts.locked,
          mask: opts.mask
        });
        return created ? created.id : null;
      },
      removeLayer(ref) {
        const layer = layerOf(ref);
        if (!layer) return false;
        layers.remove(layer);
        return true;
      },
      duplicateLayer(ref) {
        const layer = layerOf(ref);
        if (!layer) throw new Error('找不到图层');
        layers.duplicate(layer);
        return layers.activeLayer().id;
      },
      setLayer(ref, props = {}) {
        const layer = layerOf(ref);
        if (!layer) throw new Error('找不到图层');
        const allowed = ['name', 'visible', 'opacity', 'blend', 'offsetX', 'offsetY', 'rotation', 'scaleX', 'scaleY', 'locked', 'groupId'];
        allowed.forEach((k) => {
          if (props[k] == null) return;
          if (k === 'opacity') layer[k] = D.clamp(Number(props[k]), 0, 1);
          else if (k === 'blend') layer[k] = D.BLEND_MODES.some((m) => m[0] === props[k]) ? props[k] : 'source-over';
          else layer[k] = props[k];
        });
        layers.syncPanel();
        renderer.render();
        commit();
        return layer.id;
      },
      reorderLayer(ref, index) {
        const layer = layerOf(ref);
        if (!layer) throw new Error('找不到图层');
        const from = state.layers.indexOf(layer);
        const to = D.clamp(Math.round(index), 0, state.layers.length - 1);
        if (from === to) return;
        state.layers.splice(from, 1);
        state.layers.splice(to, 0, layer);
        layers.syncPanel();
        renderer.render();
        commit();
      },
      addMask(ref, mode = 'white') {
        const layer = layerOf(ref);
        if (!layer) throw new Error('找不到图层');
        E.createMask(layer, mode, state);
        layers.syncPanel();
        renderer.render();
        commit();
        return true;
      },
      removeMask(ref) {
        const layer = layerOf(ref);
        if (!layer) return false;
        E.removeMask(layer);
        layers.syncPanel();
        renderer.render();
        commit();
        return true;
      },

      /* ---------- 绘制原语（文档坐标） ---------- */
      stroke(points, opts = {}) {
        const pts = pointsOf(points);
        if (pts.length < 1) return null;
        const cfg = paint.getSettings();
        const size = opts.size == null ? cfg.size : Number(opts.size);
        const radius = Math.max(0.5, size / 2);
        return withDraw((ctx, layer, mapped) => {
          const local = pts.map((p) => {
            const q = mapped(p.x, p.y);
            return { x: q.x, y: q.y, pressure: p.pressure };
          });
          E.strokePoints(ctx, local, {
            preset: opts.brush || cfg.brushPreset,
            radius,
            hardness: opts.hardness == null ? cfg.hardness : opts.hardness,
            flow: opts.flow == null ? cfg.flow : opts.flow,
            color: opts.color || cfg.color,
            erase: !!opts.erase,
            composite: opts.composite,
            smooth: opts.smooth == null ? 1 : opts.smooth,
            symmetry: opts.symmetry === false ? { mode: 'none' } : state.symmetry,
            center: mapped(docSize().w / 2, docSize().h / 2)
          });
        }, opts);
      },
      line(x1, y1, x2, y2, opts = {}) {
        return api.stroke([[x1, y1], [x2, y2]], { brush: 'marker', flow: 1, hardness: 1, smooth: 0, ...opts });
      },
      bezier(commands, opts = {}) {
        const pts = [];
        let cur = { x: 0, y: 0 };
        (commands || []).forEach((c) => {
          const op = String(c[0]).toUpperCase();
          if (op === 'M') { cur = { x: c[1], y: c[2] }; pts.push(cur); }
          else if (op === 'L') { cur = { x: c[1], y: c[2] }; pts.push(cur); }
          else if (op === 'Q') {
            const p0 = cur, p1 = { x: c[1], y: c[2] }, p2 = { x: c[3], y: c[4] };
            for (let i = 1; i <= 16; i++) {
              const t = i / 16, mt = 1 - t;
              pts.push({ x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x, y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y });
            }
            cur = p2;
          } else if (op === 'C') {
            const p0 = cur, p1 = { x: c[1], y: c[2] }, p2 = { x: c[3], y: c[4] }, p3 = { x: c[5], y: c[6] };
            for (let i = 1; i <= 20; i++) {
              const t = i / 20, mt = 1 - t;
              pts.push({
                x: mt ** 3 * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t ** 3 * p3.x,
                y: mt ** 3 * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t ** 3 * p3.y
              });
            }
            cur = p3;
          }
        });
        return api.stroke(pts, opts);
      },
      fillPath(commands, style, opts = {}) {
        return withDraw((ctx, layer, mapped) => {
          const area = { w: layer.canvas.width, h: layer.canvas.height };
          const cmds = (commands || []).map((c) => {
            const op = String(c[0]).toUpperCase();
            if (op === 'Z') return ['Z'];
            if (op === 'C') {
              const a = mapped(c[1], c[2]), b = mapped(c[3], c[4]), d = mapped(c[5], c[6]);
              return ['C', a.x, a.y, b.x, b.y, d.x, d.y];
            }
            if (op === 'Q') {
              const a = mapped(c[1], c[2]), b = mapped(c[3], c[4]);
              return ['Q', a.x, a.y, b.x, b.y];
            }
            const p = mapped(c[1], c[2]);
            return [op, p.x, p.y];
          });
          E.tracePath(ctx, cmds);
          ctx.fillStyle = colorStyle(ctx, style, area.w, area.h);
          if (opts.rule === 'evenodd') ctx.fill('evenodd'); else ctx.fill();
          if (opts.stroke) {
            ctx.strokeStyle = colorStyle(ctx, opts.stroke, area.w, area.h);
            ctx.lineWidth = opts.strokeWidth || 2;
            ctx.lineJoin = opts.lineJoin || 'round';
            ctx.lineCap = opts.lineCap || 'round';
            ctx.stroke();
          }
          /* 纯色路径保留可编辑矢量数据，渐变路径仅作为栅格 */
          if (opts.vector !== false && typeof style === 'string') {
            layer.vector = {
              kind: 'path', commands, close: (commands || []).some((c) => String(c[0]).toUpperCase() === 'Z'),
              fill: style, stroke: typeof opts.stroke === 'string' ? opts.stroke : '#3a3f47',
              strokeWidth: opts.strokeWidth || 2, filled: true, stroked: !!opts.stroke
            };
          }
        }, opts);
      },
      rect(x, y, w, h, style, opts = {}) {
        const cmds = [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
        return api.fillPath(cmds, style == null ? '#111111' : style, opts);
      },
      ellipse(cx, cy, rx, ry, style, opts = {}) {
        return withDraw((ctx, layer, mapped) => {
          const c = mapped(cx, cy);
          const a = mapped(cx + rx, cy + ry);
          const rrx = Math.max(0.5, Math.abs(a.x - c.x));
          const rry = Math.max(0.5, Math.abs(a.y - c.y));
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, rrx, rry, opts.rotation || 0, 0, Math.PI * 2);
          ctx.fillStyle = colorStyle(ctx, style, layer.canvas.width, layer.canvas.height);
          ctx.fill();
          if (opts.stroke) {
            ctx.strokeStyle = colorStyle(ctx, opts.stroke, layer.canvas.width, layer.canvas.height);
            ctx.lineWidth = opts.strokeWidth || 2;
            ctx.stroke();
          }
          if (opts.vector !== false && typeof style === 'string' && !opts.rotation) {
            const k = 0.5522847498;
            layer.vector = {
              kind: 'ellipse', close: true,
              commands: [
                ['M', c.x, c.y - rry],
                ['C', c.x + rrx * k, c.y - rry, c.x + rrx, c.y - rry * k, c.x + rrx, c.y],
                ['C', c.x + rrx, c.y + rry * k, c.x + rrx * k, c.y + rry, c.x, c.y + rry],
                ['C', c.x - rrx * k, c.y + rry, c.x - rrx, c.y + rry * k, c.x - rrx, c.y],
                ['C', c.x - rrx, c.y - rry * k, c.x - rrx * k, c.y - rry, c.x, c.y - rry],
                ['Z']
              ],
              fill: style, stroke: typeof opts.stroke === 'string' ? opts.stroke : '#3a3f47',
              strokeWidth: opts.strokeWidth || 2, filled: true, stroked: !!opts.stroke
            };
          }
        }, opts);
      },
      polygon(points, style, opts = {}) {
        const pts = pointsOf(points);
        if (pts.length < 3) return null;
        const cmds = pts.map((p, i) => [i ? 'L' : 'M', p.x, p.y]).concat([['Z']]);
        return api.fillPath(cmds, style, opts);
      },
      roundRect(x, y, w, h, r, style, opts = {}) {
        const rad = Math.min(Math.abs(r), Math.abs(w) / 2, Math.abs(h) / 2);
        const k = rad * 0.5522847498;
        const cmds = [
          ['M', x + rad, y], ['L', x + w - rad, y],
          ['C', x + w - rad + k, y, x + w, y + rad - k, x + w, y + rad],
          ['L', x + w, y + h - rad],
          ['C', x + w, y + h - rad + k, x + w - rad + k, y + h, x + w - rad, y + h],
          ['L', x + rad, y + h],
          ['C', x + rad - k, y + h, x, y + h - rad + k, x, y + h - rad],
          ['L', x, y + rad],
          ['C', x, y + rad - k, x + rad - k, y, x + rad, y], ['Z']
        ];
        return api.fillPath(cmds, style, opts);
      },
      fillAll(style, opts = {}) {
        const { w, h } = docSize();
        return api.rect(0, 0, w, h, style, opts);
      },
      linearGradient(x0, y0, x1, y1, stops) {
        return { type: 'linear', x0, y0, x1, y1, stops: normalizeStops(stops) };
      },
      radialGradient(cx, cy, r, stops) {
        return { type: 'radial', cx, cy, r, stops: normalizeStops(stops) };
      },
      bucket(x, y, colorHex, tolerance = 20, opts = {}) {
        const target = withDraw((ctx, layer, mapped) => {
          const p = mapped(x, y);
          const px = Math.floor(p.x), py = Math.floor(p.y);
          const c = layer.canvas;
          if (px < 0 || py < 0 || px >= c.width || py >= c.height) return;
          const src = ctx.getImageData(0, 0, c.width, c.height);
          const d = src.data;
          const idx = (py * c.width + px) * 4;
          const seed = [d[idx], d[idx + 1], d[idx + 2], d[idx + 3]];
          const tol = Math.max(0, tolerance) * 3.5;
          const match = (i) => Math.abs(d[i] - seed[0]) + Math.abs(d[i + 1] - seed[1])
            + Math.abs(d[i + 2] - seed[2]) + Math.abs(d[i + 3] - seed[3]) * 0.5 <= tol;
          const out = ctx.createImageData(c.width, c.height);
          const od = out.data;
          const fill = E.parseColor(colorHex);
          const seen = new Uint8Array(c.width * c.height);
          const stack = [py * c.width + px];
          seen[py * c.width + px] = 1;
          while (stack.length) {
            const pos = stack.pop();
            const i = pos * 4;
            if (!match(i)) continue;
            od[i] = fill.r; od[i + 1] = fill.g; od[i + 2] = fill.b; od[i + 3] = Math.round((fill.a == null ? 1 : fill.a) * 255);
            const cx = pos % c.width, cy = (pos - cx) / c.width;
            if (cx > 0 && !seen[pos - 1]) { seen[pos - 1] = 1; stack.push(pos - 1); }
            if (cx < c.width - 1 && !seen[pos + 1]) { seen[pos + 1] = 1; stack.push(pos + 1); }
            if (cy > 0 && !seen[pos - c.width]) { seen[pos - c.width] = 1; stack.push(pos - c.width); }
            if (cy < c.height - 1 && !seen[pos + c.width]) { seen[pos + c.width] = 1; stack.push(pos + c.width); }
          }
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.putImageData(out, 0, 0);
        }, opts);
        return target;
      },
      text(content, opts = {}) {
        const cfg = paint.getSettings();
        const layer = D.createLayer('text', makeCanvas(1, 1), opts.name || String(content).slice(0, 12) || '文字', {
          id: nextLayerId(),
          text: String(content),
          fontSize: opts.size || opts.fontSize || 48,
          color: opts.color || cfg.color,
          fontFamily: opts.font || '"Microsoft YaHei", "PingFang SC", sans-serif',
          bold: !!opts.bold,
          italic: !!opts.italic,
          textAlign: opts.align || 'center',
          strokeColor: opts.strokeColor || '#3a2b1a',
          strokeWidth: opts.strokeWidth || 0,
          shadowColor: opts.shadowColor || '#000000',
          shadowBlur: opts.shadowBlur || 0,
          opacity: opts.opacity == null ? 1 : D.clamp(opts.opacity, 0, 1),
          blend: opts.blend || 'source-over'
        });
        layers.insert(layer);
        const created = layers.activeLayer();
        layers.updateText(created.id, {});
        if (opts.x == null && opts.y == null) {
          const { w, h } = docSize();
          created.offsetX = Math.round((w - created.canvas.width) / 2);
          created.offsetY = Math.round((h - created.canvas.height) / 2);
        } else {
          if (opts.x != null) created.offsetX = Math.round(opts.x);
          if (opts.y != null) created.offsetY = Math.round(opts.y);
        }
        if (opts.rotation != null) created.rotation = Number(opts.rotation);
        if (opts.scaleX != null) created.scaleX = Number(opts.scaleX);
        if (opts.scaleY != null) created.scaleY = Number(opts.scaleY);
        layers.syncPanel();
        renderer.render();
        commit();
        return created.id;
      },
      addImage(source, opts = {}) {
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const w = opts.width ? Math.round(opts.width) : img.naturalWidth;
            const h = opts.height ? Math.round(opts.height) : img.naturalHeight;
            const canvas = makeCanvas(w, h);
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            const layer = D.createLayer('image', canvas, opts.name || '图片', {
              id: nextLayerId(),
              blend: opts.blend || 'source-over',
              opacity: opts.opacity == null ? 1 : D.clamp(opts.opacity, 0, 1)
            });
            layers.addDrawnLayer(canvas, layer.name);
            const created = layers.activeLayer();
            Object.assign(created, { blend: layer.blend, opacity: layer.opacity });
            const { w: dw, h: dh } = docSize();
            created.offsetX = opts.x == null ? Math.round((dw - w) / 2) : Math.round(opts.x);
            created.offsetY = opts.y == null ? Math.round((dh - h) / 2) : Math.round(opts.y);
            layers.syncPanel();
            renderer.render();
            commit();
            resolve(created.id);
          };
          img.onerror = () => reject(new Error('图片解码失败'));
          img.src = typeof source === 'string' ? source : source.src || source.toDataURL('image/png');
        });
      },
      /* 逐像素写入图层：pixels = { width, height, data }，data 为 RGBA 字节数组或 base64 字符串 */
      setPixels(pixels, opts = {}) {
        if (!pixels || typeof pixels !== 'object') throw new Error('需要 { width, height, data }');
        const w = Math.round(Number(pixels.width) || 0);
        const h = Math.round(Number(pixels.height) || 0);
        if (w < 1 || h < 1 || w > 8000 || h > 8000) throw new Error('像素尺寸无效');
        let bytes;
        if (typeof pixels.data === 'string') {
          const bin = atob(pixels.data);
          bytes = new Uint8ClampedArray(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        } else if (pixels.data) {
          bytes = pixels.data instanceof Uint8ClampedArray
            ? pixels.data : new Uint8ClampedArray(pixels.data);
        }
        if (!bytes || bytes.length !== w * h * 4) throw new Error('像素数据长度必须为 width*height*4');
        const canvas = makeCanvas(w, h);
        canvas.getContext('2d').putImageData(new ImageData(bytes, w, h), 0, 0);
        const layer = D.createLayer('raster', canvas, opts.name || '像素图层', {
          id: nextLayerId(),
          blend: opts.blend || 'source-over',
          opacity: opts.opacity == null ? 1 : D.clamp(opts.opacity, 0, 1),
          locked: !!opts.locked
        });
        layers.addDrawnLayer(canvas, layer.name);
        const created = layers.activeLayer();
        Object.assign(created, {
          blend: layer.blend, opacity: layer.opacity, locked: layer.locked
        });
        if (opts.x == null && opts.y == null) {
          const { w: dw, h: dh } = docSize();
          created.offsetX = Math.round((dw - w) / 2);
          created.offsetY = Math.round((dh - h) / 2);
        } else {
          if (opts.x != null) created.offsetX = Math.round(opts.x);
          if (opts.y != null) created.offsetY = Math.round(opts.y);
        }
        layers.syncPanel();
        renderer.render();
        commit();
        return created.id;
      },
      smudge(x, y, opts = {}) {
        const r = opts.radius || 24;
        const strength = D.clamp(opts.strength == null ? 0.4 : opts.strength, 0.02, 1);
        const mode = opts.mode || 'blur';
        const pts = Array.isArray(opts.points) ? pointsOf(opts.points) : [{ x, y, pressure: 1 }];
        return withDraw((ctx, layer, mapped) => {
          const before = D.cloneCanvas(layer.canvas);
          pts.forEach((p, i) => {
            const cur = mapped(p.x, p.y);
            const prev = i > 0 ? mapped(pts[i - 1].x, pts[i - 1].y) : cur;
            const size = Math.ceil(r * 2 + 4);
            const px = Math.round(cur.x - size / 2), py = Math.round(cur.y - size / 2);
            const patch = makeCanvas(size, size);
            const pctx = patch.getContext('2d');
            if (mode === 'dodge' || mode === 'burn') {
              const g = pctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, r);
              g.addColorStop(0, mode === 'dodge' ? `rgba(255,250,235,${strength * 0.35})` : `rgba(45,30,20,${strength * 0.35})`);
              g.addColorStop(1, 'rgba(0,0,0,0)');
              pctx.fillStyle = g;
              pctx.fillRect(0, 0, size, size);
              ctx.save();
              ctx.globalCompositeOperation = mode === 'dodge' ? 'color-dodge' : 'multiply';
              ctx.drawImage(patch, px, py);
              ctx.restore();
              return;
            }
            pctx.drawImage(before, px, py, size, size, 0, 0, size, size);
            if (mode === 'blur' || mode === 'sharpen') {
              const tmp = makeCanvas(size, size);
              const tctx = tmp.getContext('2d');
              if ('filter' in tctx) tctx.filter = mode === 'blur' ? `blur(${Math.max(1, r * 0.25)}px)` : 'contrast(165%)';
              tctx.drawImage(patch, 0, 0);
              pctx.clearRect(0, 0, size, size);
              pctx.globalAlpha = strength;
              pctx.drawImage(tmp, 0, 0);
              pctx.globalAlpha = 1;
            } else if (mode === 'smudge' || mode === 'stamp') {
              const src = mode === 'stamp' ? (opts.origin || { x: cur.x - r, y: cur.y - r }) : { x: prev.x - r * 0.25, y: prev.y - r * 0.25 };
              pctx.clearRect(0, 0, size, size);
              pctx.globalAlpha = strength;
              pctx.drawImage(before, Math.round(src.x - size / 2), Math.round(src.y - size / 2), size, size, 0, 0, size, size);
              pctx.globalAlpha = 1;
            }
            const mask = makeCanvas(size, size);
            const mctx = mask.getContext('2d');
            const g = mctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, r);
            g.addColorStop(0, 'rgba(255,255,255,1)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            mctx.fillStyle = g;
            mctx.fillRect(0, 0, size, size);
            pctx.globalCompositeOperation = 'destination-in';
            pctx.drawImage(mask, 0, 0);
            ctx.drawImage(patch, px, py);
          });
        }, opts);
      },

      /* ---------- 选区、取色、工具参数 ---------- */
      selectRegion(opts = {}) {
        return E.buildSelection(state, opts);
      },
      deselect() { E.clearSelection(state); renderer.render(); if (selection) selection.draw(); },
      invertSelection() { if (state.selection) { E.invertSelection(state); renderer.render(); if (selection) selection.draw(); } },
      selectAll() { const { w, h } = docSize(); return E.buildSelection(state, { type: 'rect', x: 0, y: 0, w, h }); },
      feather(px) { E.setFeather(state, px); renderer.render(); if (selection) selection.draw(); },
      sample(x, y) { return E.sampleColor(state, x, y); },
      setColor(hex) { paint.setColor(hex); if (extra) extra.syncColors(hex); },
      setBrush(name) { paint.setBrush(name); },
      setFlow(v) { paint.setFlow(v); },
      setHardness(v) { paint.setHardness(v); },
      setSize(v) { paint.setSize(v); },
      setSymmetry(mode, sectors) { if (extra) extra.setSymmetry(mode, sectors); },
      setBlend(mode, ref) { return api.setLayer(ref || layers.activeLayer(), { blend: mode }); },
      setMask(mode = 'white', ref) { return api.addMask(ref || layers.activeLayer(), mode); },
      setAdjustments(adj = {}) {
        ['brightness', 'contrast', 'saturation', 'hue'].forEach((k) => {
          if (adj[k] != null) state.adjustments[k] = Number(adj[k]);
        });
        if (adj.preset != null) state.preset = adj.preset;
        if (tune && tune.sync) tune.sync();
        renderer.render();
        commit();
      },

      /* ---------- 历史、导出与工程 ---------- */
      undo() { history.undo(); },
      redo() { history.redo(); },
      historyInfo: () => history.info(),
      historyDescribe: () => history.describe(),
      jumpTo(index) { history.jump(index); },
      setReference(source, opacity = 0.35) {
        if (!source || !proFeatures) return false;
        if (typeof source === 'string' || source.tagName === 'IMG' || source.src) {
          return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              const c = makeCanvas(img.naturalWidth, img.naturalHeight);
              c.getContext('2d').drawImage(img, 0, 0);
              proFeatures.setReference(c, opacity);
              resolve(true);
            };
            img.onerror = () => resolve(false);
            img.src = typeof source === 'string' ? source : source.src;
          });
        }
        proFeatures.setReference(source, opacity);
        return true;
      },
      clearReference() { if (proFeatures) proFeatures.setReference(null); },
      redrawVector(overrides) { return proFeatures ? proFeatures.redrawVector(overrides) : false; },
      exportDataURL(format = 'png', quality = 0.92, background = 'transparent') {
        const off = makeCanvas(state.work.width, state.work.height);
        const ctx = off.getContext('2d');
        if (background && background !== 'transparent') { ctx.fillStyle = background; ctx.fillRect(0, 0, off.width, off.height); }
        D.renderDocument(ctx, state, off.width, off.height, { background: background && background !== 'transparent' ? background : null });
        const mime = format === 'jpeg' || format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
        return off.toDataURL(mime, quality);
      },
      exportPNG(name) {
        const url = api.exportDataURL('png');
        D.downloadBlob(D.dataUrlToBlob ? D.dataUrlToBlob(url) : (() => {
          const [head, body] = url.split(',');
          const mime = head.match(/:(.*?);/)[1];
          const bin = atob(body);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return new Blob([bytes], { type: mime });
        })(), `${name || state.name || 'image'}.png`);
        return url;
      },
      serializeProject() { return project.serialize(); },
      exportProject(name) { project.exportProject(name); },

      /* ---------- 批量命令 ---------- */
      run(commands) {
        if (!Array.isArray(commands)) throw new Error('commands 必须是数组');
        const results = [];
        commands.forEach((cmd) => {
          if (!cmd || typeof cmd.op !== 'string') throw new Error('每条命令需要 op 字段');
          const { op, args, ...named } = cmd;
          if (typeof api[op] !== 'function') throw new Error(`未知命令 ${op}`);
          results.push(Array.isArray(args) ? api[op](...args) : api[op](named));
        });
        return results;
      }
    };

    function normalizeStops(stops) {
      if (!Array.isArray(stops)) return [{ t: 0, color: '#111111' }, { t: 1, color: '#ffffff' }];
      return stops.map((s, i) => typeof s === 'string'
        ? { t: stops.length === 1 ? 0 : i / (stops.length - 1), color: s }
        : { t: s.t == null ? i / Math.max(1, stops.length - 1) : s.t, color: s.color });
    }

    window.DoIMG = api;
    return api;
  };
})();
