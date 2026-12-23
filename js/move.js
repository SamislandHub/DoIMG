/* 图层移动：拖动当前图层（含画布外区域），并绘制图层控制框 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createMove = ({ els, state, renderer, layers, select = null, onCommit = () => {} }) => {
    let drag = null;
    let resize = null;
    let spin = null;
    const MIN_SIZE = 8;
    const MIN_SCALE = 0.02;
    const MAX_SCALE = 40;

    function activeLayer() {
      return state.layers.find((layer) => layer.id === state.activeLayerId) || null;
    }

    /* 图片、空白（含矩形）图层支持缩放拉伸；文字层只能移动与旋转 */
    function scalable(layer) {
      return !!(layer && !layer.isBase && layer.type !== 'text');
    }

    /* 背景层决定画布尺寸，不允许移动；绘制工具激活时框内拖动让位给绘制 */
    function canMove() {
      const layer = activeLayer();
      return !!(layer && !layer.isBase && !layer.locked && state.work && !state.cropMode && !state.layerLocked
        && !['painting', 'selecting-region', 'eyedropper-active', 'smudging'].some((c) => document.body.classList.contains(c)));
    }

    /* 手柄操作不受绘制工具影响：绘制中仍可缩放/旋转当前图层 */
    function canHandle() {
      const layer = activeLayer();
      return !!(layer && !layer.isBase && !layer.locked && state.work && !state.cropMode && !state.layerLocked);
    }

    /* 图层控制框即图层画布范围（文字层画布已贴合文字内容） */
    function localBounds(layer) {
      return { x: 0, y: 0, w: layer.canvas.width, h: layer.canvas.height };
    }

    /* 控制框跟随图层偏移，可显示在画布之外 */
    function updateBox() {
      const layer = activeLayer();
      if (!layer || !state.work || state.cropMode || state.layerLocked) {
        els.layerBox.hidden = true;
        return;
      }
      const bounds = localBounds(layer);
      const scale = state.scale || 1;
      const width = bounds.w * (layer.scaleX || 1);
      const height = bounds.h * (layer.scaleY || 1);
      els.layerBox.hidden = false;
      els.layerBox.style.left = `${(bounds.x + (layer.offsetX || 0)) * scale}px`;
      els.layerBox.style.top = `${(bounds.y + (layer.offsetY || 0)) * scale}px`;
      els.layerBox.style.width = `${width * scale}px`;
      els.layerBox.style.height = `${height * scale}px`;
      /* 控制框跟随图层角度一起旋转，保持与内容贴合 */
      els.layerBox.style.transform = layer.rotation ? `rotate(${layer.rotation}deg)` : 'none';
      els.layerBox.classList.toggle('is-base', !!layer.isBase);
      els.layerBox.classList.toggle('no-scale', !scalable(layer));
    }

    function sync() {
      const movable = canMove();
      document.body.classList.toggle('layer-move', movable);
      if (!movable) endDrag();
      updateBox();
    }

    function down(event, fromBox = false) {
      if (drag || event.button !== 0) return;
      if (document.body.classList.contains('pan-ready')
        || document.body.classList.contains('panning')) return;
      /* 非绘制工具时按指针位置命中并选中图层，实现“点哪拖哪”；
         控制框内拖动（fromBox）不重选，避免打断当前层移动，手柄缩放/旋转也不受影响 */
      if (!fromBox && select && !state.cropMode && !state.layerLocked
        && !['painting', 'selecting-region', 'eyedropper-active', 'smudging'].some((c) => document.body.classList.contains(c))) {
        const hit = select.hitTest(event.clientX, event.clientY);
        if (hit && hit.id !== state.activeLayerId) layers.select(hit.id);
      }
      if (!canMove()) return;
      event.preventDefault();
      const layer = activeLayer();
      drag = {
        layer,
        startX: event.clientX,
        startY: event.clientY,
        origin: { x: layer.offsetX || 0, y: layer.offsetY || 0 },
        moved: false
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    }

    function move(event) {
      if (!drag) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      /* 阈值避免点击抖动导致误移 */
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      drag.moved = true;
      const scale = state.scale || 1;
      const layer = drag.layer;

      /* 只改图层偏移，像素留在画布内，移出后仍可移回 */
      layer.offsetX = Math.round(drag.origin.x + dx / scale);
      layer.offsetY = Math.round(drag.origin.y + dy / scale);
      renderer.render();
      /* 拖动过程中实时更新面板里的位置数值 */
      layers.syncPosition();
    }

    function endDrag() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      if (!moved) return;
      layers.syncPanel();
      onCommit();
    }

    /* ---------- 缩放/拉伸：四角等比缩放，四边单轴拉伸 ---------- */
    function startResize(event, handle) {
      const layer = activeLayer();
      if (!scalable(layer) || !canHandle() || event.button !== 0) return;
      if (document.body.classList.contains('pan-ready')
        || document.body.classList.contains('panning')) return;
      event.preventDefault();
      const width = layer.canvas.width * (layer.scaleX || 1);
      const height = layer.canvas.height * (layer.scaleY || 1);
      resize = {
        layer,
        handle,
        startX: event.clientX,
        startY: event.clientY,
        baseW: width,
        baseH: height,
        centerX: (layer.offsetX || 0) + width / 2,
        centerY: (layer.offsetY || 0) + height / 2,
        rad: ((layer.rotation || 0) * Math.PI) / 180,
        canvasW: layer.canvas.width,
        canvasH: layer.canvas.height,
        changed: false
      };
      window.addEventListener('pointermove', onResize);
      window.addEventListener('pointerup', endResize);
      window.addEventListener('pointercancel', endResize);
    }

    function onResize(event) {
      if (!resize) return;
      const view = state.scale || 1;
      const dx = (event.clientX - resize.startX) / view;
      const dy = (event.clientY - resize.startY) / view;
      if (!resize.changed && Math.abs(dx) + Math.abs(dy) < 2) return;
      resize.changed = true;

      const { handle, baseW, baseH, rad, canvasW, canvasH } = resize;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      /* 指针位移投影到图层自身坐标轴 */
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const dirX = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
      const dirY = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;

      let width = baseW;
      let height = baseH;
      if (dirX && dirY) {
        /* 四角等比缩放：取两轴变化的平均值，保持宽高比 */
        let k = 1 + 0.5 * (dirX * lx / baseW + dirY * ly / baseH);
        k = Math.max(k, MIN_SIZE / baseW, MIN_SIZE / baseH);
        width = baseW * k;
        height = baseH * k;
      } else if (dirX) {
        width = Math.max(MIN_SIZE, baseW + dirX * lx);
      } else {
        height = Math.max(MIN_SIZE, baseH + dirY * ly);
      }

      const layer = resize.layer;
      layer.scaleX = D.clamp(width / canvasW, MIN_SCALE, MAX_SCALE);
      layer.scaleY = D.clamp(height / canvasH, MIN_SCALE, MAX_SCALE);
      /* 触到缩放上下限时用钳位后的真实尺寸反算中心，避免控制框跳位 */
      width = canvasW * layer.scaleX;
      height = canvasH * layer.scaleY;

      /* 固定对侧边/角，按图层自身方向计算新中心 */
      const fixedLocalX = -dirX * baseW / 2;
      const fixedLocalY = -dirY * baseH / 2;
      const fixedX = resize.centerX + fixedLocalX * cos - fixedLocalY * sin;
      const fixedY = resize.centerY + fixedLocalX * sin + fixedLocalY * cos;
      const centerX = fixedX + dirX * width / 2 * cos - dirY * height / 2 * sin;
      const centerY = fixedY + dirX * width / 2 * sin + dirY * height / 2 * cos;

      layer.offsetX = Math.round(centerX - width / 2);
      layer.offsetY = Math.round(centerY - height / 2);
      renderer.render();
      layers.syncPosition();
    }

    function endResize() {
      window.removeEventListener('pointermove', onResize);
      window.removeEventListener('pointerup', endResize);
      window.removeEventListener('pointercancel', endResize);
      if (!resize) return;
      const changed = resize.changed;
      resize = null;
      if (!changed) return;
      layers.syncPanel();
      onCommit();
    }

    /* ---------- 旋转：拖动控制框上方的圆形手柄，绕图层中心实时预览 ---------- */
    function startRotate(event) {
      const layer = activeLayer();
      if (!layer || layer.isBase || !canHandle() || event.button !== 0) return;
      if (document.body.classList.contains('pan-ready')
        || document.body.classList.contains('panning')) return;
      event.preventDefault();
      /* 旋转中心取控制框（已随图层旋转）的屏幕中心 */
      const rect = els.layerBox.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      spin = {
        layer,
        centerX,
        centerY,
        startAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX),
        baseRotation: layer.rotation || 0,
        changed: false
      };
      window.addEventListener('pointermove', onRotate);
      window.addEventListener('pointerup', endRotate);
      window.addEventListener('pointercancel', endRotate);
    }

    function onRotate(event) {
      if (!spin) return;
      const angle = Math.atan2(event.clientY - spin.centerY, event.clientX - spin.centerX);
      let delta = ((angle - spin.startAngle) * 180) / Math.PI;
      /* 指针跨越 ±180° 时补正，避免角度突跳 */
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      let next = spin.baseRotation + delta;
      /* 按住 Shift 吸附到 15° 步进 */
      if (event.shiftKey) next = Math.round(next / 15) * 15;
      let value = Math.round(next) % 360;
      if (value > 180) value -= 360;
      if (value <= -180) value += 360;
      spin.layer.rotation = value;
      if (Math.abs(delta) >= 1) spin.changed = true;
      renderer.render();
    }

    function endRotate() {
      window.removeEventListener('pointermove', onRotate);
      window.removeEventListener('pointerup', endRotate);
      window.removeEventListener('pointercancel', endRotate);
      if (!spin) return;
      const changed = spin.changed;
      spin = null;
      if (!changed) return;
      layers.syncPanel();
      onCommit();
    }

    function bind() {
      els.canvas.addEventListener('pointerdown', down);
      /* 框内拖动移动图层，8 个手柄缩放/拉伸，上方圆形手柄旋转 */
      els.layerBox.addEventListener('pointerdown', (event) => {
        const handle = event.target.closest('[data-handle]');
        if (handle) {
          if (handle.dataset.handle === 'rotate') startRotate(event);
          else startResize(event, handle.dataset.handle);
          return;
        }
        down(event, true);
      });
      layers.onChange(sync);
      renderer.subscribe(updateBox);
      sync();
    }

    return { bind, sync };
  };
})();
