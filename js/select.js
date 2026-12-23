/* 选择工具：点击画布按从上到下的顺序命中图层（像素级 Alpha 检测），选中指针下的图层 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createSelect = ({ els, state, layers, onToolOpen = () => {}, onToolChange = () => {} }) => {
    let active = false;
    /* 图层画布在被编辑时通常整体替换，因此以 canvas 对象为键缓存像素数据即可 */
    const alphaCache = new WeakMap();

    const isTyping = (node) => !!(node && (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.isContentEditable));
    function modalOpen() {
      return [...document.querySelectorAll('.modal, [role="dialog"]')]
        .some((el) => !el.hidden && el.getClientRects().length > 0);
    }

    function sync() {
      if (els.selectBtn) {
        els.selectBtn.classList.toggle('active', active);
        els.selectBtn.setAttribute('aria-pressed', String(active));
      }
      document.body.classList.toggle('selecting', active);
    }

    function setActive(next) {
      if (active === next) return;
      active = next;
      if (active) onToolOpen();
      sync();
      onToolChange();
    }

    function stop() { setActive(false); }

    function alphaAt(canvas, x, y) {
      try {
        let image = alphaCache.get(canvas);
        if (!image) {
          image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          alphaCache.set(canvas, image);
        }
        return image.data[(y * image.width + x) * 4 + 3];
      } catch {
        /* 跨域污染的画布无法读取像素，退化为按包围盒命中 */
        return 255;
      }
    }

    /* 屏幕坐标 → 文档坐标 → 图层本地坐标（反向抵消偏移、旋转与缩放） */
    function layerAt(clientX, clientY) {
      if (!state.work) return null;
      const rect = els.canvasWrap.getBoundingClientRect();
      const scale = state.scale || 1;
      if (!rect.width || !rect.height || !scale) return null;
      const docX = (clientX - rect.left) / scale;
      const docY = (clientY - rect.top) / scale;

      for (let i = state.layers.length - 1; i >= 0; i--) {
        const layer = state.layers[i];
        if (layer.isBase || !layer.visible || layer.opacity <= 0) continue;
        const width = layer.canvas.width * (layer.scaleX || 1);
        const height = layer.canvas.height * (layer.scaleY || 1);
        let x = docX - (layer.offsetX || 0);
        let y = docY - (layer.offsetY || 0);
        if (layer.rotation) {
          const rad = (-layer.rotation * Math.PI) / 180;
          const cx = width / 2;
          const cy = height / 2;
          const dx = x - cx;
          const dy = y - cy;
          x = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
          y = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
        }
        x /= (layer.scaleX || 1);
        y /= (layer.scaleY || 1);
        const px = Math.floor(x);
        const py = Math.floor(y);
        if (px < 0 || py < 0 || px >= layer.canvas.width || py >= layer.canvas.height) continue;
        if (alphaAt(layer.canvas, px, py) > 8) return layer;
      }
      /* 空白处视为选中背景（文档基底），保证“点击任意位置都有反馈” */
      return state.layers.find((layer) => layer.isBase) || state.layers[0] || null;
    }

    function bind() {
      if (els.selectBtn) els.selectBtn.addEventListener('click', () => setActive(!active));
      document.addEventListener('keydown', (event) => {
        if (event.key.toLowerCase() !== 'v' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
        if (isTyping(event.target) || isTyping(document.activeElement) || modalOpen() || !state.work) return;
        setActive(!active);
      });
      sync();
    }

    return { bind, sync, stop, setTool: setActive, isActive: () => active, hitTest: layerAt };
  };
})();
