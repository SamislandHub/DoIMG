/* 导入组件：文件选择、拖拽、粘贴与图片解码 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  /* 代次计数：每次 loadFile 调用递增，过期的异步解码结果一律丢弃，避免慢的旧图覆盖新文档 */
  let loadSeq = 0;

  /* 判断粘贴事件目标（或其祖先）是否为可输入文本的区域 */
  function isTextEntry(node) {
    if (!node || node.nodeType !== 1) return false;
    return !!(node.isContentEditable || (node.closest && node.closest('input, textarea, [contenteditable]')));
  }

  function reportLoadError(err) {
    const message = (err && err.message) || String(err || '未知错误');
    console.error('[DoIMG] 图片加载失败：', err);
    if (typeof window.alert === 'function') window.alert(`图片加载失败：${message}`);
  }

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
      const seq = ++loadSeq;
      if (!file || !file.type.startsWith('image/')) return;

      try {
        let bitmap;
        try {
          bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch {
          /* createImageBitmap 不可用或解码失败：回退到 Image；若已被新任务取代则不再解码 */
          if (seq !== loadSeq) return;
          bitmap = await loadImageElement(file);
        }
        /* 每个 await 之后都要校验代次：慢的旧图解码完成后不得覆盖新文档 */
        if (seq !== loadSeq) {
          if (bitmap && bitmap.close) bitmap.close();
          return;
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
      } catch (err) {
        if (seq !== loadSeq) return;
        reportLoadError(err);
      }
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
        /* 输入框/富文本域里按 Ctrl+V 应走原生文本粘贴，不能替换整个文档 */
        if (isTextEntry(event.target) || isTextEntry(document.activeElement)) return;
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
