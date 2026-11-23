/* 导出组件：按当前格式与画质输出完整分辨率图片 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createExporter = ({ state }) => {
    function exportImage(name) {
      if (!state.work) return;
      const isJpeg = state.format === 'jpeg';
      const isWebp = state.format === 'webp';
      const mime = isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : 'image/png';
      const ext = isJpeg ? 'jpg' : isWebp ? 'webp' : 'png';

      const out = document.createElement('canvas');
      out.width = state.work.width;
      out.height = state.work.height;
      const ctx = out.getContext('2d');

      if (isJpeg) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, out.width, out.height);
      }
      ctx.filter = D.buildFilter(state);
      if (state.layers.length) D.drawLayers(ctx, state, out.width, out.height);
      else ctx.drawImage(state.work, 0, 0);

      out.toBlob((blob) => {
        if (!blob) return;
        D.downloadBlob(blob, `${name || state.name}.${ext}`);
      }, mime, isJpeg || isWebp ? state.quality : undefined);
    }

    return { exportImage };
  };
})();
