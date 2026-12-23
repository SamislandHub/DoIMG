/* 选区工具：矩形/椭圆/套索/魔棒、羽化、反选、全选、取消与蚂蚁线覆盖层。
   选区以文档尺寸 alpha 画布表示，可由 D.Engine 约束所有绘制工具。 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createSelectionTool = ({ els, state, renderer, onToolOpen = () => {}, onToolChange = () => {} }) => {
    let active = false;
    let type = 'rect';
    let tolerance = 30;
    let drag = null;

    const $ = (id) => document.getElementById(id);
    const overlay = els.selectionOverlay || $('selectionOverlay');

    function toDoc(event) {
      const rect = els.canvasWrap.getBoundingClientRect();
      const scale = state.scale || 1;
      return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
    }

    function edgeFromMask(mask) {
      const w = mask.width, h = mask.height;
      const src = mask.getContext('2d').getImageData(0, 0, w, h).data;
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const dst = out.getContext('2d');
      const img = dst.createImageData(w, h);
      const d = img.data;
      const on = (x, y) => {
        if (x < 0 || y < 0 || x >= w || y >= h) return false;
        return src[(y * w + x) * 4 + 3] > 128;
      };
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          if (on(x, y) && (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1))) {
            d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = 230;
          }
        }
      }
      dst.putImageData(img, 0, 0);
      return out;
    }

    function draw() {
      if (!overlay) return;
      const sel = state.selection;
      if (!state.work || !sel || !sel.mask) {
        overlay.hidden = true;
        return;
      }
      const scale = state.scale || 1;
      const w = Math.max(1, Math.round(state.work.width * scale));
      const h = Math.max(1, Math.round(state.work.height * scale));
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w * dpr > 4096 || h * dpr > 4096) dpr = 1;
      overlay.hidden = false;
      overlay.style.width = `${w}px`;
      overlay.style.height = `${h}px`;
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(h * dpr);
      const ctx = overlay.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const mask = D.Engine.selectionMask(state) || sel.mask;

      /* 选区外半透明压暗 */
      const shade = document.createElement('canvas');
      shade.width = w; shade.height = h;
      const sctx = shade.getContext('2d');
      sctx.fillStyle = 'rgba(0,0,0,0.36)';
      sctx.fillRect(0, 0, w, h);
      sctx.globalCompositeOperation = 'destination-out';
      sctx.drawImage(mask, 0, 0, w, h);
      ctx.drawImage(shade, 0, 0);

      /* 蚂蚁线：由 mask 边缘生成，缓存于 selection 对象 */
      const key = `${sel.version || 0}:${sel.feather || 0}`;
      if (sel._edgeKey !== key || !sel._edge) {
        sel._edge = edgeFromMask(mask);
        sel._edgeKey = key;
      }
      ctx.save();
      ctx.shadowColor = '#000000';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 1;
      ctx.shadowOffsetY = 1;
      ctx.drawImage(sel._edge, 0, 0, w, h);
      ctx.restore();

      /* 正在拖拽的预览轮廓 */
      if (drag && drag.preview) {
        const p = drag.preview;
        ctx.save();
        ctx.strokeStyle = '#f0c98d';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        if (p.type === 'ellipse') ctx.ellipse(p.cx * scale, p.cy * scale, Math.abs(p.w * scale) / 2, Math.abs(p.h * scale) / 2, 0, 0, Math.PI * 2);
        else if (p.points) {
          p.points.forEach((pt, i) => (i ? ctx.lineTo(pt.x * scale, pt.y * scale) : ctx.moveTo(pt.x * scale, pt.y * scale)));
          if (p.closed) ctx.closePath();
        } else ctx.rect(p.x * scale, p.y * scale, p.w * scale, p.h * scale);
        ctx.stroke();
        ctx.restore();
      }
    }

    function sync() {
      if (els.selectRegionBtn) {
        els.selectRegionBtn.classList.toggle('active', active);
        els.selectRegionBtn.setAttribute('aria-pressed', String(active));
      }
      document.body.classList.toggle('selecting-region', active);
      if (els.extraActions) els.extraActions.hidden = !active;
      if (els.selectionActions) els.selectionActions.hidden = !active;
      if (els.magicTolGroup) els.magicTolGroup.hidden = !(active && type === 'magic');
      if (els.selectionTypes) {
        els.selectionTypes.querySelectorAll('[data-sel-type]').forEach((b) => b.classList.toggle('active', b.dataset.selType === type));
      }
      onToolChange();
      draw();
    }

    function setActive(next) {
      if (active === next) return;
      active = next;
      if (active) onToolOpen();
      sync();
    }

    function stop() { setActive(false); }

    function create(opts) {
      D.Engine.buildSelection(state, opts);
      renderer.render();
      draw();
      return state.selection;
    }

    function down(event) {
      if (!active || event.button !== 0 || !state.work) return;
      if (document.body.classList.contains('pan-ready') || document.body.classList.contains('panning')) return;
      if (event.target.closest('[data-handle]')) return;
      event.preventDefault();
      const p = toDoc(event);
      if (type === 'magic') {
        create({ type: 'magic', x: p.x, y: p.y, tolerance, canvas: D.Engine.compositeDocument(state) });
        return;
      }
      if (type === 'lasso') {
        drag = { type: 'lasso', points: [p], preview: { type: 'lasso', points: [p], closed: false } };
      } else {
        drag = { type, start: p, preview: { type, x: p.x, y: p.y, w: 0, h: 0, cx: p.x, cy: p.y } };
      }
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    }

    function move(event) {
      if (!drag) return;
      const p = toDoc(event);
      if (drag.type === 'lasso') {
        const last = drag.points[drag.points.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) >= 2) {
          drag.points.push(p);
          drag.preview.points = drag.points.slice();
        }
      } else {
        drag.preview = {
          type: drag.type,
          x: Math.min(drag.start.x, p.x), y: Math.min(drag.start.y, p.y),
          w: Math.abs(p.x - drag.start.x), h: Math.abs(p.y - drag.start.y),
          cx: (drag.start.x + p.x) / 2, cy: (drag.start.y + p.y) / 2
        };
      }
      draw();
    }

    function up() {
      if (!drag) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const finished = drag;
      drag = null;
      if (finished.type === 'lasso') {
        if (finished.points.length >= 3) create({ type: 'lasso', points: finished.points });
        else draw();
        return;
      }
      const p = finished.preview;
      if (p.w >= 2 && p.h >= 2) create({ type: finished.type, x: p.x, y: p.y, w: p.w, h: p.h });
      else draw();
    }

    function bind() {
      if (els.selectRegionBtn) els.selectRegionBtn.addEventListener('click', () => setActive(!active));
      els.canvasWrap.addEventListener('pointerdown', down);
      if (els.selectionTypes) {
        els.selectionTypes.addEventListener('click', (event) => {
          const btn = event.target.closest('[data-sel-type]');
          if (!btn) return;
          type = btn.dataset.selType;
          sync();
        });
      }
      const feather = $('selectionFeather');
      if (feather) {
        feather.addEventListener('input', () => {
          const val = Number(feather.value);
          $('selectionFeatherVal').textContent = `${val}px`;
          D.updateFill(feather);
          if (state.selection) { D.Engine.setFeather(state, val); renderer.render(); draw(); }
        });
      }
      const tol = $('magicTolerance');
      if (tol) {
        tol.addEventListener('input', () => {
          tolerance = Number(tol.value);
          $('magicToleranceVal').textContent = String(tolerance);
          D.updateFill(tol);
        });
      }
      const $id = (id) => $(id);
      $id('selectAllBtn').addEventListener('click', () => {
        if (state.work) create({ type: 'rect', x: 0, y: 0, w: state.work.width, h: state.work.height });
      });
      $id('invertSelBtn').addEventListener('click', () => { if (state.selection) { D.Engine.invertSelection(state); renderer.render(); draw(); } });
      $id('deselectBtn').addEventListener('click', () => { D.Engine.clearSelection(state); renderer.render(); draw(); });
      document.addEventListener('keydown', (event) => {
        const tag = document.activeElement && document.activeElement.tagName;
        const typing = tag === 'INPUT' || tag === 'TEXTAREA';
        if ((event.ctrlKey || event.metaKey) && !event.altKey) {
          const k = event.key.toLowerCase();
          if (k === 'd' && state.selection) { event.preventDefault(); D.Engine.clearSelection(state); renderer.render(); draw(); }
          else if (k === 'a' && state.work && !typing) { event.preventDefault(); create({ type: 'rect', x: 0, y: 0, w: state.work.width, h: state.work.height }); }
          else if (k === 'i' && event.shiftKey && state.selection) { event.preventDefault(); D.Engine.invertSelection(state); renderer.render(); draw(); }
          return;
        }
        if (!typing && event.key.toLowerCase() === 'm' && !event.repeat && !event.ctrlKey && !event.metaKey && state.work) {
          setActive(!active);
        }
      });
      renderer.subscribe(draw);
      sync();
    }

    return { bind, sync, stop, setTool: setActive, isActive: () => active, create, draw };
  };
})();
