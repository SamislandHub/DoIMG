/* 绘制组件：画笔、橡皮擦、矩形与填充颜色，直接编辑当前图层的画布 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createPaint = ({ els, state, renderer, layers, onCommit = () => {}, onToolOpen = () => {} }) => {
    let tool = 'none';
    let color = '#111111';
    let size = 16;
    let stroke = null;

    function activeLayer() {
      return state.layers.find((layer) => layer.id === state.activeLayerId) || null;
    }

    function canPaint(layer) {
      return !!(layer && state.work && !state.cropMode);
    }

    /* 文字层被画笔/填充落笔后即栅格化，文字属性不再可编辑 */
    function rasterize(layer) {
      /* 文字层与矩形层落笔后都变为普通像素层 */
      if (layer.type !== 'text' && !layer.shape) return;
      layer.type = 'raster';
      layer.shape = null;
      layers.syncPanel();
    }

    /* 参数条：只显示正在配置的工具参数（一行显示，含应用/取消） */
    /* 参数条：画笔/橡皮擦/填充激活时显示（矩形颜色改到右侧面板，无需底部参数） */
    function syncActions() {
      const show = !state.cropMode && (tool === 'brush' || tool === 'eraser' || tool === 'fill');
      els.toolActions.hidden = !show;
      els.toolSizeGroup.hidden = !(show && (tool === 'brush' || tool === 'eraser'));
      els.toolColorGroup.hidden = !(show && tool !== 'eraser');
    }

    function syncTools() {
      const layer = activeLayer();
      const blocked = !canPaint(layer);
      els.brushBtn.disabled = blocked;
      els.eraserBtn.disabled = blocked;
      els.fillBtn.disabled = blocked;
      els.rectBtn.disabled = blocked;
      if (blocked || state.cropMode) tool = 'none';
      els.brushBtn.classList.toggle('active', tool === 'brush');
      els.eraserBtn.classList.toggle('active', tool === 'eraser');
      els.fillBtn.classList.toggle('active', tool === 'fill');
      els.rectBtn.classList.toggle('active', tool === 'rect');
      document.body.classList.toggle('painting', tool !== 'none');
      syncActions();
    }

    /* 点击工具立即启用并显示参数条，再次点击同一按钮退出；填充启用时立即填一次 */
    function setTool(next) {
      const turningOn = tool !== next;
      tool = turningOn ? next : 'none';
      if (turningOn && next !== 'none') {
        /* 选用绘制/矩形工具时经变换组件收起旋转参数条：直接改 hidden 会跳过面板解锁，
           导致右侧图层面板保持 inert，上移/下移等按钮全部点不动 */
        onToolOpen();
      }
      syncTools();
      if (turningOn && next === 'fill') fill();
    }

    /* 指针坐标换算到当前图层的本地坐标（扣除偏移，按图层角度反向旋转并除以缩放倍率） */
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
          const cx = width / 2;
          const cy = height / 2;
          const rad = (-layer.rotation * Math.PI) / 180;
          const dx = x - cx;
          const dy = y - cy;
          x = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
          y = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
        }
        x /= scaleX;
        y /= scaleY;
      }
      return { x, y };
    }

    /* 按当前工具设置描边样式；橡皮擦用 destination-out 擦成透明 */
    function setupStroke(ctx) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size;
      if (tool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000';
        ctx.fillStyle = '#000';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
      }
    }

    function down(event) {
      if (tool === 'none' || event.button !== 0) return;
      if (document.body.classList.contains('pan-ready')
        || document.body.classList.contains('panning')) return;
      const layer = activeLayer();
      if (!canPaint(layer)) return;
      event.preventDefault();

      if (tool === 'fill') {
        fill();
        return;
      }

      if (tool === 'rect') {
        /* 矩形不改当前图层，只做指针预览，松手后生成独立矩形图层 */
        stroke = { mode: 'rect', startX: event.clientX, startY: event.clientY, moved: false };
        els.shapePreview.hidden = true;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
        return;
      }

      rasterize(layer);

      /* 先复制画布再落笔，避免历史快照中的旧画布被原地修改 */
      const next = D.cloneCanvas(layer.canvas);
      const ctx = next.getContext('2d');
      layer.canvas = next;

      const point = toImage(event);
      setupStroke(ctx);
      stroke = { mode: 'free', ctx, last: point };
      ctx.beginPath();
      ctx.arc(point.x, point.y, Math.max(size / 2, 0.5), 0, Math.PI * 2);
      ctx.fill();

      renderer.render();
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    }

    function move(event) {
      if (!stroke) return;

      if (stroke.mode === 'rect') {
        const rect = els.canvasWrap.getBoundingClientRect();
        const x1 = stroke.startX - rect.left;
        const y1 = stroke.startY - rect.top;
        const x2 = event.clientX - rect.left;
        const y2 = event.clientY - rect.top;
        const left = Math.min(x1, x2);
        const top = Math.min(y1, y2);
        const width = Math.abs(x2 - x1);
        const height = Math.abs(y2 - y1);
        stroke.x2 = event.clientX;
        stroke.y2 = event.clientY;
        if (width < 1 || height < 1) {
          els.shapePreview.hidden = true;
          stroke.moved = false;
          return;
        }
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

      const point = toImage(event);
      const ctx = stroke.ctx;
      ctx.beginPath();
      ctx.moveTo(stroke.last.x, stroke.last.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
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
        const finished = stroke;
        stroke = null;
        if (!finished.moved) return;
        /* 预览坐标换算为文档坐标，生成内容尺寸一致的新图层 */
        const scale = state.scale || 1;
        const x = Math.round((Math.min(finished.startX, finished.x2) - rect.left) / scale);
        const y = Math.round((Math.min(finished.startY, finished.y2) - rect.top) / scale);
        const w = Math.round(Math.abs(finished.x2 - finished.startX) / scale);
        const h = Math.round(Math.abs(finished.y2 - finished.startY) / scale);
        if (w < 1 || h < 1) return;
        layers.addRectLayer(x, y, w, h, color);
        return;
      }

      stroke.ctx.globalCompositeOperation = 'source-over';
      stroke = null;
      layers.syncPanel();
      onCommit();
    }

    function fill() {
      const layer = activeLayer();
      if (!canPaint(layer)) return;
      rasterize(layer);
      const next = D.cloneCanvas(layer.canvas);
      const ctx = next.getContext('2d');
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, next.width, next.height);
      layer.canvas = next;
      layers.syncPanel();
      renderer.render();
      onCommit();
    }

    function paintOutput(input) {
      const output = input.closest('.slider-row').querySelector('output');
      if (output) output.textContent = `${size}px`;
      D.updateFill(input);
    }

    /* 笔触大小由操作条内的滑杆调节 */
    function setSize(next) {
      size = D.clamp(Number(next), 1, 120);
      els.paintSize.value = size;
      paintOutput(els.paintSize);
    }

    /* 画笔、矩形与填充共用同一个颜色，使用浏览器原生颜色选择器 */
    function setColor(next) {
      color = next;
      els.paintColor.value = next;
    }

    function bind() {
      els.brushBtn.addEventListener('click', () => setTool('brush'));
      els.eraserBtn.addEventListener('click', () => setTool('eraser'));
      els.rectBtn.addEventListener('click', () => setTool('rect'));
      els.fillBtn.addEventListener('click', () => setTool('fill'));
      els.toolCancel.addEventListener('click', () => setTool('none'));

      els.paintSize.addEventListener('input', () => setSize(els.paintSize.value));
      els.paintColor.addEventListener('input', () => setColor(els.paintColor.value));
      els.paintColor.addEventListener('change', () => setColor(els.paintColor.value));
      setColor(color);

      els.canvas.addEventListener('pointerdown', down);
      layers.onChange(syncTools);
      D.updateFill(els.paintSize);
      syncTools();
    }

    return { bind, syncTools, stop: () => setTool('none') };
  };
})();
