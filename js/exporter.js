/* 导出组件：按当前格式与画质输出完整分辨率图片 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  const EXT_BY_MIME = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp'
  };
  const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

  /* 特性检测：旧 Safari 有 ctx 但没有 filter，设置后读回仍为 none，需惰性缓存结果 */
  let filterSupported;
  function canvasFilterSupported() {
    if (filterSupported === undefined) {
      try {
        const ctx = document.createElement('canvas').getContext('2d');
        /* 先确认原型上确有该属性：否则给普通对象赋值会读到刚才写入的字符串，误判为支持 */
        if (!('filter' in ctx)) {
          filterSupported = false;
        } else {
          ctx.filter = 'brightness(100%)';
          filterSupported = typeof ctx.filter === 'string' && ctx.filter !== '' && ctx.filter !== 'none';
        }
      } catch {
        filterSupported = false;
      }
    }
    return filterSupported;
  }

  /* 兼容 brightness(50%) 与 brightness(1.5) 两种写法 */
  function amount(raw) {
    const value = parseFloat(raw);
    if (!Number.isFinite(value)) return 0;
    return /%/.test(raw) ? value / 100 : value;
  }

  /* 合成两个 3×4 仿射矩阵：先应用 earlier，再应用 later */
  function compose(later, earlier) {
    const out = new Array(12);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        out[row * 4 + col] =
          later[row * 4] * earlier[col] +
          later[row * 4 + 1] * earlier[4 + col] +
          later[row * 4 + 2] * earlier[8 + col];
      }
      out[row * 4 + 3] =
        later[row * 4] * earlier[3] +
        later[row * 4 + 1] * earlier[7] +
        later[row * 4 + 2] * earlier[11] +
        later[row * 4 + 3];
    }
    return out;
  }

  /* 把 D.buildFilter(state) 产生的 CSS filter 串解析为单个仿射矩阵，顺序与 CSS 一致 */
  function filterMatrix(filterString) {
    let matrix = IDENTITY.slice();
    const tokens = String(filterString || '').match(/[a-z-]+\([^)]*\)/gi) || [];
    tokens.forEach((token) => {
      const open = token.indexOf('(');
      const name = token.slice(0, open).toLowerCase();
      const raw = token.slice(open + 1, -1).trim();
      let m = null;
      if (name === 'brightness') {
        const v = Math.max(0, amount(raw));
        m = [v, 0, 0, 0, 0, v, 0, 0, 0, 0, v, 0];
      } else if (name === 'contrast') {
        const v = Math.max(0, amount(raw));
        const offset = 127.5 * (1 - v);
        m = [v, 0, 0, offset, 0, v, 0, offset, 0, 0, v, offset];
      } else if (name === 'saturate') {
        const s = Math.max(0, amount(raw));
        m = [
          0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0,
          0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0,
          0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0
        ];
      } else if (name === 'hue-rotate') {
        const rad = (parseFloat(raw) || 0) * Math.PI / 180;
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        m = [
          0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0,
          0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0,
          0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0
        ];
      } else if (name === 'grayscale' || name === 'sepia') {
        const a = Math.min(1, Math.max(0, amount(raw)));
        if (name === 'grayscale') {
          m = [
            1 - a + 0.2126 * a, 0.7152 * a, 0.0722 * a, 0,
            0.2126 * a, 1 - a + 0.7152 * a, 0.0722 * a, 0,
            0.2126 * a, 0.7152 * a, 1 - a + 0.0722 * a, 0
          ];
        } else {
          m = [
            1 - a + 0.393 * a, 0.769 * a, 0.189 * a, 0,
            0.349 * a, 1 - a + 0.686 * a, 0.168 * a, 0,
            0.272 * a, 0.534 * a, 1 - a + 0.131 * a, 0
          ];
        }
      } else if (name === 'invert') {
        const a = Math.min(1, Math.max(0, amount(raw)));
        /* 像素按 0~255 计算，常量项须乘以 255（其余滤镜均为比例矩阵，无此问题） */
        m = [1 - 2 * a, 0, 0, 255 * a, 0, 1 - 2 * a, 0, 255 * a, 0, 0, 1 - 2 * a, 255 * a];
      }
      if (m) matrix = compose(m, matrix);
    });
    return matrix;
  }

  /* 无 ctx.filter 时的像素级后备：对整张画布近似应用亮度/对比度/饱和度/色相与预设 */
  D.applyFilterFallback = function applyFilterFallback(canvas, filterString) {
    const m = filterMatrix(filterString);
    if (m.every((value, index) => Math.abs(value - IDENTITY[index]) < 1e-6)) return;
    const ctx = canvas.getContext('2d');
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;
    const clamp = (value) => value < 0 ? 0 : value > 255 ? 255 : value;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      data[i] = clamp(m[0] * r + m[1] * g + m[2] * b + m[3]);
      data[i + 1] = clamp(m[4] * r + m[5] * g + m[6] * b + m[7]);
      data[i + 2] = clamp(m[8] * r + m[9] * g + m[10] * b + m[11]);
    }
    ctx.putImageData(image, 0, 0);
  };
  D.canvasFilterSupported = canvasFilterSupported;

  D.createExporter = ({ state }) => {
    function exportImage(name) {
      if (!state.work) return;
      const isJpeg = state.format === 'jpeg';
      const isWebp = state.format === 'webp';
      const mime = isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : 'image/png';
      let ext = isJpeg ? 'jpg' : isWebp ? 'webp' : 'png';

      const out = document.createElement('canvas');
      out.width = state.work.width;
      out.height = state.work.height;
      const ctx = out.getContext('2d');
      /* 与预览共用同一条渲染流程：先合成全部图层（JPG 含白底），再对整体应用调整/滤镜 */
      D.renderDocument(ctx, state, out.width, out.height, { background: isJpeg ? '#ffffff' : null });

      out.toBlob((blob) => {
        if (!blob) {
          console.error('[DoIMG] 图片导出失败：浏览器未生成图片数据');
          if (typeof window.alert === 'function') window.alert('图片导出失败，请重试或更换格式');
          return;
        }
        /* 浏览器不支持 WebP 编码时会静默回退为 PNG，必须按真实 MIME 修正扩展名 */
        const actualType = (blob.type || '').split(';')[0].trim().toLowerCase();
        const actualExt = EXT_BY_MIME[actualType];
        if (actualExt && actualExt !== ext) {
          console.warn(`[DoIMG] 浏览器实际返回 ${actualType}，导出扩展名由 .${ext} 修正为 .${actualExt}`);
          ext = actualExt;
        } else if (isWebp && !actualExt) {
          console.warn('[DoIMG] 浏览器未返回可识别的图片类型，导出文件扩展名可能与实际编码不一致');
        }
        D.downloadBlob(blob, `${name || state.name}.${ext}`);
      }, mime, isJpeg || isWebp ? state.quality : undefined);
    }

    return { exportImage };
  };
})();
