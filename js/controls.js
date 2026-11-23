/* 控制组件：导出弹窗（格式/画质）、控制面板显隐与标签页 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };

  D.createControls = ({ els, state, exporter }) => {
    /* ---------- 导出弹窗 ---------- */
    /* 清理文件名：去掉图片扩展名、非法字符与末尾的点/空格 */
    function cleanName(value) {
      return String(value || '')
        .replace(/\.(png|jpe?g|webp)$/i, '')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/[. ]+$/g, '')
        .trim();
    }

    function outputBase() {
      return cleanName(els.exportName.value) || cleanName(state.name) || 'image';
    }

    function syncFormat() {
      els.exportFormats.querySelectorAll('.seg').forEach((seg) => {
        seg.classList.toggle('active', seg.dataset.format === state.format);
      });
      els.exportQualityBlock.hidden = state.format === 'png';
      els.exportExt.textContent = `.${EXT[state.format]}`;
      els.exportFileName.textContent = `${outputBase()}.${EXT[state.format]}`;
    }

    function syncQuality() {
      els.exportQuality.value = String(Math.round(state.quality * 100));
      const output = els.exportQuality.closest('.slider-row').querySelector('output');
      if (output) output.textContent = `${els.exportQuality.value}%`;
      D.updateFill(els.exportQuality);
    }

    function openExport() {
      if (!state.work) return;
      els.exportName.value = state.name;
      syncFormat();
      syncQuality();
      els.exportModal.hidden = false;
      els.exportName.focus();
      els.exportName.select();
    }

    function closeExport() {
      els.exportModal.hidden = true;
    }

    function confirmExport() {
      const name = outputBase();
      state.name = name;
      exporter.exportImage(name);
      closeExport();
    }

    function bindExport() {
      els.exportBtn.addEventListener('click', openExport);
      els.exportConfirm.addEventListener('click', confirmExport);
      els.exportModal.addEventListener('click', (event) => {
        if (event.target.closest('[data-close]')) closeExport();
      });
      els.exportFormats.addEventListener('click', (event) => {
        const seg = event.target.closest('.seg');
        if (!seg) return;
        state.format = seg.dataset.format;
        syncFormat();
      });
      els.exportQuality.addEventListener('input', () => {
        state.quality = Number(els.exportQuality.value) / 100;
        syncQuality();
      });
      els.exportName.addEventListener('input', syncFormat);
      els.exportName.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') confirmExport();
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !els.exportModal.hidden) closeExport();
      });
    }

    /* ---------- 控制面板显隐（默认隐藏） ---------- */
    function bindPanelToggle() {
      function setVisible(visible) {
        document.body.classList.toggle('panel-hidden', !visible);
        els.panelToggle.classList.toggle('is-on', visible);
        els.panelToggle.setAttribute('aria-pressed', String(visible));
        els.panelToggle.title = visible ? '隐藏控制面板' : '显示控制面板';
        /* 画布区域宽度变化后重新适配与刷新标尺 */
        window.dispatchEvent(new Event('resize'));
      }

      els.panelToggle.addEventListener('click', () => {
        setVisible(document.body.classList.contains('panel-hidden'));
      });
      setVisible(!document.body.classList.contains('panel-hidden'));
    }

    /* ---------- 面板标签页 ---------- */
    function bindPanelTabs() {
      function activate(name) {
        const isLayers = name === 'layers';
        els.tabLayers.classList.toggle('active', isLayers);
        els.tabCanvas.classList.toggle('active', !isLayers);
        els.tabLayers.setAttribute('aria-selected', String(isLayers));
        els.tabCanvas.setAttribute('aria-selected', String(!isLayers));
        els.paneLayers.hidden = !isLayers;
        els.paneCanvas.hidden = isLayers;
      }
      els.tabLayers.addEventListener('click', () => activate('layers'));
      els.tabCanvas.addEventListener('click', () => activate('canvas'));
    }

    function bind() {
      bindExport();
      bindPanelToggle();
      bindPanelTabs();
    }

    return { bind, openExport };
  };
})();
