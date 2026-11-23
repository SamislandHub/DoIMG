/* 标尺与辅助线：刻度绘制、从标尺拖出辅助线、拖动/删除与显示开关 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  const RULER_SIZE = 22;
  const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];

  D.createGuides = ({ els, state, renderer }) => {
    let frame = 0;
    let drag = null;
    let seq = 0;

    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        draw();
      });
    }

    function canvasScale() {
      if (!state.work || !els.canvasWrap.clientWidth) return 0;
      return els.canvasWrap.clientWidth / state.work.width;
    }

    /* ---------- 标尺刻度 ---------- */
    function pickStep(scale) {
      return STEPS.find((step) => step * scale >= 64) || STEPS[STEPS.length - 1];
    }

    function drawRuler(canvas, horizontal, scale, origin, length, extent) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      /* 标尺有 1px 边框，画布 CSS 尺寸比 RULER_SIZE 小，按实际尺寸绘制避免刻度与画布线错位 */
      const size = horizontal ? (canvas.clientHeight || RULER_SIZE) : (canvas.clientWidth || RULER_SIZE);
      const w = horizontal ? length : size;
      const h = horizontal ? size : length;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const step = pickStep(scale);
      const minor = step / 5;
      const span = minor * scale;
      let k = Math.floor((0 - origin) / span);

      ctx.strokeStyle = 'rgba(240, 232, 220, 0.22)';
      ctx.fillStyle = '#7d7365';
      ctx.font = '9px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'top';
      ctx.lineWidth = 1;

      for (; ; k += 1) {
        const pos = origin + k * minor * scale;
        if (pos > length + 1) break;
        if (pos < -1) continue;
        const major = k % 5 === 0;
        const px = Math.round(pos) + 0.5;
        ctx.beginPath();
        if (horizontal) {
          ctx.moveTo(px, RULER_SIZE);
          ctx.lineTo(px, size - (major ? 8 : 4));
        } else {
          ctx.moveTo(size, px);
          ctx.lineTo(size - (major ? 8 : 4), px);
        }
        ctx.stroke();

        if (!major) continue;
        const label = String(Math.round(k * minor));
        if (horizontal) {
          ctx.textAlign = 'left';
          ctx.fillText(label, px + 3, 4);
        } else {
          ctx.save();
          ctx.translate(4, px - 3);
          ctx.rotate(-Math.PI / 2);
          ctx.textAlign = 'left';
          ctx.fillText(label, 0, 0);
          ctx.restore();
        }
      }
    }

    /* 画布范围提示线用覆盖层画在标尺内侧边框上，避免被 1px 边框挤得看起来偏上 */
    function syncRange(startX, endX, startY, endY) {
      const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
      const maxX = els.rulerH.clientWidth;
      const maxY = els.rulerV.clientHeight;
      const left = clamp(startX, 0, maxX);
      const right = clamp(endX, 0, maxX);
      const top = clamp(startY, 0, maxY);
      const bottom = clamp(endY, 0, maxY);
      els.rangeH.style.left = `${Math.round(left)}px`;
      els.rangeH.style.width = `${Math.max(1, Math.round(right - left))}px`;
      els.rangeV.style.top = `${Math.round(top)}px`;
      els.rangeV.style.height = `${Math.max(1, Math.round(bottom - top))}px`;
    }

    function draw() {
      const active = !!state.work && state.showRulers;
      els.rulerWrap.hidden = !active;
      els.guideLayer.hidden = !state.work || !state.showGuides;
      if (!active) return;

      const scale = canvasScale();
      if (!scale) return;

      const canvasRect = els.canvasWrap.getBoundingClientRect();
      const hRect = els.rulerH.getBoundingClientRect();
      const vRect = els.rulerV.getBoundingClientRect();
      if (!hRect.width || !vRect.height) return;

      drawRuler(els.rulerHCanvas, true, scale, canvasRect.left - hRect.left, hRect.width, state.work.width);
      drawRuler(els.rulerVCanvas, false, scale, canvasRect.top - vRect.top, vRect.height, state.work.height);

      const startX = canvasRect.left - hRect.left;
      const startY = canvasRect.top - vRect.top;
      syncRange(startX, startX + state.work.width * scale, startY, startY + state.work.height * scale);
    }

    /* ---------- 辅助线 ---------- */
    function syncGuides() {
      const layer = els.guideLayer;
      if (!state.work) {
        layer.textContent = '';
        return;
      }
      const scale = canvasScale();
      if (!scale) return;

      /* 辅助线允许停在画布外，这里不再按画布范围裁剪 */

      /* 辅助线为舞台级叠加层：按画布在舞台中的偏移换算位置，线条通栏 */
      const canvasRect = els.canvasWrap.getBoundingClientRect();
      const stageRect = els.stage.getBoundingClientRect();
      const offsetX = canvasRect.left - stageRect.left;
      const offsetY = canvasRect.top - stageRect.top;

      const alive = new Set();
      state.guides.forEach((guide) => {
        let el = layer.querySelector(`[data-id="${guide.id}"]`);
        if (!el) {
          el = document.createElement('div');
          el.className = `guide guide-${guide.axis}`;
          el.dataset.id = guide.id;
          layer.appendChild(el);
        }
        if (guide.axis === 'h') el.style.top = `${offsetY + guide.pos * scale}px`;
        else el.style.left = `${offsetX + guide.pos * scale}px`;
        alive.add(String(guide.id));
      });

      [...layer.children].forEach((el) => {
        if (!alive.has(el.dataset.id)) el.remove();
      });
    }

    function removeGuide(id) {
      state.guides = state.guides.filter((guide) => guide.id !== id);
      syncGuides();
    }

    function pointToImage(clientX) {
      const rect = els.canvasWrap.getBoundingClientRect();
      return { rect, scale: canvasScale() };
    }

    function onMove(event) {
      if (!drag) return;
      const { rect, scale } = pointToImage(event.clientX);
      if (!scale) return;
      const guide = drag.guide;
      const value = guide.axis === 'v'
        ? (event.clientX - rect.left) / scale
        : (event.clientY - rect.top) / scale;
      guide.pos = value;
      syncGuides();
    }

    /* 拖到对应标尺上松手即删除；画布外的其他位置可以保留 */
    function atRuler(guide) {
      if (!state.showRulers) return false;
      const scale = canvasScale();
      if (!scale) return false;
      const canvasRect = els.canvasWrap.getBoundingClientRect();
      const stageRect = els.stage.getBoundingClientRect();
      if (guide.axis === 'h') {
        return canvasRect.top - stageRect.top + guide.pos * scale <= RULER_SIZE;
      }
      return canvasRect.left - stageRect.left + guide.pos * scale <= RULER_SIZE;
    }

    function endDrag() {
      if (!drag) return;
      const guide = drag.guide;
      drag = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      if (atRuler(guide)) removeGuide(guide.id);
    }

    function startDrag(guide, event) {
      drag = { guide };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
      onMove(event);
    }

    function createFromRuler(axis, event) {
      if (!state.work || state.cropMode || event.button !== 0) return;
      event.preventDefault();
      if (!state.showGuides) {
        state.showGuides = true;
        syncButtons();
      }
      const guide = { id: ++seq, axis, pos: 0 };
      state.guides.push(guide);
      startDrag(guide, event);
    }

    /* 辅助线只能从标尺拖出，画布外空白区域不再创建 */
    function onLayerDown(event) {
      const el = event.target.closest('.guide');
      if (!el || !state.work || state.cropMode) return;
      const guide = state.guides.find((item) => String(item.id) === el.dataset.id);
      if (!guide) return;
      event.preventDefault();
      startDrag(guide, event);
    }

    function onLayerDblClick(event) {
      const el = event.target.closest('.guide');
      if (el) removeGuide(Number(el.dataset.id));
    }

    /* ---------- 显示开关 ---------- */
    function syncButtons() {
      els.rulerToggle.classList.toggle('is-on', state.showRulers);
      els.guideToggle.classList.toggle('is-on', state.showGuides);
      els.rulerToggle.setAttribute('aria-pressed', String(state.showRulers));
      els.guideToggle.setAttribute('aria-pressed', String(state.showGuides));
    }

    function toggleRulers() {
      state.showRulers = !state.showRulers;
      syncButtons();
      draw();
    }

    function toggleGuides() {
      state.showGuides = !state.showGuides;
      syncButtons();
      syncGuides();
      draw();
    }

    function bind() {
      els.rulerToggle.addEventListener('click', toggleRulers);
      els.guideToggle.addEventListener('click', toggleGuides);
      els.rulerH.addEventListener('pointerdown', (event) => createFromRuler('h', event));
      els.rulerV.addEventListener('pointerdown', (event) => createFromRuler('v', event));
      els.guideLayer.addEventListener('pointerdown', onLayerDown);
      els.guideLayer.addEventListener('dblclick', onLayerDblClick);
      els.stageViewport.addEventListener('scroll', () => {
        syncGuides();
        schedule();
      }, { passive: true });
      window.addEventListener('resize', () => {
        syncGuides();
        schedule();
      });
      renderer.subscribe(() => {
        syncGuides();
        schedule();
        syncButtons();
      });
      syncButtons();
    }

    function refresh() {
      syncGuides();
      schedule();
    }

    return { bind, toggleRulers, toggleGuides, syncGuides, draw, refresh };
  };
})();
