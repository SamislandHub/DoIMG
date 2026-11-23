/* 渲染层：按视图缩放把编辑结果绘制到展示画布，并在渲染后广播 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  const MAX_SIDE = 8192;

  D.createRenderer = ({ els, state }) => {
    const listeners = new Set();

    /* 适配窗口时的缩放比：只缩小、不放大 */
    function measureFit() {
      const vp = els.stageViewport;
      if (!state.work || !vp.clientWidth || !vp.clientHeight) return 1;
      const style = getComputedStyle(vp);
      const availW = Math.max(
        vp.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        40
      );
      const availH = Math.max(
        vp.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
        40
      );
      return Math.min(availW / state.work.width, availH / state.work.height, 1);
    }

    function render() {
      if (!state.work) {
        listeners.forEach((fn) => fn());
        return;
      }

      const fit = measureFit();
      state.fitScale = fit;

      const wanted = state.zoom === 'fit' ? fit : Number(state.zoom) || fit;
      const limit = Math.min(MAX_SIDE / state.work.width, MAX_SIDE / state.work.height);
      const scale = D.clamp(wanted, 0.02, Math.max(limit, 0.02));

      const width = Math.max(1, Math.round(state.work.width * scale));
      const height = Math.max(1, Math.round(state.work.height * scale));
      state.scale = width / state.work.width;

      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (width * dpr > 4096 || height * dpr > 4096) dpr = 1;

      const canvas = els.canvas;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = state.scale < 2;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, width, height);
      ctx.filter = D.buildFilter(state);
      if (state.layers.length) D.drawLayers(ctx, state, width, height);
      else ctx.drawImage(state.work, 0, 0, width, height);

      els.canvasWrap.style.width = `${width}px`;
      els.canvasWrap.style.height = `${height}px`;
      els.canvasWrap.style.transform = `translate(${state.panX || 0}px, ${state.panY || 0}px)`;
      els.zoomValue.textContent = `${Math.round(state.scale * 100)}%`;

      listeners.forEach((fn) => fn());
    }

    function subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    return { render, subscribe, measureFit };
  };
})();
