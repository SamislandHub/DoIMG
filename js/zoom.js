/* 缩放组件：适配窗口、百分比缩放、快捷键入口与视图栏状态 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  /* 与渲染器一致的最小缩放档：低于 5% 时仍可缩小到 2%，到顶后不再继续 */
  const MIN_SCALE = 0.02;
  const STEPS = [MIN_SCALE, 0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];

  D.createZoom = ({ els, state, renderer, onViewChange = () => {} }) => {
    function maxScale() {
      if (!state.work) return 8;
      return Math.max(1, Math.min(8, 7000 / state.work.width, 7000 / state.work.height));
    }

    function applyPan() {
      els.canvasWrap.style.transform = `translate(${state.panX}px, ${state.panY}px)`;
      onViewChange();
    }

    /* 缩放时让锚点（默认视口中心）保持指向同一处画面 */
    function apply(next, anchor) {
      if (!state.work || state.cropMode) return;
      const vp = els.stageViewport;
      const vpRect = vp.getBoundingClientRect();
      const before = els.canvasWrap.getBoundingClientRect();
      const bx = anchor ? anchor.x : vpRect.left + vp.clientWidth / 2;
      const by = anchor ? anchor.y : vpRect.top + vp.clientHeight / 2;
      const fx = before.width ? D.clamp((bx - before.left) / before.width, 0, 1) : 0.5;
      const fy = before.height ? D.clamp((by - before.top) / before.height, 0, 1) : 0.5;

      state.zoom = next === 'fit' ? 'fit' : D.clamp(Number(next), MIN_SCALE, maxScale());
      renderer.render();

      /* 缩放后调整平移量，让锚点仍指向同一处画面 */
      const after = els.canvasWrap.getBoundingClientRect();
      state.panX += bx - (after.left + fx * after.width);
      state.panY += by - (after.top + fy * after.height);
      applyPan();
    }

    /* 滚轮缩放：按 0.5 / 1 倍档位步进，以光标所在位置为锚点 */
    const WHEEL_STEPS = [MIN_SCALE, 0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8];

    function nextStep(current, direction) {
      const usable = WHEEL_STEPS.filter((step) => step <= maxScale() + 1e-6);
      if (!usable.length) return D.clamp(current, MIN_SCALE, maxScale());
      if (direction > 0) {
        return usable.find((step) => step > current + 0.001) || usable[usable.length - 1];
      }
      /* 已在最小档：保持当前值，onWheel 会跳过 apply，避免反而放大 */
      if (current <= usable[0] + 0.001) return current;
      return [...usable].reverse().find((step) => step < current - 0.001) || usable[0];
    }

    function onWheel(event) {
      if (!state.work || state.cropMode) return;
      event.preventDefault();
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      if (!delta) return;
      const current = state.scale || 1;
      const next = nextStep(current, delta < 0 ? 1 : -1);
      if (Math.abs(next - current) < 0.001) return;
      apply(next, { x: event.clientX, y: event.clientY });
    }

    /* ---------- 空格 + 拖动平移 ---------- */
    let spaceHeld = false;
    let panStart = null;

    function setSpace(held) {
      if (spaceHeld === held) return;
      spaceHeld = held;
      document.body.classList.toggle('pan-ready', held);
      if (!held) endPan();
    }

    function canPan() {
      return !!state.work && !state.cropMode && !document.querySelector('.modal:not([hidden])');
    }

    function isFormField(target) {
      return !!(target && target.closest && target.closest('input, textarea, select, [contenteditable="true"], button, [role="button"]'));
    }

    function onKeyDown(event) {
      if (event.code !== 'Space' || event.repeat) return;
      if (!canPan() || isFormField(event.target)) return;
      event.preventDefault();
      setSpace(true);
    }

    function onKeyUp(event) {
      if (event.code === 'Space') setSpace(false);
    }

    function onPanDown(event) {
      if (!spaceHeld || event.button !== 0 || !canPan()) return;
      event.preventDefault();
      panStart = {
        x: event.clientX,
        y: event.clientY,
        panX: state.panX,
        panY: state.panY
      };
      document.body.classList.add('panning');
      window.addEventListener('pointermove', onPanMove);
      window.addEventListener('pointerup', endPan);
      window.addEventListener('pointercancel', endPan);
    }

    function onPanMove(event) {
      if (!panStart) return;
      state.panX = panStart.panX + (event.clientX - panStart.x);
      state.panY = panStart.panY + (event.clientY - panStart.y);
      applyPan();
    }

    function endPan() {
      panStart = null;
      document.body.classList.remove('panning');
      window.removeEventListener('pointermove', onPanMove);
      window.removeEventListener('pointerup', endPan);
      window.removeEventListener('pointercancel', endPan);
    }

    function zoomIn() {
      const current = state.scale || 1;
      apply(STEPS.find((step) => step > current + 0.001) || maxScale());
    }

    function zoomOut() {
      const current = state.scale || 1;
      const lower = STEPS.filter((step) => step < current - 0.001);
      /* 已在最小档：不再 apply，避免低于 5% 时反而跳回 5% */
      if (!lower.length) return;
      apply(lower[lower.length - 1]);
    }

    function fit() {
      /* 适配窗口不做锚点补偿：直接归零平移后渲染，避免放大后画布大幅偏移 */
      if (!state.work || state.cropMode) return;
      state.zoom = 'fit';
      state.panX = 0;
      state.panY = 0;
      renderer.render();
      applyPan();
    }

    function actual() {
      apply(1);
    }

    function bind() {
      els.zoomIn.addEventListener('click', zoomIn);
      els.zoomOut.addEventListener('click', zoomOut);
      els.fitBtn.addEventListener('click', fit);
      els.zoomValue.addEventListener('click', actual);
      els.stageViewport.addEventListener('wheel', onWheel, { passive: false });
      els.stageViewport.addEventListener('pointerdown', onPanDown);
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', () => setSpace(false));
    }

    return { bind, zoomIn, zoomOut, fit, actual };
  };
})();
