/* 矢量绘图组件：钢笔（贝塞尔）、椭圆、多边形与直线，输出为普通像素图层，完全兼容现有图层系统 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createVector = ({ els, state, renderer, layers, onCommit = () => {}, onToolOpen = () => {}, onToolChange = () => {} }) => {
    let tool = 'none'; // 'pen' | 'ellipse' | 'polygon' | 'line'
    let color = '#7e8691';
    let fillColor = '#7e8691';
    let strokeColor = '#3a3f47';
    let strokeWidth = 3;
    let filled = true;
    let stroked = false;

    /* 钢笔状态 */
    let anchors = [];      // { x, y, inX, inY, outX, outY }（文档坐标）
    let hover = null;      // 鼠标当前位置（文档坐标）
    let dragging = null;   // 正在拖手柄的锚点 { index, type:'out'|'in' }
    let pointerDownAt = null;
    let shapeStroke = null; // 椭圆/多边形拖拽状态

    function activeLayer() {
      return state.layers.find((l) => l.id === state.activeLayerId) || null;
    }

    function can() {
      const layer = state.layers.find((l) => l.id === state.activeLayerId);
      return !!(state.work && !state.cropMode && layer && !layer.locked);
    }

    /* 屏幕（client）坐标 → 文档坐标，按当前视图缩放与平移 */
    function toDoc(clientX, clientY) {
      const rect = els.canvasWrap.getBoundingClientRect();
      const scale = state.scale || 1;
      return { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale };
    }

    /* 钢笔与形状共用参数值，但各自的参数控件位于不同参数条中 */
    function paramInputs() {
      return tool === 'pen'
        ? { fill: els.penFill, stroke: els.penStroke, width: els.penWidth, widthVal: els.penWidthVal, filled: els.penFilled, stroked: els.penStroked }
        : { fill: els.vectorFill, stroke: els.vectorStroke, width: els.vectorWidth, widthVal: els.vectorWidthVal, filled: els.vectorFilled, stroked: els.vectorStroked };
    }

    function syncParamInputs() {
      const p = paramInputs();
      if (p.fill) p.fill.value = fillColor;
      if (p.stroke) p.stroke.value = strokeColor;
      if (p.width) { p.width.value = strokeWidth; D.updateFill(p.width); }
      if (p.widthVal) p.widthVal.textContent = `${strokeWidth}px`;
      if (p.filled) p.filled.checked = filled;
      if (p.stroked) p.stroked.checked = stroked;
    }

    function syncTools() {
      const blocked = !can();
      if (blocked) tool = 'none';
      /* 形状按钮禁用/高亮由 shapemenu 统一管理（类型按钮在参数条） */
      document.body.classList.toggle('vector-pen', tool === 'pen');
      document.body.classList.toggle('painting', tool !== 'none');
      syncActions();
      syncParamInputs();
      onToolChange(tool);
      els.penOverlay.hidden = !(tool === 'pen' && anchors.length);
      drawOverlay();
    }

    function syncActions() {
      const show = !state.cropMode && tool !== 'none';
      /* 钢笔归在画笔下：用画笔参数条里的 #penControls，不再显示形状参数条 */
      els.vectorActions.hidden = !(show && tool !== 'pen');
      els.vectorFillGroup.hidden = !(show && (tool === 'ellipse' || tool === 'polygon'));
    }

    function setTool(next) {
      const on = tool !== next;
      tool = on ? next : 'none';
      if (on && next !== 'none') onToolOpen();
      if (tool !== 'pen') { anchors = []; hover = null; dragging = null; }
      syncTools();
    }

    /* ---------- 覆盖层：在画布之上画出锚点、手柄与路径预览（不修改文档） ---------- */
    function drawOverlay() {
      const ov = els.penOverlay;
      if (!ov) return;
      if (tool !== 'pen' || !anchors.length) { ov.hidden = true; return; }
      ov.hidden = false;
      const scale = state.scale || 1;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ov.width = Math.round(els.canvas.clientWidth * dpr);
      ov.height = Math.round(els.canvas.clientHeight * dpr);
      ov.style.width = `${els.canvas.clientWidth}px`;
      ov.style.height = `${els.canvas.clientHeight}px`;
      const ctx = ov.getContext('2d');
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
      ctx.clearRect(0, 0, els.canvas.clientWidth / scale, els.canvas.clientHeight / scale);

      /* 路径 */
      ctx.beginPath();
      if (anchors.length) ctx.moveTo(anchors[0].x, anchors[0].y);
      for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i], b = anchors[i + 1];
        ctx.bezierCurveTo(a.x + a.outX, a.y + a.outY, b.x + b.inX, b.y + b.inY, b.x, b.y);
      }
      if (hover && !dragging) ctx.lineTo(hover.x, hover.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.5 / scale;
      ctx.stroke();

      /* 锚点与手柄 */
      anchors.forEach((a, i) => {
        if (a.outX || a.outY) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + a.outX, a.y + a.outY);
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.lineWidth = 1 / scale;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(a.x + a.outX, a.y + a.outY, 3.5 / scale, 0, Math.PI * 2);
          ctx.fillStyle = '#4da3ff'; ctx.fill();
        }
        if (a.inX || a.inY) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + a.inX, a.y + a.inY);
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(a.x + a.inX, a.y + a.inY, 3.5 / scale, 0, Math.PI * 2);
          ctx.fillStyle = '#4da3ff'; ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(a.x, a.y, (i === 0 ? 5 : 4) / scale, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? '#ffcf5e' : '#fff';
        ctx.fill();
        ctx.strokeStyle = '#222'; ctx.lineWidth = 1 / scale; ctx.stroke();
      });
    }

    /* ---------- 形状渲染：所有输出为覆盖整文档尺寸的新 raster 图层 ---------- */
    function newLayer(name) {
      const base = layers.baseLayer();
      const canvas = document.createElement('canvas');
      canvas.width = base.canvas.width;
      canvas.height = base.canvas.height;
      const layer = { canvas, name, isBase: false, type: 'raster',
        visible: true, opacity: 1, offsetX: 0, offsetY: 0, rotation: 0, scaleX: 1, scaleY: 1 };
      return layer;
    }

    function paintPath(ctx) {
      if (anchors.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(anchors[0].x, anchors[0].y);
      for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i], b = anchors[i + 1];
        ctx.bezierCurveTo(a.x + a.outX, a.y + a.outY, b.x + b.inX, b.y + b.inY, b.x, b.y);
      }
    }

    /* 保存路径数据，使矢量图层后续可改色重绘 */
    function attachVector(kind, commands, close = false) {
      const inserted = layers.activeLayer();
      if (inserted) {
        inserted.vector = {
          kind, commands, close: !!close,
          fill: fillColor, stroke: strokeColor, strokeWidth,
          filled, stroked, openStroke: !stroked
        };
      }
    }

    function commitPath(close) {
      if (anchors.length < 2) { anchors = []; syncTools(); return; }
      const layer = newLayer(close ? '路径（填充）' : '路径（描边）');
      const ctx = layer.canvas.getContext('2d');
      paintPath(ctx);
      if (close) {
        ctx.closePath();
        if (filled) { ctx.fillStyle = fillColor; ctx.fill(); }
        if (stroked) { ctx.strokeStyle = strokeColor; ctx.lineWidth = strokeWidth; ctx.lineJoin = 'round'; ctx.stroke(); }
      } else {
        ctx.strokeStyle = stroked ? strokeColor : fillColor;
        ctx.lineWidth = strokeWidth;
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke();
      }
      const commands = [['M', anchors[0].x, anchors[0].y]];
      for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i], b = anchors[i + 1];
        commands.push(['C', a.x + a.outX, a.y + a.outY, b.x + b.inX, b.y + b.inY, b.x, b.y]);
      }
      if (close) commands.push(['Z']);
      layers.addDrawnLayer(layer.canvas, layer.name);
      attachVector('path', commands, close);
      anchors = []; hover = null; dragging = null;
      syncTools();
    }

    function commitEllipse(x, y, w, h) {
      const layer = newLayer('椭圆');
      const ctx = layer.canvas.getContext('2d');
      const cx = x + w / 2, cy = y + h / 2;
      const rx = Math.abs(w / 2), ry = Math.abs(h / 2);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (filled) { ctx.fillStyle = fillColor; ctx.fill(); }
      if (stroked) { ctx.strokeStyle = strokeColor; ctx.lineWidth = strokeWidth; ctx.stroke(); }
      const k = 0.5522847498;
      const commands = [
        ['M', cx, cy - ry],
        ['C', cx + rx * k, cy - ry, cx + rx, cy - ry * k, cx + rx, cy],
        ['C', cx + rx, cy + ry * k, cx + rx * k, cy + ry, cx, cy + ry],
        ['C', cx - rx * k, cy + ry, cx - rx, cy + ry * k, cx - rx, cy],
        ['C', cx - rx, cy - ry * k, cx - rx * k, cy - ry, cx, cy - ry],
        ['Z']
      ];
      layers.addDrawnLayer(layer.canvas, layer.name);
      attachVector('ellipse', commands, true);
    }

    function commitLine(x1, y1, x2, y2) {
      const layer = newLayer('直线');
      const ctx = layer.canvas.getContext('2d');
      ctx.beginPath();
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.strokeStyle = stroked ? strokeColor : fillColor; ctx.lineWidth = strokeWidth;
      ctx.lineCap = 'round';
      ctx.stroke();
      layers.addDrawnLayer(layer.canvas, layer.name);
      attachVector('line', [['M', x1, y1], ['L', x2, y2]], false);
    }

    function commitPolygon(points, close) {
      const layer = newLayer(close ? '多边形' : '折线');
      const ctx = layer.canvas.getContext('2d');
      ctx.beginPath();
      points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      if (close) {
        ctx.closePath();
        if (filled) { ctx.fillStyle = fillColor; ctx.fill(); }
        if (stroked) { ctx.strokeStyle = strokeColor; ctx.lineWidth = strokeWidth; ctx.lineJoin = 'round'; ctx.stroke(); }
      } else {
        ctx.strokeStyle = stroked ? strokeColor : fillColor; ctx.lineWidth = strokeWidth; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
      }
      const commands = points.map((p, i) => [i ? 'L' : 'M', p.x, p.y]);
      if (close) commands.push(['Z']);
      layers.addDrawnLayer(layer.canvas, layer.name);
      attachVector('polygon', commands, close);
    }

    /* ---------- 指针事件 ---------- */
    function down(event) {
      if (tool === 'none' || event.button !== 0) return;
      if (document.body.classList.contains('pan-ready') || document.body.classList.contains('panning')) return;
      if (!can()) return;
      event.preventDefault();

      if (tool === 'pen') {
        const p = toDoc(event.clientX, event.clientY);
        /* 点起点附近 → 闭合 */
        if (anchors.length >= 3) {
          const first = anchors[0];
          const dist = Math.hypot(p.x - first.x, p.y - first.y) * (state.scale || 1);
          if (dist < 12) {
            commitPath(true); return;
          }
        }
        /* 检测点击手柄：刚创建、尚未释放且尚未拉出真实手柄（fresh）的锚点不参与命中检测 */
        const tol = 9 / (state.scale || 1);
        for (let i = 0; i < anchors.length; i++) {
          const a = anchors[i];
          if (a.fresh) continue;
          if (Math.hypot(p.x - (a.x + a.outX), p.y - (a.y + a.outY)) < tol) {
            dragging = { index: i, type: 'out', origin: p }; return;
          }
          if (Math.hypot(p.x - (a.x + a.inX), p.y - (a.y + a.inY)) < tol) {
            dragging = { index: i, type: 'in', origin: p }; return;
          }
        }
        /* 新增锚点：记录 fresh，释放时只在真正拉出手柄后转为普通可命中手柄 */
        anchors.push({ x: p.x, y: p.y, inX: 0, inY: 0, outX: 0, outY: 0, fresh: true });
        dragging = { index: anchors.length - 1, type: 'out', origin: p, fresh: true };
        drawOverlay();
        return;
      }

      if (tool === 'ellipse' || tool === 'line') {
        const p = toDoc(event.clientX, event.clientY);
        shapeStroke = { start: p, end: p };
        window.addEventListener('pointermove', moveShape);
        window.addEventListener('pointerup', upShape);
        window.addEventListener('pointercancel', upShape);
        return;
      }

      if (tool === 'polygon') {
        const p = toDoc(event.clientX, event.clientY);
        if (!shapeStroke) shapeStroke = { points: [] };
        if (shapeStroke.points.length >= 3) {
          const first = shapeStroke.points[0];
          if (Math.hypot(p.x - first.x, p.y - first.y) * (state.scale || 1) < 12) {
            const pts = shapeStroke.points; shapeStroke = null;
            commitPolygon(pts, true); return;
          }
        }
        shapeStroke.points.push(p);
      }
    }

    function move(event) {
      if (tool !== 'pen') return;
      const p = toDoc(event.clientX, event.clientY);
      hover = p;
      if (dragging) {
        const a = anchors[dragging.index];
        const dx = p.x - a.x, dy = p.y - a.y;
        if (dragging.type === 'out') { a.outX = dx; a.outY = dy; a.inX = -dx; a.inY = -dy; }
        else { a.inX = dx; a.inY = dy; a.outX = -dx; a.outY = -dy; }
      }
      drawOverlay();
    }

    /* 钢笔按下结束：清除拖拽状态，手柄不再跟随鼠标移动 */
    function up() {
      if (!dragging) return;
      const a = anchors[dragging.index];
      /* 只有真正拉出的手柄才转为普通手柄；纯点击创建的退化手柄继续被命中检测忽略 */
      if (a && a.fresh && (a.outX || a.outY || a.inX || a.inY)) a.fresh = false;
      dragging = null;
      drawOverlay();
    }

    function moveShape(event) {
      if (!shapeStroke) return;
      shapeStroke.end = toDoc(event.clientX, event.clientY);
    }

    function upShape() {
      window.removeEventListener('pointermove', moveShape);
      window.removeEventListener('pointerup', upShape);
      window.removeEventListener('pointercancel', upShape);
      if (!shapeStroke) return;
      const s = shapeStroke; shapeStroke = null;
      const x = Math.min(s.start.x, s.end.x), y = Math.min(s.start.y, s.end.y);
      const w = Math.abs(s.end.x - s.start.x), h = Math.abs(s.end.y - s.start.y);
      if (tool === 'ellipse' && w > 2 && h > 2) commitEllipse(x, y, w, h);
      if (tool === 'line' && (w > 2 || h > 2)) commitLine(s.start.x, s.start.y, s.end.x, s.end.y);
    }

    function dblclick(event) {
      if (tool === 'pen' && anchors.length >= 2) { event.preventDefault(); commitPath(false); }
      else if (tool === 'polygon' && shapeStroke && shapeStroke.points.length >= 2) {
        event.preventDefault();
        const pts = shapeStroke.points; shapeStroke = null; commitPolygon(pts, false);
      }
    }

    function keydown(event) {
      if (tool === 'none') return;
      /* 输入框 / 可编辑区域 / 弹窗打开时不处理锚点快捷键，避免误增删或提交路径 */
      const isTyping = (node) => !!(node && (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.isContentEditable));
      if (isTyping(event.target) || isTyping(document.activeElement)) return;
      /* 隐藏弹窗内部的 dialog 卡片自身没有 hidden 属性，必须按实际可见性判断 */
      const dialogOpen = [...document.querySelectorAll('.modal, [role="dialog"]')]
        .some((el) => !el.hidden && el.getClientRects().length > 0);
      if (dialogOpen) return;
      if (event.key === 'Enter') {
        if (tool === 'pen' && anchors.length >= 2) { event.preventDefault(); commitPath(false); }
        else if (tool === 'polygon' && shapeStroke && shapeStroke.points.length >= 2) {
          event.preventDefault(); const pts = shapeStroke.points; shapeStroke = null; commitPolygon(pts, false);
        }
      } else if (event.key === 'Escape') {
        anchors = []; shapeStroke = null; hover = null; dragging = null; syncTools();
      } else if ((event.key === 'Backspace' || event.key === 'Delete')) {
        if (tool === 'pen' && anchors.length) { event.preventDefault(); anchors.pop(); drawOverlay(); }
        else if (tool === 'polygon' && shapeStroke && shapeStroke.points.length) {
          event.preventDefault(); shapeStroke.points.pop();
        }
      }
    }

    function bind() {
      /* pen/ellipse/polygon/line 已收进形状下拉，点击由 shapemenu 统一处理，避免重复 toggle */
      els.vectorCancel.addEventListener('click', () => setTool('none'));
      els.canvas.addEventListener('pointerdown', down);
      els.canvas.addEventListener('pointermove', move);
      /* 钢笔拖拽（新锚点/手柄）必须在 pointerup/cancel 时结束，否则手柄会一直跟随鼠标 */
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      els.canvas.addEventListener('dblclick', dblclick);
      window.addEventListener('keydown', keydown);
      const bindParams = (p) => {
        if (!p || !p.fill) return;
        p.fill.addEventListener('input', () => { fillColor = p.fill.value; syncParamInputs(); });
        p.stroke.addEventListener('input', () => { strokeColor = p.stroke.value; syncParamInputs(); });
        p.width.addEventListener('input', () => {
          strokeWidth = D.clamp(Number(p.width.value), 1, 60);
          syncParamInputs();
        });
        p.filled.addEventListener('change', () => { filled = p.filled.checked; syncParamInputs(); });
        p.stroked.addEventListener('change', () => { stroked = p.stroked.checked; syncParamInputs(); });
      };
      bindParams({ fill: els.vectorFill, stroke: els.vectorStroke, width: els.vectorWidth, widthVal: els.vectorWidthVal, filled: els.vectorFilled, stroked: els.vectorStroked });
      bindParams({ fill: els.penFill, stroke: els.penStroke, width: els.penWidth, widthVal: els.penWidthVal, filled: els.penFilled, stroked: els.penStroked });
      renderer.subscribe(drawOverlay);
      layers.onChange(syncTools);
      D.updateFill(els.vectorWidth);
      syncTools();
    }

    return { bind, syncTools, stop: () => setTool('none'), isActive: () => tool !== 'none', setTool, currentTool: () => tool };
  };
})();
