/* 控制组件：导出弹窗（格式/画质）、控制面板显隐与标签页 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };

  D.createControls = ({ els, state, exporter, project }) => {
    /* ---------- 导出弹窗 ---------- */
    let exportKind = 'image';

    /* 清理文件名：去掉图片/工程扩展名、非法字符与末尾的点/空格 */
    function cleanName(value) {
      return String(value || '')
        .replace(/\.(png|jpe?g|webp|doimg)$/i, '')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/[. ]+$/g, '')
        .trim();
    }

    function outputBase() {
      return cleanName(els.exportName.value) || cleanName(state.name) || 'image';
    }

    function currentExt() {
      return exportKind === 'project' ? 'doimg' : EXT[state.format];
    }

    function syncFormat() {
      els.exportKind.querySelectorAll('.seg').forEach((seg) => {
        seg.classList.toggle('active', seg.dataset.kind === exportKind);
      });
      const isProject = exportKind === 'project';
      els.exportImageBlock.hidden = isProject;
      els.exportFormats.querySelectorAll('.seg').forEach((seg) => {
        seg.classList.toggle('active', seg.dataset.format === state.format);
      });
      els.exportQualityBlock.hidden = isProject || state.format === 'png';
      els.exportExt.textContent = `.${currentExt()}`;
      els.exportFileName.textContent = `${outputBase()}.${currentExt()}`;
    }

    function syncQuality() {
      els.exportQuality.value = String(Math.round(state.quality * 100));
      const output = els.exportQuality.closest('.slider-row').querySelector('output');
      if (output) output.textContent = `${els.exportQuality.value}%`;
      D.updateFill(els.exportQuality);
    }

    function openExport() {
      if (!state.work) return;
      const reopened = !els.exportModal.hidden;
      if (!reopened) {
        exportKind = 'image';
        els.exportName.value = state.name;
        syncFormat();
        syncQuality();
        els.exportModal.hidden = false;
      }
      els.exportName.focus();
      /* 已打开时只聚焦：不覆盖用户输入的文件名，也不重新全选 */
      if (!reopened) els.exportName.select();
    }

    function closeExport() {
      els.exportModal.hidden = true;
    }

    function confirmExport() {
      const name = outputBase();
      state.name = name;
      if (exportKind === 'project') project.exportProject(name);
      else exporter.exportImage(name);
      closeExport();
    }

    function bindExport() {
      els.exportBtn.addEventListener('click', openExport);
      els.exportConfirm.addEventListener('click', confirmExport);
      els.exportModal.addEventListener('click', (event) => {
        if (event.target.closest('[data-close]')) closeExport();
      });
      els.exportKind.addEventListener('click', (event) => {
        const seg = event.target.closest('.seg');
        if (!seg) return;
        exportKind = seg.dataset.kind;
        syncFormat();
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
      const names = ['layers', 'canvas', 'history'];
      function activate(name) {
        names.forEach((n) => {
          const on = n === name;
          const key = n[0].toUpperCase() + n.slice(1);
          const tab = els[`tab${key}`];
          const pane = els[`pane${key}`];
          if (tab) { tab.classList.toggle('active', on); tab.setAttribute('aria-selected', String(on)); }
          if (pane) pane.hidden = !on;
        });
      }
      names.forEach((n) => {
        const tab = els[`tab${n[0].toUpperCase() + n.slice(1)}`];
        if (tab) tab.addEventListener('click', () => activate(n));
      });
    }

    function bind() {
      bindExport();
      bindPanelToggle();
      bindPanelTabs();
    }

    return { bind, openExport };
  };
})();
