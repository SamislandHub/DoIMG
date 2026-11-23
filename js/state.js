/* 状态层：编辑状态、调整默认值与滤镜预设 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.DEFAULTS = Object.freeze({ brightness: 100, contrast: 100, saturation: 100, hue: 0 });

  D.PRESETS = Object.freeze({
    none: '',
    mono: 'grayscale(1) contrast(1.06)',
    film: 'sepia(0.3) saturate(0.85) contrast(1.1) brightness(1.03)',
    pale: 'saturate(0.7) brightness(1.1) contrast(0.92)',
    cool: 'saturate(1.1) hue-rotate(-8deg) brightness(1.02) contrast(1.04)',
    warm: 'sepia(0.18) saturate(1.25) hue-rotate(4deg)',
    invert: 'invert(1)'
  });

  D.createState = () => ({
    source: null,       // 原图，用于重置与对比
    work: null,         // 当前图层画布，尺寸与文档一致
    layers: [],         // 图层，数组顺序为从底到顶
    activeLayerId: null,
    name: 'image',
    adjustments: { ...D.DEFAULTS },
    preset: 'none',
    cropMode: false,
    cropRect: null,     // 展示坐标下的裁剪框
    format: 'png',
    quality: 0.92,
    scale: 1,           // 展示像素 / 原图像素
    zoom: 'fit',        // 'fit' 或数字倍率
    fitScale: 1,        // 适配窗口时的缩放比
    panX: 0,            // 空格平移的画布偏移（屏幕像素）
    panY: 0,
    showRulers: true,
    showGuides: true,
    guides: []          // { id, axis: 'h'|'v', pos } pos 为原图像素
  });

  /* 按从底到顶的顺序绘制可见图层，供预览与导出复用 */
  D.drawLayers = (ctx, state, width, height) => {
    /* 文档尺寸以背景层为准，非背景图层按自身内容尺寸与偏移绘制 */
    const docW = state.work ? state.work.width : width;
    const docH = state.work ? state.work.height : height;
    const kx = width / docW;
    const ky = height / docH;
    (state.layers || []).forEach((layer) => {
      if (!layer.visible || layer.opacity <= 0) return;
      ctx.globalAlpha = layer.opacity;
      const w = layer.canvas.width * (layer.scaleX || 1) * kx;
      const h = layer.canvas.height * (layer.scaleY || 1) * ky;
      const x = (layer.offsetX || 0) * kx;
      const y = (layer.offsetY || 0) * ky;
      if (layer.rotation) {
        /* 图层角度：绕图层中心旋转，位置仍由偏移决定 */
        ctx.save();
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        ctx.drawImage(layer.canvas, -w / 2, -h / 2, w, h);
        ctx.restore();
        return;
      }
      ctx.drawImage(layer.canvas, x, y, w, h);
    });
    ctx.globalAlpha = 1;
  };

  D.buildFilter = (state) => {
    const a = state.adjustments;
    return [
      `brightness(${a.brightness}%)`,
      `contrast(${a.contrast}%)`,
      `saturate(${a.saturation}%)`,
      `hue-rotate(${a.hue}deg)`,
      D.PRESETS[state.preset] || ''
    ].join(' ').trim();
  };
})();
