/* 图层组件：图层数据、合成、增删排序、文档级变换与面板交互 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createLayers = ({ els, state, renderer, onCommit = () => {} }) => {
    let idSeq = 0;
    let nameSeq = 1;
    let syncedLayerId = null;
    let forcePanelSync = false;
    const changeListeners = new Set();

    function notifyChange() {
      const layer = active();
      changeListeners.forEach((listener) => listener(layer));
    }

    function onChange(listener) {
      changeListeners.add(listener);
    }

    function active() {
      return state.layers.find((layer) => layer.id === state.activeLayerId) || null;
    }

    function makeCanvas(width, height) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    }

    function makeLayer(canvas, name, isBase = false, type = 'raster', options = {}) {
      /* 所有图层都由 D.createLayer 工厂生成：基类 Layer 提供统一数据，子类按用途扩展 */
      const kind = isBase ? 'base' : (options.shape ? 'shape' : type);
      return D.createLayer(kind, canvas, name, { ...options, id: ++idSeq, isBase });
    }

    /* 文字/矩形/图片图层被像素操作破坏语义后，统一转为基类扩展的 RasterLayer */
    function rasterizeLayer(layer) {
      if (!layer || layer.type === 'raster') return;
      layer.type = 'raster';
      layer.shape = null;
      if (D.RasterLayer) Object.setPrototypeOf(layer, D.RasterLayer.prototype);
    }

    /* 文档尺寸始终由背景层决定，与当前选中图层无关 */
    function syncWork() {
      const base = state.layers[0] || null;
      state.work = base ? base.canvas : null;
      const current = active();
      if (!current) {
        const last = state.layers[state.layers.length - 1];
        state.activeLayerId = last ? last.id : null;
      }
    }

    /* 载入图片或新建画布：重建为单一背景图层 */
    function reset(canvas, name = '背景') {
      /* idSeq 全局单调递增，不在此回退，避免撤销/导入后产生重复 ID */
      nameSeq = 1;
      const layer = makeLayer(canvas, name, true, 'base');
      state.layers = [layer];
      state.activeLayerId = layer.id;
      state.work = canvas;
      syncPanel();
    }

    /* 最底层固定为背景层；画布尺寸以最顶层图层为准 */
    function baseLayer() {
      return state.layers[0] || null;
    }

    function insert(layer, commit = true) {
      const index = state.layers.findIndex((item) => item.id === state.activeLayerId);
      state.layers.splice(index + 1, 0, layer);
      state.activeLayerId = layer.id;
      syncWork();
      syncPanel();
      renderer.render();
      if (commit) onCommit();
    }

    function addLayer() {
      const base = baseLayer();
      if (!base) return;
      const canvas = makeCanvas(base.canvas.width, base.canvas.height);
      insert(makeLayer(canvas, `图层 ${++nameSeq}`));
    }

    /* 外部绘图工具（钢笔/形状等）插入一个已绘制好的画布作为新图层 */
    function addDrawnLayer(canvas, name) {
      insert(makeLayer(canvas, name || `图层 ${++nameSeq}`));
    }

    /* 带元数据创建图层（供图层组、蒙版与 AI 接口使用） */
    function addCustomLayer(opts = {}, doCommit = true) {
      const base = baseLayer();
      if (!base) return null;
      const canvas = makeCanvas(opts.width || base.canvas.width, opts.height || base.canvas.height);
      const kind = opts.isGroup ? 'group' : (opts.type || 'raster');
      const layer = makeLayer(canvas, opts.name || `图层 ${++nameSeq}`, false, kind, {
        blend: opts.blend || 'source-over',
        opacity: opts.opacity == null ? 1 : D.clamp(opts.opacity, 0, 1),
        visible: opts.visible !== false,
        groupId: opts.groupId || null,
        locked: !!opts.locked,
        mask: opts.mask || null
      });
      insert(layer, doCommit);
      return active();
    }

    /* 从工程数据恢复整份图层栈（第一个为背景层），一次提交一条历史记录。
       part: { canvas, name, type, visible, opacity, offsetX, offsetY, rotation, scaleX, scaleY, text, fontSize, color, shape } */
    function loadStack(parts, docName, meta = {}) {
      if (!parts || !parts.length) return;
      const first = parts[0];
      const built = parts.map((part, index) => {
        const isBase = index === 0;
        const shape = part.shape ? { ...part.shape, radius: { ...(part.shape.radius || {}) } } : null;
        const layer = makeLayer(part.canvas, part.name || `图层 ${index + 1}`, isBase, part.type || 'raster', { shape });
        layer.visible = part.visible !== false;
        layer.opacity = Number.isFinite(part.opacity) ? part.opacity : 1;
        layer.offsetX = part.offsetX || 0;
        layer.offsetY = part.offsetY || 0;
        layer.rotation = part.rotation || 0;
        layer.scaleX = part.scaleX || 1;
        layer.scaleY = part.scaleY || 1;
        if (part.text != null) layer.text = part.text;
        if (part.fontSize != null) layer.fontSize = part.fontSize;
        if (part.color != null) layer.color = part.color;
        if (part.fontFamily != null) layer.fontFamily = part.fontFamily;
        if (part.bold != null) layer.bold = part.bold;
        if (part.italic != null) layer.italic = part.italic;
        if (part.textAlign != null) layer.textAlign = part.textAlign;
        if (part.strokeColor != null) layer.strokeColor = part.strokeColor;
        if (part.strokeWidth != null) layer.strokeWidth = part.strokeWidth;
        if (part.shadowColor != null) layer.shadowColor = part.shadowColor;
        if (part.shadowBlur != null) layer.shadowBlur = part.shadowBlur;
        if (part.blend) layer.blend = part.blend;
        if (part.groupId) layer.groupId = part.groupId;
        if (part.isGroup) layer.isGroup = true;
        if (part.locked) layer.locked = true;
        if (part.mask) { layer.mask = part.mask; layer.maskVersion = 1; }
        if (part.vector) layer.vector = JSON.parse(JSON.stringify(part.vector));
        return layer;
      });
      nameSeq = built.length;
      state.layers = built;
      /* 工程内的旧 ID 与本次会话的新 ID 不同，优先按保存时的层索引恢复选中层 */
      const index = Number.isInteger(meta.activeLayerIndex) ? meta.activeLayerIndex : -1;
      const fallback = built.some((l) => l.id === meta.activeLayerId)
        ? built.findIndex((l) => l.id === meta.activeLayerId)
        : built.length - 1;
      state.activeLayerId = built[Math.max(0, Math.min(index >= 0 ? index : fallback, built.length - 1))].id;
      state.name = docName || state.name || 'image';
      state.source = D.cloneCanvas(first.canvas);
      state.adjustments = { ...D.DEFAULTS, ...(meta.adjustments || {}) };
      state.preset = meta.preset || 'none';
      syncWork();
      syncPanel();
      renderer.render();
      onCommit();
    }

    function duplicate(target) {
      const layer = target || active();
      if (!layer) return;
      const copy = makeLayer(
        D.cloneCanvas(layer.canvas), `${layer.name} 副本`, false,
        layer.type === 'text' ? 'raster' : layer.type,
        { shape: layer.shape ? { ...layer.shape, radius: { ...layer.shape.radius } } : null }
      );
      copy.offsetX = layer.offsetX || 0;
      copy.offsetY = layer.offsetY || 0;
      copy.rotation = layer.rotation || 0;
      copy.scaleX = layer.scaleX || 1;
      copy.scaleY = layer.scaleY || 1;
      copy.opacity = layer.opacity;
      copy.visible = layer.visible;
      copy.blend = layer.blend || 'source-over';
      copy.locked = !!layer.locked;
      copy.groupId = layer.groupId || null;
      if (layer.mask) { copy.mask = D.cloneCanvas(layer.mask); copy.maskVersion = 1; }
      if (layer.vector) copy.vector = JSON.parse(JSON.stringify(layer.vector));
      if (layer.shape) copy.shape = { ...layer.shape, radius: { ...layer.shape.radius } };
      insert(copy);
    }

    /* 图片图层：画布尺寸等于图片原始尺寸，默认在文档中居中 */
    function addImageLayer(file, commit = true) {
      const base = baseLayer();
      if (!base || !file.type.startsWith('image/')) return Promise.resolve();
      return new Promise((resolve) => {
        const docW = base.canvas.width;
        const docH = base.canvas.height;
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
          URL.revokeObjectURL(url);
          const width = Math.max(1, image.naturalWidth);
          const height = Math.max(1, image.naturalHeight);
          const canvas = makeCanvas(width, height);
          const ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(image, 0, 0, width, height);
          const name = file.name.replace(/\.[^.]+$/, '') || '图片图层';
          const layer = makeLayer(canvas, name, false, 'image');
          layer.offsetX = Math.round((docW - width) / 2);
          layer.offsetY = Math.round((docH - height) / 2);
          insert(layer, commit);
          resolve();
        };
        image.onerror = () => { URL.revokeObjectURL(url); resolve(); };
        image.src = url;
      });
    }

    /* 一次导入多张图片：按顺序逐层插入，最后统一提交一条历史 */
    async function addImageLayers(files) {
      const list = [...files].filter((f) => f && f.type.startsWith('image/'));
      if (!list.length) return;
      for (let i = 0; i < list.length; i++) {
        await addImageLayer(list[i], i === list.length - 1);
      }
    }

    /* 文字图层：画布贴合文字内容，属性独立保存，修改后重建画布。
       支持字体、粗体/斜体、对齐、描边与阴影。 */
    function renderText(layer) {
      const size = Math.max(1, layer.fontSize || 48);
      const family = layer.fontFamily || '"Microsoft YaHei", "PingFang SC", sans-serif';
      const style = layer.italic ? 'italic ' : '';
      const weight = layer.bold ? '700 ' : '500 ';
      const font = `${style}${weight}${size}px ${family}`;
      const lines = String(layer.text ?? '').split('\n');
      const lineHeight = size * 1.3;
      const strokeW = layer.strokeWidth || 0;
      const shadowBlur = layer.shadowBlur || 0;

      const probe = makeCanvas(1, 1).getContext('2d');
      probe.font = font;
      let textWidth = 0;
      lines.forEach((line) => { textWidth = Math.max(textWidth, probe.measureText(line).width); });

      const pad = Math.ceil(size * 0.3 + strokeW + shadowBlur);
      const width = Math.max(1, Math.ceil(textWidth) + pad * 2);
      const height = Math.max(1, Math.ceil(lines.length * lineHeight) + pad * 2);
      const canvas = makeCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.font = font;
      ctx.fillStyle = layer.color || '#111111';
      ctx.textAlign = layer.textAlign || 'center';
      ctx.textBaseline = 'middle';

      const startY = pad + lineHeight / 2;
      let x = width / 2;
      if (ctx.textAlign === 'left') x = pad;
      else if (ctx.textAlign === 'right') x = width - pad;

      lines.forEach((line, index) => {
        const y = startY + index * lineHeight;
        if (strokeW > 0) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = strokeW * 2;
          ctx.strokeStyle = layer.strokeColor || '#3a2b1a';
          ctx.strokeText(line, x, y);
        }
        if (shadowBlur > 0) {
          ctx.shadowColor = layer.shadowColor || '#000000';
          ctx.shadowBlur = shadowBlur;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = shadowBlur * 0.35;
        }
        ctx.fillText(line, x, y);
        if (shadowBlur > 0) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
      });
      layer.canvas = canvas;
    }

    function addTextLayer() {
      const base = baseLayer();
      if (!base) return;
      const docW = base.canvas.width;
      const docH = base.canvas.height;
      const layer = makeLayer(makeCanvas(1, 1), `文字 ${nameSeq++}`, false, 'text');
      layer.text = '输入文字';
      layer.fontSize = D.clamp(Math.round(docW / 14), 24, 160);
      layer.color = els.paintColor ? els.paintColor.value : '#111111';
      layer.fontFamily = '"Microsoft YaHei", "PingFang SC", sans-serif';
      layer.bold = false;
      layer.italic = false;
      layer.textAlign = 'center';
      layer.strokeColor = '#3a2b1a';
      layer.strokeWidth = 0;
      layer.shadowColor = '#000000';
      layer.shadowBlur = 0;
      renderText(layer);
      layer.offsetX = Math.round((docW - layer.canvas.width) / 2);
      layer.offsetY = Math.round((docH - layer.canvas.height) / 2);
      insert(layer);

      /* 文字需要在面板中编辑，创建后自动展开图层面板 */
      if (document.body.classList.contains('panel-hidden')) els.panelToggle.click();
      if (els.tabLayers.getAttribute('aria-selected') !== 'true') els.tabLayers.click();
      els.textContent.focus();
      els.textContent.select();
    }

    function updateText(id, patch) {
      const layer = state.layers.find((item) => item.id === id);
      if (!layer || layer.type !== 'text') return;
      /* 重绘会改变画布尺寸，保持文字块中心位置不变 */
      const centerX = (layer.offsetX || 0) + layer.canvas.width / 2;
      const centerY = (layer.offsetY || 0) + layer.canvas.height / 2;
      Object.assign(layer, patch);
      renderText(layer);
      layer.offsetX = Math.round(centerX - layer.canvas.width / 2);
      layer.offsetY = Math.round(centerY - layer.canvas.height / 2);
      renderer.render();
    }

    /* 矩形工具：每次拖拽生成独立图层，画布尺寸等于矩形大小 */
    /* 四角圆角按宽高分别限制，避免相邻圆角互相覆盖 */
    function cornerRadii(radius, width, height) {
      const max = Math.min(width, height) / 2;
      const base = typeof radius === 'number' ? { tl: radius, tr: radius, br: radius, bl: radius } : (radius || {});
      const pick = (value) => D.clamp(Math.round(Number(value) || 0), 0, Math.max(0, Math.floor(max)));
      return { tl: pick(base.tl), tr: pick(base.tr), br: pick(base.br), bl: pick(base.bl) };
    }

    /* 用四角圆角路径填充矩形（左上 → 右上 → 右下 → 左下） */
    function shapePath(ctx, width, height, radius) {
      const r = cornerRadii(radius, width, height);
      ctx.beginPath();
      ctx.moveTo(r.tl, 0);
      ctx.lineTo(width - r.tr, 0);
      if (r.tr) ctx.arcTo(width, 0, width, r.tr, r.tr);
      ctx.lineTo(width, height - r.br);
      if (r.br) ctx.arcTo(width, height, width - r.br, height, r.br);
      ctx.lineTo(r.bl, height);
      if (r.bl) ctx.arcTo(0, height, 0, height - r.bl, r.bl);
      ctx.lineTo(0, r.tl);
      if (r.tl) ctx.arcTo(0, 0, r.tl, 0, r.tl);
      ctx.closePath();
    }

    function paintShape(layer, width, height) {
      const canvas = makeCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = layer.shape.color;
      shapePath(ctx, width, height, layer.shape.radius);
      ctx.fill();
      layer.canvas = canvas;
    }

    function addRectLayer(x, y, width, height, color) {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      const layer = makeLayer(makeCanvas(1, 1), `矩形 ${nameSeq++}`, false, 'raster', {
        shape: { radius: { tl: 0, tr: 0, br: 0, bl: 0 }, color }
      });
      paintShape(layer, w, h);
      layer.offsetX = Math.round(x);
      layer.offsetY = Math.round(y);
      insert(layer);

      /* 矩形参数在面板中调整，创建后自动展开面板与图层页 */
      if (document.body.classList.contains('panel-hidden')) els.panelToggle.click();
      if (els.tabLayers.getAttribute('aria-selected') !== 'true') els.tabLayers.click();
    }

    /* 调整矩形圆角与宽高，左上角位置不变 */
    /* 调整矩形四角圆角与宽高，左上角位置不变 */
    function updateShape(id, patch) {
      const layer = state.layers.find((item) => item.id === id);
      if (!layer || !layer.shape) return;
      const width = D.clamp(Math.round(patch.width ?? layer.canvas.width), 1, 4000);
      const height = D.clamp(Math.round(patch.height ?? layer.canvas.height), 1, 4000);
      const current = cornerRadii(layer.shape.radius, width, height);
      const next = patch.radius ? cornerRadii({ ...current, ...patch.radius }, width, height) : current;
      /* 替换对象而不是原地修改，避免影响历史快照里的旧参数 */
      layer.shape = { color: patch.color || layer.shape.color, radius: next };
      paintShape(layer, width, height);
      renderer.render();
    }

    function remove(target) {
      const layer = target || active();
      if (!layer || layer.isBase || layer.locked || state.layers.length <= 1) return;
      const wasActive = layer.id === state.activeLayerId;
      const index = state.layers.indexOf(layer);
      state.layers.splice(index, 1);
      if (wasActive) {
        const next = state.layers[Math.min(index, state.layers.length - 1)];
        state.activeLayerId = next.id;
      }
      syncWork();
      syncPanel();
      renderer.render();
      onCommit();
    }

    /* delta 为正表示向顶层移动 */
    function move(delta, sourceLayer) {
      const layer = sourceLayer || active();
      if (!layer || layer.isBase) return;
      const index = state.layers.indexOf(layer);
      const target = index + delta;
      const min = state.layers[0] && state.layers[0].isBase ? 1 : 0;
      if (target < min || target >= state.layers.length) return;
      state.layers.splice(index, 1);
      state.layers.splice(target, 0, layer);
      syncPanel();
      renderer.render();
      onCommit();
    }

    function select(id) {
      /* 裁剪、旋转进行中禁止切换图层 */
      if (state.layerLocked) return;
      if (!state.layers.some((layer) => layer.id === id)) return;
      state.activeLayerId = id;
      syncWork();
      syncPanel();
    }

    function toggle(id) {
      const layer = state.layers.find((item) => item.id === id);
      if (!layer) return;
      layer.visible = !layer.visible;
      syncPanel();
      renderer.render();
      onCommit();
    }

    function setOpacity(value) {
      const layer = active();
      if (!layer) return;
      layer.opacity = D.clamp(value, 0, 1);
      renderer.render();
    }

    function replaceAll(mapCanvas) {
      const docW = state.work ? state.work.width : 0;
      const docH = state.work ? state.work.height : 0;
      state.layers.forEach((layer) => {
        let source = layer.canvas;
        const scaleX = layer.scaleX || 1;
        const scaleY = layer.scaleY || 1;
        /* 文档级变换前先把图层（含偏移、缩放与旋转）烘焙为文档尺寸画布，避免位置错乱 */
        if (source.width !== docW || source.height !== docH || layer.offsetX || layer.offsetY
          || layer.rotation || scaleX !== 1 || scaleY !== 1) {
          const baked = makeCanvas(docW, docH);
          const bctx = baked.getContext('2d');
          if (layer.rotation) {
            const width = source.width * scaleX;
            const height = source.height * scaleY;
            const cx = (layer.offsetX || 0) + width / 2;
            const cy = (layer.offsetY || 0) + height / 2;
            bctx.translate(cx, cy);
            bctx.rotate((layer.rotation * Math.PI) / 180);
            bctx.drawImage(source, -width / 2, -height / 2, width, height);
          } else {
            bctx.drawImage(
              source,
              layer.offsetX || 0,
              layer.offsetY || 0,
              source.width * scaleX,
              source.height * scaleY
            );
          }
          source = baked;
          layer.offsetX = 0;
          layer.offsetY = 0;
          layer.rotation = 0;
          layer.scaleX = 1;
          layer.scaleY = 1;
        }
        layer.canvas = mapCanvas(source);
        /* 文档级变换后的文字/矩形画布已栅格化，转回普通像素层 */
        rasterizeLayer(layer);
      });
      syncWork();
      syncPanel();
    }

    /* 调整画布：全部图层按中心对齐重建；白色/透明会重设最底层的背景 */
    function resizeAll(width, height, fill) {
      const docW = state.work ? state.work.width : width;
      const docH = state.work ? state.work.height : height;
      const shiftX = Math.round((width - docW) / 2);
      const shiftY = Math.round((height - docH) / 2);
      state.layers.forEach((layer) => {
        const source = layer.canvas;
        const next = makeCanvas(width, height);
        const ctx = next.getContext('2d');

        if (layer.isBase && fill !== 'keep') {
          if (fill === 'white') {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
          }
        } else {
          /* 非背景层按文档整体位移量跟随移动，保持相对位置；缩放与角度一并烘焙 */
          const offsetX = layer.offsetX || 0;
          const offsetY = layer.offsetY || 0;
          const scaleX = layer.scaleX || 1;
          const scaleY = layer.scaleY || 1;
          if (layer.rotation) {
            const width = source.width * scaleX;
            const height = source.height * scaleY;
            const cx = shiftX + offsetX + width / 2;
            const cy = shiftY + offsetY + height / 2;
            ctx.translate(cx, cy);
            ctx.rotate((layer.rotation * Math.PI) / 180);
            ctx.drawImage(source, -width / 2, -height / 2, width, height);
          } else {
            ctx.drawImage(source, shiftX + offsetX, shiftY + offsetY, source.width * scaleX, source.height * scaleY);
          }
        }
        layer.canvas = next;
        layer.offsetX = 0;
        layer.offsetY = 0;
        layer.rotation = 0;
        layer.scaleX = 1;
        layer.scaleY = 1;
        rasterizeLayer(layer);
      });
      syncWork();
      syncPanel();
    }

    /* 圆角遮罩：用 destination-in 只保留四角圆角路径内的像素 */
    function maskCorners(ctx, width, height, radius) {
      if (!radius) return;
      ctx.globalCompositeOperation = 'destination-in';
      shapePath(ctx, width, height, radius);
      ctx.fill();
    }

    /* 裁剪即修改画布尺寸：只裁背景层与画布，其他图层保持画布与位置不变；radius 为四角圆角（原图像素），angle 为内容旋转角度（度） */
    function cropAll(sx, sy, sw, sh, radius, angle) {
      if (angle) {
        /* 旋转裁剪需要内容绕框中心旋转，所有图层重建后才能与预览一致 */
        replaceAll((source) => {
          const next = makeCanvas(sw, sh);
          const ctx = next.getContext('2d');
          ctx.translate(sw / 2, sh / 2);
          /* 预览里裁剪框顺时针旋转，取内容时需反向旋转才能把框内内容转正 */
          ctx.rotate((-angle * Math.PI) / 180);
          ctx.translate(-(sx + sw / 2), -(sy + sh / 2));
          ctx.drawImage(source, 0, 0);
          maskCorners(ctx, sw, sh, radius);
          return next;
        });
        return;
      }

      /* 普通裁剪只改背景层画布尺寸，其他图层不缩放、不移动，超出画布的部分自然不可见 */
      const base = baseLayer();
      if (!base) return;
      const next = makeCanvas(sw, sh);
      const ctx = next.getContext('2d');
      ctx.drawImage(base.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      maskCorners(ctx, sw, sh, radius);
      base.canvas = next;
      base.offsetX = 0;
      base.offsetY = 0;
      syncWork();
      syncPanel();
    }

    /* 把缩放与角度烘焙进自身画布（画布扩为变换后包围盒，中心位置不变），供裁剪等需要轴对齐像素的操作使用 */
    function bakeTransform(layer) {
      const angle = layer.rotation || 0;
      const scaleX = layer.scaleX || 1;
      const scaleY = layer.scaleY || 1;
      if (!angle && scaleX === 1 && scaleY === 1) return;
      const source = layer.canvas;
      const width = source.width * scaleX;
      const height = source.height * scaleY;
      const rad = (angle * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const nextW = Math.max(1, Math.round(width * cos + height * sin));
      const nextH = Math.max(1, Math.round(width * sin + height * cos));
      const next = makeCanvas(nextW, nextH);
      const ctx = next.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.translate(nextW / 2, nextH / 2);
      ctx.rotate(rad);
      ctx.drawImage(source, -width / 2, -height / 2, width, height);
      layer.offsetX = Math.round((layer.offsetX || 0) + (width - nextW) / 2);
      layer.offsetY = Math.round((layer.offsetY || 0) + (height - nextH) / 2);
      layer.canvas = next;
      layer.rotation = 0;
      layer.scaleX = 1;
      layer.scaleY = 1;
    }

    /* 普通图层裁剪：只保留裁剪框内属于该图层的部分；有角度时输出为裁剪框大小的新画布 */
    function cropLayer(sx, sy, sw, sh, radius, angle) {
      const layer = active();
      if (!layer || layer.isBase) return;
      /* 先按当前缩放与角度栅格化为轴对齐画布，保证裁剪结果与屏幕所见一致 */
      bakeTransform(layer);
      const offsetX = layer.offsetX || 0;
      const offsetY = layer.offsetY || 0;
      const source = layer.canvas;

      if (angle) {
        /* 内容绕裁剪框中心旋转，输出框内区域并放到裁剪框位置 */
        const next = makeCanvas(sw, sh);
        const ctx = next.getContext('2d');
        ctx.translate(sw / 2, sh / 2);
        /* 与裁剪框预览方向相反，保证输出是框内所见内容的正向画面 */
        ctx.rotate((-angle * Math.PI) / 180);
        ctx.translate(-(sx + sw / 2), -(sy + sh / 2));
        ctx.drawImage(source, offsetX, offsetY);
        maskCorners(ctx, sw, sh, radius);
        layer.canvas = next;
        layer.offsetX = Math.round(sx);
        layer.offsetY = Math.round(sy);
      } else {
        /* 裁剪框（文档坐标）与图层范围的交集 */
        const x1 = Math.max(sx, offsetX);
        const y1 = Math.max(sy, offsetY);
        const x2 = Math.min(sx + sw, offsetX + source.width);
        const y2 = Math.min(sy + sh, offsetY + source.height);
        const w = Math.max(1, Math.round(x2 - x1));
        const h = Math.max(1, Math.round(y2 - y1));

        if (x2 <= x1 || y2 <= y1) {
          layer.canvas = makeCanvas(1, 1);
          layer.offsetX = Math.round(sx);
          layer.offsetY = Math.round(sy);
        } else {
          const next = makeCanvas(w, h);
          const ctx = next.getContext('2d');
          ctx.drawImage(source, x1 - offsetX, y1 - offsetY, w, h, 0, 0, w, h);
          maskCorners(ctx, w, h, radius);
          layer.canvas = next;
          layer.offsetX = Math.round(x1);
          layer.offsetY = Math.round(y1);
        }
      }
      /* 裁剪后文字/矩形像素已改变，转为普通像素层 */
      rasterizeLayer(layer);
      syncWork();
      syncPanel();
    }

    function isBaseActive() {
      const layer = active();
      return !!(layer && layer.isBase);
    }

    function rotateAll(direction) {
      replaceAll((source) => {
        const next = makeCanvas(source.height, source.width);
        const ctx = next.getContext('2d');
        ctx.translate(next.width / 2, next.height / 2);
        ctx.rotate((direction * Math.PI) / 2);
        ctx.drawImage(source, -source.width / 2, -source.height / 2);
        return next;
      });
    }

    function flipAll(axis) {
      replaceAll((source) => {
        const next = makeCanvas(source.width, source.height);
        const ctx = next.getContext('2d');
        ctx.translate(axis === 'h' ? next.width : 0, axis === 'v' ? next.height : 0);
        ctx.scale(axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1);
        ctx.drawImage(source, 0, 0);
        return next;
      });
    }

    /* 角度归一到 (-180, 180]，与图层角度取值范围一致 */
    function normalizeAngle(angle) {
      const value = ((angle % 360) + 360) % 360;
      return Math.round(value > 180 ? value - 360 : value);
    }

    /* 图层级 90° 旋转：只改当前图层的角度，绕自身中心转，不改画布尺寸与其他图层 */
    function rotateLayer(direction, target) {
      const layer = target || active();
      if (!layer || layer.isBase) return;
      layer.rotation = normalizeAngle((layer.rotation || 0) + direction * 90);
      syncPanel();
    }

    /* 图层级翻转：水平/垂直镜像自身像素，位置与角度不变；文字翻转后转为普通图层 */
    function flipLayer(axis, target) {
      const layer = target || active();
      if (!layer || layer.isBase) return;
      const source = layer.canvas;
      const next = makeCanvas(source.width, source.height);
      const ctx = next.getContext('2d');
      ctx.translate(axis === 'h' ? next.width : 0, axis === 'v' ? next.height : 0);
      ctx.scale(axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1);
      ctx.drawImage(source, 0, 0);
      layer.canvas = next;
      rasterizeLayer(layer);
      syncPanel();
    }

    /* ---------- 面板 ---------- */
    function drawThumb(canvas, source) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
      const width = Math.max(1, Math.round(source.width * scale));
      const height = Math.max(1, Math.round(source.height * scale));
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }

    function syncControls() {
      const layer = active();

      els.layerAdd.disabled = !state.work;
      els.layerOpacity.disabled = !layer;

      els.layerOpacity.value = layer ? Math.round(layer.opacity * 100) : 100;
      D.updateFill(els.layerOpacity);
      const output = els.layerOpacity.closest('.slider-row').querySelector('output');
      if (output) output.textContent = `${els.layerOpacity.value}%`;
    }

    function syncTextPanel() {
      const layer = active();
      const isText = !!(layer && layer.type === 'text');
      els.textGroup.hidden = !isText;
      if (!isText) return;

      if (forcePanelSync || document.activeElement !== els.textContent) {
        els.textContent.value = layer.text || '';
      }
      els.textSize.value = String(layer.fontSize);
      D.updateFill(els.textSize);
      const output = els.textSize.closest('.slider-row').querySelector('output');
      if (output) output.textContent = String(layer.fontSize);
      els.textColor.value = layer.color || '#111111';
      els.textFont.value = layer.fontFamily || '"Microsoft YaHei", "PingFang SC", sans-serif';
      els.textBold.classList.toggle('active', !!layer.bold);
      els.textItalic.classList.toggle('active', !!layer.italic);
      els.textAlign.querySelectorAll('.seg').forEach((seg) => {
        seg.classList.toggle('active', seg.dataset.align === (layer.textAlign || 'center'));
      });
      els.textStrokeColor.value = layer.strokeColor || '#3a2b1a';
      els.textStrokeWidth.value = String(layer.strokeWidth || 0);
      els.textStrokeWidthVal.textContent = String(layer.strokeWidth || 0);
      D.updateFill(els.textStrokeWidth);
      els.textShadowColor.value = layer.shadowColor || '#000000';
      els.textShadowBlur.value = String(layer.shadowBlur || 0);
      els.textShadowBlurVal.textContent = String(layer.shadowBlur || 0);
      D.updateFill(els.textShadowBlur);
    }

    function syncPanel() {
      /* 切换图层时强制刷新面板数值：画布按下会 preventDefault，旧输入框可能保持聚焦，
         “正在编辑不覆盖”的保护逻辑会让新图层的属性显示成旧值 */
      forcePanelSync = syncedLayerId !== state.activeLayerId;
      syncedLayerId = state.activeLayerId;
      els.layerCount.textContent = String(state.layers.length);
      els.layerList.textContent = '';

      /* 数组底层在前，面板顶层显示在最上方 */
      [...state.layers].reverse().forEach((layer) => {
        const row = document.createElement('div');
        row.className = `layer-item${layer.id === state.activeLayerId ? ' active' : ''}`;
        row.dataset.id = String(layer.id);

        const eye = document.createElement('button');
        eye.type = 'button';
        eye.className = `layer-eye${layer.visible ? '' : ' is-off'}`;
        eye.dataset.action = 'toggle';
        eye.title = layer.visible ? '隐藏图层' : '显示图层';
        eye.setAttribute('aria-label', eye.title);
        eye.innerHTML = `<svg class="icon"><use href="#${layer.visible ? 'i-eye' : 'i-eye-off'}"/></svg>`;

        const thumb = document.createElement('canvas');
        thumb.className = 'layer-thumb';
        thumb.width = 34;
        thumb.height = 26;
        drawThumb(thumb, layer.canvas);

        const name = document.createElement('span');
        name.className = 'layer-name';
        name.textContent = layer.name;
        name.title = layer.name;

        row.append(eye, thumb, name);
        if (layer.shape || layer.type === 'text' || layer.type === 'image') {
          const kind = document.createElement('span');
          kind.className = 'layer-kind';
          kind.textContent = layer.shape ? '矩形' : layer.type === 'text' ? '文字' : '图片';
          row.append(kind);
        }

        /* 行末操作：复制、上移、下移、删除，作用于本行图层 */
        const actions = document.createElement('span');
        actions.className = 'layer-row-actions';
        const index = state.layers.indexOf(layer);
        const canUp = !layer.isBase && index < state.layers.length - 1;
        const canDown = !layer.isBase && index > (state.layers[0] && state.layers[0].isBase ? 1 : 0);
        const buttons = [
          ['dup', 'i-copy', '复制图层', false],
          ['up', 'i-arrow-up', '上移一层', !canUp],
          ['down', 'i-arrow-down', '下移一层', !canDown],
          ['del', 'i-trash', layer.isBase ? '背景层不可删除' : '删除图层', layer.isBase || state.layers.length <= 1]
        ];
        buttons.forEach(([action, icon, title, disabled]) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'row-icon';
          button.dataset.action = action;
          button.title = title;
          button.setAttribute('aria-label', title);
          button.disabled = disabled;
          button.innerHTML = `<svg class="icon"><use href="#${icon}"/></svg>`;
          actions.append(button);
        });
        row.append(actions);

        els.layerList.appendChild(row);
        if (layer.id === state.activeLayerId && !layer.isBase) {
          const meta = document.createElement('div');
          meta.className = 'layer-meta-row';
          meta.dataset.id = String(layer.id);
          const blend = document.createElement('select');
          blend.className = 'layer-blend';
          blend.dataset.action = 'blend';
          blend.title = '图层混合模式';
          (D.BLEND_MODES || []).forEach(([value, label]) => {
            const opt = document.createElement('option');
            opt.value = value;
            opt.textContent = label;
            blend.appendChild(opt);
          });
          blend.value = layer.blend || 'source-over';
          meta.appendChild(blend);
          [
            ['mask', layer.mask ? '删蒙版' : '加蒙版', !!layer.mask],
            ['lock', layer.locked ? '已锁' : '锁定', !!layer.locked],
            ['group', '建组', false],
            ['rename', '改名', false]
          ].forEach(([action, label, on]) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `layer-mini-btn${on ? ' is-on' : ''}`;
            btn.dataset.action = action;
            btn.textContent = label;
            meta.appendChild(btn);
          });
          els.layerList.appendChild(meta);
        }
      });

      syncControls();
      syncPositionPanel();
      syncTextPanel();
      syncShapePanel();
      forcePanelSync = false;
      notifyChange();
    }

    /* 普通图层可调节相对背景的位置，背景层固定不可移动 */
    function syncPositionPanel() {
      const layer = active();
      const movable = !!(layer && !layer.isBase);
      els.posGroup.hidden = !movable;
      if (!movable) return;
      if (forcePanelSync || document.activeElement !== els.layerX) els.layerX.value = String(layer.offsetX || 0);
      if (forcePanelSync || document.activeElement !== els.layerY) els.layerY.value = String(layer.offsetY || 0);
    }

    /* 拖动过程中只刷新位置输入框，避免每次 pointermove 重建整个列表 */
    function syncPosition() {
      const layer = active();
      if (!layer || layer.isBase) return;
      if (document.activeElement !== els.layerX) els.layerX.value = String(layer.offsetX || 0);
      if (document.activeElement !== els.layerY) els.layerY.value = String(layer.offsetY || 0);
    }

    function syncShapePanel() {
      const layer = active();
      const hasShape = !!(layer && layer.shape);
      els.shapeGroup.hidden = !hasShape;
      if (!hasShape) return;

      const width = layer.canvas.width;
      const height = layer.canvas.height;
      const maxRadius = Math.max(0, Math.floor(Math.min(width, height) / 2));
      const r = cornerRadii(layer.shape.radius, width, height);
      if (forcePanelSync || document.activeElement !== els.shapeW) els.shapeW.value = String(width);
      if (forcePanelSync || document.activeElement !== els.shapeH) els.shapeH.value = String(height);
      if (forcePanelSync || document.activeElement !== els.shapeColor) els.shapeColor.value = layer.shape.color;
      [['tl', els.shapeTL], ['tr', els.shapeTR], ['bl', els.shapeBL], ['br', els.shapeBR]].forEach(([key, input]) => {
        input.max = String(maxRadius);
        if (forcePanelSync || document.activeElement !== input) input.value = String(r[key]);
      });
    }

    function bindPanel() {
      /* 活动层扩展行：混合模式、蒙版、锁定、分组与改名 */
      els.layerList.addEventListener('click', (event) => {
        const meta = event.target.closest('.layer-meta-row');
        if (!meta) return;
        const hit = event.target.closest('[data-action]');
        if (!hit) return;
        const layer = state.layers.find((l) => l.id === Number(meta.dataset.id));
        if (!layer) return;
        const action = hit.dataset.action;
        if (action === 'mask') {
          if (layer.mask) D.Engine.removeMask(layer);
          else D.Engine.createMask(layer, state.selection ? 'selection' : 'white', state);
          layer.maskVersion = (layer.maskVersion || 0) + 1;
          syncPanel(); renderer.render(); onCommit();
        } else if (action === 'lock') {
          layer.locked = !layer.locked;
          syncPanel(); onCommit();
        } else if (action === 'group') {
          const group = addCustomLayer({ name: '图层组', isGroup: true });
          if (group) { layer.groupId = group.id; syncPanel(); onCommit(); }
        } else if (action === 'rename') {
          const row = [...els.layerList.querySelectorAll('.layer-item')].find((r) => Number(r.dataset.id) === layer.id);
          const span = row && row.querySelector('.layer-name');
          if (!span) return;
          const input = document.createElement('input');
          input.className = 'layer-name-input';
          input.value = layer.name;
          span.replaceWith(input);
          input.focus(); input.select();
          let done = false;
          const finish = (save) => {
            if (done) return;
            done = true;
            if (save && input.value.trim()) layer.name = input.value.trim();
            syncPanel();
            if (save) onCommit();
          };
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') finish(true);
            else if (e.key === 'Escape') finish(false);
          });
          input.addEventListener('blur', () => finish(true));
        }
      });
      els.layerList.addEventListener('change', (event) => {
        if (!event.target.matches('.layer-blend')) return;
        const meta = event.target.closest('.layer-meta-row');
        const layer = state.layers.find((l) => l.id === Number(meta.dataset.id));
        if (!layer) return;
        layer.blend = event.target.value;
        renderer.render();
        onCommit();
      });

      els.layerList.addEventListener('click', (event) => {
        const row = event.target.closest('.layer-item');
        if (!row) return;
        const id = Number(row.dataset.id);
        const hit = event.target.closest('[data-action]');
        const action = hit ? hit.dataset.action : '';
        if (action === 'toggle') {
          toggle(id);
          return;
        }
        const layer = state.layers.find((item) => item.id === id) || null;
        if (action === 'dup') {
          duplicate(layer);
          return;
        }
        if (action === 'up') {
          move(1, layer);
          return;
        }
        if (action === 'down') {
          move(-1, layer);
          return;
        }
        if (action === 'del') {
          remove(layer);
          return;
        }
        select(id);
      });

      els.layerOpacity.addEventListener('input', () => {
        const value = Number(els.layerOpacity.value) / 100;
        const output = els.layerOpacity.closest('.slider-row').querySelector('output');
        if (output) output.textContent = `${els.layerOpacity.value}%`;
        D.updateFill(els.layerOpacity);
        setOpacity(value);
      });

      /* 松手后提交一次历史，避免拖动过程产生大量记录 */
      els.layerOpacity.addEventListener('change', () => onCommit());
    }

    function bindAddMenu() {
      const wrap = els.layerAdd.closest('.layer-add-wrap');
      let closeTimer = 0;
      const close = () => { els.layerMenu.hidden = true; };
      const open = () => {
        if (els.layerAdd.disabled) return;
        window.clearTimeout(closeTimer);
        els.layerMenu.hidden = false;
      };
      /* 鼠标经过加号即展开下拉；延迟收起，便于跨过按钮与菜单间的间隙 */
      wrap.addEventListener('pointerenter', open);
      wrap.addEventListener('pointerleave', () => {
        window.clearTimeout(closeTimer);
        closeTimer = window.setTimeout(close, 140);
      });
      els.layerAdd.addEventListener('click', open);
      els.addRaster.addEventListener('click', () => { close(); addLayer(); });
      els.addImage.addEventListener('click', () => { close(); els.layerImageInput.click(); });
      els.addText.addEventListener('click', () => { close(); addTextLayer(); });

      /* 顶栏新增组：文字、图片、矩形（矩形工具由 paint 模块处理） */
      els.textBtn.addEventListener('click', () => addTextLayer());
      els.imageBtn.addEventListener('click', () => els.layerImageInput.click());
      els.layerImageInput.addEventListener('change', () => {
        const files = els.layerImageInput.files ? [...els.layerImageInput.files] : [];
        els.layerImageInput.value = '';
        if (files.length) addImageLayers(files);
      });
      document.addEventListener('pointerdown', (event) => {
        if (!els.layerMenu.hidden && !event.target.closest('.layer-add-wrap')) close();
      });
    }

    function bindPositionPanel() {
      const apply = () => {
        const layer = active();
        if (!layer || layer.isBase) return;
        const x = Number(els.layerX.value);
        const y = Number(els.layerY.value);
        layer.offsetX = Number.isFinite(x) ? Math.round(x) : 0;
        layer.offsetY = Number.isFinite(y) ? Math.round(y) : 0;
        els.layerX.value = String(layer.offsetX);
        els.layerY.value = String(layer.offsetY);
        renderer.render();
        onCommit();
      };
      els.layerX.addEventListener('change', apply);
      els.layerY.addEventListener('change', apply);
    }

    function bindTextPanel() {
      els.textContent.addEventListener('input', () => {
        const layer = active();
        if (layer && layer.type === 'text') updateText(layer.id, { text: els.textContent.value });
      });
      els.textContent.addEventListener('change', () => onCommit());

      els.textSize.addEventListener('input', () => {
        const layer = active();
        if (!layer || layer.type !== 'text') return;
        const size = Number(els.textSize.value);
        D.updateFill(els.textSize);
        const output = els.textSize.closest('.slider-row').querySelector('output');
        if (output) output.textContent = String(size);
        updateText(layer.id, { fontSize: size });
      });
      els.textSize.addEventListener('change', () => onCommit());

      els.textColor.addEventListener('input', () => {
        const layer = active();
        if (layer && layer.type === 'text') updateText(layer.id, { color: els.textColor.value });
      });
      els.textColor.addEventListener('change', () => onCommit());

      els.textFont.addEventListener('change', () => {
        const layer = active();
        if (layer && layer.type === 'text') { updateText(layer.id, { fontFamily: els.textFont.value }); onCommit(); }
      });
      els.textBold.addEventListener('click', () => {
        const layer = active();
        if (!layer || layer.type !== 'text') return;
        const next = !layer.bold;
        els.textBold.classList.toggle('active', next);
        updateText(layer.id, { bold: next }); onCommit();
      });
      els.textItalic.addEventListener('click', () => {
        const layer = active();
        if (!layer || layer.type !== 'text') return;
        const next = !layer.italic;
        els.textItalic.classList.toggle('active', next);
        updateText(layer.id, { italic: next }); onCommit();
      });
      els.textAlign.addEventListener('click', (e) => {
        const seg = e.target.closest('.seg'); if (!seg) return;
        const layer = active();
        if (!layer || layer.type !== 'text') return;
        els.textAlign.querySelectorAll('.seg').forEach((s) => s.classList.toggle('active', s === seg));
        updateText(layer.id, { textAlign: seg.dataset.align }); onCommit();
      });
      els.textStrokeColor.addEventListener('input', () => {
        const layer = active();
        if (layer && layer.type === 'text') updateText(layer.id, { strokeColor: els.textStrokeColor.value });
      });
      els.textStrokeColor.addEventListener('change', () => onCommit());
      els.textStrokeWidth.addEventListener('input', () => {
        const layer = active();
        const v = Number(els.textStrokeWidth.value);
        els.textStrokeWidthVal.textContent = String(v);
        D.updateFill(els.textStrokeWidth);
        if (layer && layer.type === 'text') updateText(layer.id, { strokeWidth: v });
      });
      els.textStrokeWidth.addEventListener('change', () => onCommit());
      els.textShadowColor.addEventListener('input', () => {
        const layer = active();
        if (layer && layer.type === 'text') updateText(layer.id, { shadowColor: els.textShadowColor.value });
      });
      els.textShadowColor.addEventListener('change', () => onCommit());
      els.textShadowBlur.addEventListener('input', () => {
        const layer = active();
        const v = Number(els.textShadowBlur.value);
        els.textShadowBlurVal.textContent = String(v);
        D.updateFill(els.textShadowBlur);
        if (layer && layer.type === 'text') updateText(layer.id, { shadowBlur: v });
      });
      els.textShadowBlur.addEventListener('change', () => onCommit());
    }

    function bindShapePanel() {
      const readRadius = () => ({
        tl: Number(els.shapeTL.value),
        tr: Number(els.shapeTR.value),
        bl: Number(els.shapeBL.value),
        br: Number(els.shapeBR.value)
      });

      /* 四角分别输入，任一变化都按当前四值重绘 */
      const radius = () => {
        const layer = active();
        if (!layer || !layer.shape) return;
        updateShape(layer.id, { radius: readRadius() });
        syncShapePanel();
        onCommit();
      };
      [els.shapeTL, els.shapeTR, els.shapeBL, els.shapeBR].forEach((input) => {
        input.addEventListener('change', radius);
      });

      const resize = () => {
        const layer = active();
        if (!layer || !layer.shape) return;
        const width = Number(els.shapeW.value);
        const height = Number(els.shapeH.value);
        if (!width || !height) return;
        updateShape(layer.id, { width, height });
        /* 宽高变化后圆角上限随之改变 */
        syncShapePanel();
        onCommit();
      };
      els.shapeW.addEventListener('change', resize);
      els.shapeH.addEventListener('change', resize);

      /* 矩形颜色：在右侧面板修改，取色过程中实时重绘，确认后记入历史 */
      const paintShapeColor = (commit) => {
        const layer = active();
        if (!layer || !layer.shape) return;
        updateShape(layer.id, { color: els.shapeColor.value });
        syncShapePanel();
        if (commit) onCommit();
      };
      els.shapeColor.addEventListener('input', () => paintShapeColor(false));
      els.shapeColor.addEventListener('change', () => paintShapeColor(true));
    }

    function bind() {
      bindAddMenu();
      bindPanel();
      bindPositionPanel();
      bindTextPanel();
      bindShapePanel();
      syncPanel();
    }

    return {
      bind,
      reset,
      syncPanel,
      syncPosition,
      activeLayer: active,
      baseLayer,
      select,
      resizeAll,
      cropAll,
      cropLayer,
      isBaseActive,
      rotateAll,
      flipAll,
      rotateLayer,
      flipLayer,
      insert,
      addLayer,
      addDrawnLayer,
      addCustomLayer,
      loadStack,
      addImageLayers,
      duplicate,
      addRectLayer,
      updateShape,
      remove,
      updateText,
      onChange
    };
  };
})();
