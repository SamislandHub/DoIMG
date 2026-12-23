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
    guides: [],         // { id, axis: 'h'|'v', pos } pos 为原图像素
    selection: null,    // { type, mask, feather, points, version }
    symmetry: { mode: 'none', sectors: 6 },
    recentColors: ['#111111', '#ffffff', '#e74c3c', '#f39c12', '#2ecc71', '#3498db', '#9b59b6']
  });

  /* 按从底到顶的顺序绘制可见图层，供预览与导出复用；支持混合模式、蒙版与图层组 */
  D.drawLayers = (ctx, state, width, height) => {
    /* 文档尺寸以背景层为准，非背景图层按自身内容尺寸与偏移绘制 */
    const docW = state.work ? state.work.width : width;
    const docH = state.work ? state.work.height : height;
    const kx = width / docW;
    const ky = height / docH;
    const engine = D.Engine;
    const ordered = engine ? engine.flattenLayerOrder(state.layers) : (state.layers || []).map((layer) => ({ layer, groupOpacity: 1, groupBlend: 'source-over' }));
    ordered.forEach(({ layer, groupOpacity, groupBlend }) => {
      if (!layer.visible || layer.opacity <= 0 || !layer.canvas) return;
      const source = engine ? engine.composeLayer(layer) : layer.canvas;
      const alpha = D.clamp(layer.opacity * groupOpacity, 0, 1);
      const blend = layer.blend && layer.blend !== 'source-over' ? layer.blend : groupBlend;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (blend && blend !== 'source-over') ctx.globalCompositeOperation = blend;
      const w = layer.canvas.width * (layer.scaleX || 1) * kx;
      const h = layer.canvas.height * (layer.scaleY || 1) * ky;
      const x = (layer.offsetX || 0) * kx;
      const y = (layer.offsetY || 0) * ky;
      if (layer.rotation) {
        /* 图层角度：绕图层中心旋转，位置仍由偏移决定 */
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate((layer.rotation * Math.PI) / 180);
        ctx.drawImage(source, -w / 2, -h / 2, w, h);
      } else {
        ctx.drawImage(source, x, y, w, h);
      }
      ctx.restore();
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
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

  /* 统一的文档渲染流程：先把所有可见图层合成到离屏画布，再对合成结果整体应用滤镜。
     preview 与导出共用，避免 Canvas filter 作用于每次 drawImage 造成逐层钳位差异。
     opts.background：合成前铺垫底色（JPG 白底），该底色同样参与滤镜。 */
  D.renderDocument = (ctx, state, width, height, opts = {}) => {
    if (!state.work) return;
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (opts.background) {
      octx.fillStyle = opts.background;
      octx.fillRect(0, 0, w, h);
    }
    if (state.layers && state.layers.length) D.drawLayers(octx, state, w, h);
    else octx.drawImage(state.work, 0, 0, w, h);

    const filter = D.buildFilter(state);
    const supported = typeof D.canvasFilterSupported === 'function'
      ? D.canvasFilterSupported()
      : ('filter' in ctx);
    if (!supported && filter && typeof D.applyFilterFallback === 'function') {
      D.applyFilterFallback(off, filter);
    }
    ctx.save();
    ctx.filter = supported ? filter : 'none';
    ctx.drawImage(off, 0, 0);
    ctx.restore();
  };
})();
