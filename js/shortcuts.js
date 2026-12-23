/* 键盘快捷键：新建、打开、导出、撤销/重做、缩放、视图开关与裁剪确认/取消 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createShortcuts = ({ state, importer, exportDialog, crop, newdoc, zoom, guides, history }) => {
    function isTyping(target) {
      return target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
    }

    function bind() {
      /* 捕获阶段监听：先于其他模块的 bubble 处理（弹窗的 Esc 关闭）观察弹窗状态 */
      document.addEventListener('keydown', (event) => {
        /* 有弹窗时只交给弹窗自身处理，屏蔽裁剪确认/取消与新建/打开/导出快捷键 */
        if (document.querySelector('.modal:not([hidden])')) return;
        const mod = event.ctrlKey || event.metaKey;
        const key = event.key.toLowerCase();

        if (event.key === 'Escape' && state.cropMode) {
          crop.exit();
          return;
        }
        if (event.key === 'Enter' && state.cropMode) {
          event.preventDefault();
          crop.apply();
          return;
        }

        if (mod && (key === 'z' || key === 'y') && !isTyping(event.target) && !state.cropMode) {
          event.preventDefault();
          if (key === 'y' || event.shiftKey) history.redo();
          else history.undo();
          return;
        }
        if (mod && key === 'n') {
          event.preventDefault();
          newdoc.open();
          return;
        }
        if (mod && key === 'o') {
          event.preventDefault();
          importer.openPicker();
          return;
        }
        if (mod && key === 's') {
          event.preventDefault();
          exportDialog.openExport();
          return;
        }
        if (mod && event.key === '0') {
          event.preventDefault();
          zoom.fit();
          return;
        }
        if (mod && event.key === '1') {
          event.preventDefault();
          zoom.actual();
          return;
        }
        if (mod && (event.key === '+' || event.key === '=')) {
          event.preventDefault();
          zoom.zoomIn();
          return;
        }
        if (mod && event.key === '-') {
          event.preventDefault();
          zoom.zoomOut();
          return;
        }

        if (isTyping(event.target) || !state.work || mod || event.altKey) return;
        if (key === 'r') guides.toggleRulers();
        else if (key === 'g') guides.toggleGuides();
      }, true);
    }

    return { bind };
  };
})();
