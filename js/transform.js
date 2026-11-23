/* 变换组件：旋转与镜像（作用于当前图层，选中背景层时作用于整个文档） */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createTransform = ({ els, state, renderer, crop, layers, onCommit = () => {}, onOpen = () => {}, onToggle = () => {} }) => {
    /* 底部旋转参数条：点击旋转按钮展开，取消或选中其他工具时收起 */
    function setOpen(open) {
      /* 先退出裁剪与其他工具，它们会回调 close()，因此最后再设置展开状态 */
      if (open) {
        crop.exit();
        onOpen();
      }
      els.rotateActions.hidden = !open;
      els.rotateBtn.classList.toggle('active', open);
      els.rotateBtn.setAttribute('aria-expanded', String(open));
      onToggle(open);
    }

    function close() {
      setOpen(false);
    }

    /* 旋转只作用于当前图层：选中背景层时才旋转整个文档（背景决定画布尺寸） */
    function rotate(direction) {
      if (!state.work) return;
      if (layers.isBaseActive()) layers.rotateAll(direction);
      else layers.rotateLayer(direction);
      renderer.render();
      onCommit();
    }

    function flip(axis) {
      if (!state.work) return;
      if (layers.isBaseActive()) layers.flipAll(axis);
      else layers.flipLayer(axis);
      renderer.render();
      onCommit();
    }

    function bind() {
      els.rotateBtn.addEventListener('click', () => setOpen(els.rotateActions.hidden));
      els.rotateLeft.addEventListener('click', () => rotate(-1));
      els.rotateRight.addEventListener('click', () => rotate(1));
      els.flipH.addEventListener('click', () => flip('h'));
      els.flipV.addEventListener('click', () => flip('v'));
      /* 旋转/翻转均为即时生效，「关闭」只收起参数条，不回退已应用的变换 */
      els.rotateClose.addEventListener('click', close);
      els.rotateActions.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') close();
      });
    }

    return { bind, close };
  };
})();
