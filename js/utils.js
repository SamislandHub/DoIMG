/* 通用工具：数值约束、画布复制、文件下载 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.clamp = (value, min, max) => Math.min(Math.max(value, min), max);

  D.cloneCanvas = (source) => {
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d').drawImage(source, 0, 0);
    return canvas;
  };

  D.downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
})();
