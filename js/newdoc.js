/* 新建文档：尺寸预设、自定义尺寸、背景选择与空白画布创建 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  const MAX_SIDE = 8000;

  D.createNewDoc = ({ els, state, renderer, layers, onLoaded }) => {
    let seq = 0;
    let background = 'white';

    function syncPresets() {
      const w = Number(els.newW.value);
      const h = Number(els.newH.value);
      els.newPresets.querySelectorAll('.preset-chip').forEach((chip) => {
        chip.classList.toggle('active', Number(chip.dataset.w) === w && Number(chip.dataset.h) === h);
      });
    }

    function syncBackground() {
      els.newBg.querySelectorAll('.seg').forEach((seg) => {
        seg.classList.toggle('active', seg.dataset.bg === background);
      });
    }

    function open() {
      setFileMenu(false);
      els.newModal.hidden = false;
      els.newW.focus();
      els.newW.select();
    }

    function close() {
      els.newModal.hidden = true;
    }

    /* 新建与打开合并为一个下拉入口 */
    function setFileMenu(open) {
      els.fileMenu.hidden = !open;
      els.newBtn.classList.toggle('is-open', open);
      els.newBtn.setAttribute('aria-expanded', String(open));
    }

    function bindFileMenu() {
      let closeTimer = 0;
      const wrap = els.newBtn.closest('.tool-menu-wrap');

      function openMenu() {
        window.clearTimeout(closeTimer);
        setFileMenu(true);
      }
      function scheduleClose() {
        window.clearTimeout(closeTimer);
        closeTimer = window.setTimeout(() => setFileMenu(false), 140);
      }

      /* 悬停展开；点击仅用于触屏等无悬停场景 */
      wrap.addEventListener('pointerenter', openMenu);
      wrap.addEventListener('pointerleave', scheduleClose);
      els.fileMenu.addEventListener('pointerenter', openMenu);
      els.fileMenu.addEventListener('pointerleave', scheduleClose);
      els.newBtn.addEventListener('click', openMenu);
      els.fileNew.addEventListener('click', () => {
        setFileMenu(false);
        open();
      });
      /* 点击任意菜单项后收起 */
      els.fileMenu.addEventListener('click', (event) => {
        if (event.target.closest('.tool-menu-item')) setFileMenu(false);
      });
      document.addEventListener('pointerdown', (event) => {
        if (els.fileMenu.hidden || wrap.contains(event.target)) return;
        setFileMenu(false);
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !els.fileMenu.hidden) setFileMenu(false);
      });
    }

    /* ---------- 新建与打开 ---------- */
    function create() {
      const width = D.clamp(Math.round(Number(els.newW.value) || 1), 1, MAX_SIDE);
      const height = D.clamp(Math.round(Number(els.newH.value) || 1), 1, MAX_SIDE);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      if (background === 'white') {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
      }

      state.source = D.cloneCanvas(canvas);
      layers.reset(canvas, '背景');
      state.name = `未命名-${++seq}-${width}×${height}`;
      state.adjustments = { ...D.DEFAULTS };
      state.preset = 'none';

      close();
      D.setLoaded(els, true);
      onLoaded();
      renderer.render();
    }

    function bind() {
      bindFileMenu();
      els.newModal.addEventListener('click', (event) => {
        if (event.target.closest('[data-close]')) close();
      });
      els.newPresets.addEventListener('click', (event) => {
        const chip = event.target.closest('.preset-chip');
        if (!chip) return;
        els.newW.value = chip.dataset.w;
        els.newH.value = chip.dataset.h;
        syncPresets();
      });
      [els.newW, els.newH].forEach((input) => {
        input.addEventListener('input', syncPresets);
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') create();
        });
      });
      els.newBg.addEventListener('click', (event) => {
        const seg = event.target.closest('.seg');
        if (!seg) return;
        background = seg.dataset.bg;
        syncBackground();
      });
      els.newCreate.addEventListener('click', create);
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !els.newModal.hidden) close();
      });
      syncPresets();
      syncBackground();
    }

    return { bind, open, create, close };
  };
})();
