/* 导入组件：文件选择、拖拽、粘贴与图片解码 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createImporter = ({ els, state, renderer, layers, onLoaded }) => {
    function setLoaded(loaded) {
      D.setLoaded(els, loaded);
    }

    function loadImageElement(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          resolve(img);
          URL.revokeObjectURL(url);
        };
        img.onerror = () => {
          reject(new Error('图片解码失败'));
          URL.revokeObjectURL(url);
        };
        img.src = url;
      });
    }

    async function loadFile(file) {
      if (!file || !file.type.startsWith('image/')) return;

      let bitmap;
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        bitmap = await loadImageElement(file);
      }

      const base = document.createElement('canvas');
      base.width = bitmap.width;
      base.height = bitmap.height;
      base.getContext('2d').drawImage(bitmap, 0, 0);
      if (bitmap.close) bitmap.close();

      state.source = base;
      layers.reset(D.cloneCanvas(base), '背景');
      state.name = (file.name || 'image').replace(/\.[^.]+$/, '') || 'image';
      state.adjustments = { ...D.DEFAULTS };
      state.preset = 'none';

      setLoaded(true);
      onLoaded();
      renderer.render();
    }

    function openPicker() {
      els.fileInput.click();
    }

    function bind() {
      els.openBtn.addEventListener('click', openPicker);

      els.fileInput.addEventListener('change', () => {
        const file = els.fileInput.files && els.fileInput.files[0];
        if (file) loadFile(file);
        els.fileInput.value = '';
      });

      window.addEventListener('paste', (event) => {
        const items = event.clipboardData ? [...event.clipboardData.items] : [];
        const item = items.find((entry) => entry.type.startsWith('image/'));
        if (!item) return;
        event.preventDefault();
        loadFile(item.getAsFile());
      });

      let dragDepth = 0;
      const hasFiles = (event) => event.dataTransfer && [...event.dataTransfer.types].includes('Files');

      document.addEventListener('dragenter', (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        dragDepth += 1;
        document.body.classList.add('dragging');
      });
      document.addEventListener('dragover', (event) => {
        if (hasFiles(event)) event.preventDefault();
      });
      document.addEventListener('dragleave', (event) => {
        if (!hasFiles(event)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (!dragDepth) document.body.classList.remove('dragging');
      });
      document.addEventListener('drop', (event) => {
        event.preventDefault();
        dragDepth = 0;
        document.body.classList.remove('dragging');
        const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
        if (file) loadFile(file);
      });
    }

    return { bind, openPicker };
  };
})();
