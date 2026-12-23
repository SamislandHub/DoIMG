/* 裁剪组件：进入/退出裁剪模式、拖拽调整裁剪框、应用裁剪 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createCrop = ({ els, state, renderer, layers, onCommit = () => {}, onModeChange = () => {} }) => {
    const MIN_SIZE = 24;
    let dragging = null;

    function defaultRect(width, height) {
      const inset = 0.12;
      return {
        x: width * inset,
        y: height * inset,
        width: Math.max(width * (1 - inset * 2), 1),
        height: Math.max(height * (1 - inset * 2), 1)
      };
    }

    /* 默认裁剪框等于当前图层范围（原图像素 × 缩放），并夹在画布内 */
    function layerRect(boundsW, boundsH) {
      const layer = layers.activeLayer();
      if (!layer) return defaultRect(boundsW, boundsH);
      if (layer.isBase) return { x: 0, y: 0, width: boundsW, height: boundsH };
      const scale = state.scale || 1;
      const width0 = layer.canvas.width * (layer.scaleX || 1);
      const height0 = layer.canvas.height * (layer.scaleY || 1);
      /* 旋转后按包围盒取默认范围，使裁剪框贴合屏幕所见内容 */
      const rad = ((layer.rotation || 0) * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const boxW = width0 * cos + height0 * sin;
      const boxH = width0 * sin + height0 * cos;
      const x = D.clamp(Math.round(((layer.offsetX || 0) + (width0 - boxW) / 2) * scale), 0, Math.max(0, boundsW - MIN_SIZE));
      const y = D.clamp(Math.round(((layer.offsetY || 0) + (height0 - boxH) / 2) * scale), 0, Math.max(0, boundsH - MIN_SIZE));
      const width = D.clamp(Math.round(boxW * scale), MIN_SIZE, boundsW - x);
      const height = D.clamp(Math.round(boxH * scale), MIN_SIZE, boundsH - y);
      return { x, y, width, height };
    }

    /* 操作条宽高输入：只回填未被编辑的输入框 */
    function syncSizeInputs(rect) {
      const scale = state.scale || 1;
      if (document.activeElement !== els.cropW) els.cropW.value = Math.max(1, Math.round(rect.width / scale));
      if (document.activeElement !== els.cropH) els.cropH.value = Math.max(1, Math.round(rect.height / scale));
    }

    /* 裁剪操作条里的四角圆角，单位为原图像素 */
    function readRadii() {
      const pick = (input) => Math.max(0, Math.round(Number(input.value) || 0));
      return { tl: pick(els.cropTL), tr: pick(els.cropTR), bl: pick(els.cropBL), br: pick(els.cropBR) };
    }

    function hasRadius(r) {
      return r.tl > 0 || r.tr > 0 || r.bl > 0 || r.br > 0;
    }

    /* 裁剪旋转角度（度），正值顺时针，范围 -180～180 */
    function readAngle() {
      return D.clamp(Math.round(Number(els.cropAngle.value) || 0), -180, 180);
    }

    function paintBox() {
      const rect = state.cropRect;
      if (!rect) return;
      els.cropBox.style.width = `${Math.round(rect.width)}px`;
      els.cropBox.style.height = `${Math.round(rect.height)}px`;
      syncSizeInputs(rect);
      /* 预览：四个角按原图像素 × 缩放显示 */
      const scale = state.scale || 1;
      const r = readRadii();
      els.cropBox.style.borderRadius = `${Math.round(r.tl * scale)}px ${Math.round(r.tr * scale)}px ${Math.round(r.br * scale)}px ${Math.round(r.bl * scale)}px`;
      /* 预览：裁剪框（遮罩）绕自身中心旋转，画面内容保持不动 */
      const angle = readAngle();
      els.cropBox.style.transformOrigin = '50% 50%';
      els.cropBox.style.transform = `translate(${Math.round(rect.x)}px, ${Math.round(rect.y)}px) rotate(${angle}deg)`;
    }

    function enter() {
      if (!state.work || state.cropMode) return;
      state.cropMode = true;
      els.cropLayer.hidden = false;
      els.cropActions.hidden = false;
      els.cropBtn.classList.add('active');
      document.body.classList.add('cropping');
      /* 背景裁剪会改变画布，禁止旋转，避免斜切后画布尺寸不直观 */
      const baseCrop = layers.isBaseActive();
      if (baseCrop) els.cropAngle.value = '0';
      els.cropAngle.disabled = baseCrop;
      els.cropAngle.title = baseCrop ? '背景裁剪不支持旋转' : '';
      state.cropRect = layerRect(els.canvasWrap.clientWidth, els.canvasWrap.clientHeight);
      paintBox();
      onModeChange();
    }

    function exit() {
      state.cropMode = false;
      state.cropRect = null;
      els.cropLayer.hidden = true;
      els.cropActions.hidden = true;
      els.cropBtn.classList.remove('active');
      document.body.classList.remove('cropping');
      onModeChange();
    }

    function apply() {
      if (!state.cropMode || !state.cropRect) return;
      const scale = state.scale || 1;
      const rect = state.cropRect;
      const angle = readAngle();
      const rawX = Math.round(rect.x / scale);
      const rawY = Math.round(rect.y / scale);
      const rawW = Math.max(1, Math.round(rect.width / scale));
      const rawH = Math.max(1, Math.round(rect.height / scale));
      /* 旋转时框可越过画布边界，起点不夹紧，框外像素为透明 */
      const sx = angle ? rawX : D.clamp(rawX, 0, state.work.width - 1);
      const sy = angle ? rawY : D.clamp(rawY, 0, state.work.height - 1);
      const sw = angle ? Math.min(rawW, 8000) : D.clamp(rawW, 1, state.work.width - sx);
      const sh = angle ? Math.min(rawH, 8000) : D.clamp(rawH, 1, state.work.height - sy);

      /* 背景层决定画布尺寸：裁剪会重建画布；其他图层只裁当前层像素 */
      const radii = readRadii();
      const rounded = hasRadius(radii) ? radii : null;
      if (layers.isBaseActive()) layers.cropAll(sx, sy, sw, sh, rounded, angle);
      else layers.cropLayer(sx, sy, sw, sh, rounded, angle);
      exit();
      renderer.render();
      onCommit();
    }

    function onPointerDown(event) {
      const handle = event.target.closest('.crop-handle');
      const box = event.target.closest('.crop-box');
      if ((!handle && !box) || !state.cropRect) return;
      event.preventDefault();
      dragging = {
        mode: handle ? handle.dataset.handle : 'move',
        startX: event.clientX,
        startY: event.clientY,
        rect: { ...state.cropRect },
        boundsW: els.cropLayer.clientWidth,
        boundsH: els.cropLayer.clientHeight,
        angle: readAngle()
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    }

    function onPointerMove(event) {
      if (!dragging) return;
      const dx = event.clientX - dragging.startX;
      const dy = event.clientY - dragging.startY;
      const { mode, rect, boundsW, boundsH } = dragging;
      let x = rect.x;
      let y = rect.y;
      let width = rect.width;
      let height = rect.height;

      if (mode === 'move') {
        /* 旋转后不限制框在画布内，允许斜角越界 */
        if (dragging.angle) {
          x += dx;
          y += dy;
        } else {
          x = D.clamp(x + dx, 0, boundsW - width);
          y = D.clamp(y + dy, 0, boundsH - height);
        }
      } else if (dragging.angle) {
        /* 旋转后按裁剪框自身坐标系缩放：把指针位移反向旋转到框坐标 */
        const rad = (dragging.angle * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const lx = dx * cos + dy * sin;
        const ly = -dx * sin + dy * cos;
        const dirX = mode.includes('e') ? 1 : -1;
        const dirY = mode.includes('s') ? 1 : -1;
        width = Math.max(MIN_SIZE, rect.width + dirX * lx);
        height = Math.max(MIN_SIZE, rect.height + dirY * ly);
        /* 拖动角的对角保持不动，中心位移为局部尺寸变化的一半并旋回屏幕 */
        const du = (dirX * (width - rect.width)) / 2;
        const dv = (dirY * (height - rect.height)) / 2;
        x = rect.x + rect.width / 2 + du * cos - dv * sin - width / 2;
        y = rect.y + rect.height / 2 + du * sin + dv * cos - height / 2;
      } else {
        let left = x;
        let top = y;
        let right = x + width;
        let bottom = y + height;
        if (mode.includes('w')) left = D.clamp(x + dx, 0, right - MIN_SIZE);
        if (mode.includes('e')) right = D.clamp(x + width + dx, left + MIN_SIZE, boundsW);
        if (mode.includes('n')) top = D.clamp(y + dy, 0, bottom - MIN_SIZE);
        if (mode.includes('s')) bottom = D.clamp(y + height + dy, top + MIN_SIZE, boundsH);
        x = left;
        y = top;
        width = right - left;
        height = bottom - top;
      }

      state.cropRect = { x, y, width, height };
      paintBox();
    }

    function onPointerUp() {
      dragging = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    }

    function relayout() {
      if (!state.work) return;
      const width = els.canvasWrap.clientWidth;
      const height = els.canvasWrap.clientHeight;
      let normalized = null;

      if (state.cropMode && state.cropRect && width && height) {
        normalized = {
          x: state.cropRect.x / width,
          y: state.cropRect.y / height,
          w: state.cropRect.width / width,
          h: state.cropRect.height / height
        };
      }

      renderer.render();

      if (state.cropMode) {
        const nextW = els.canvasWrap.clientWidth;
        const nextH = els.canvasWrap.clientHeight;
        state.cropRect = normalized
          ? {
              x: normalized.x * nextW,
              y: normalized.y * nextH,
              width: normalized.w * nextW,
              height: normalized.h * nextH
            }
          : defaultRect(nextW, nextH);
        paintBox();
      }
    }

    /* 操作条内的宽高输入：修改裁剪框大小，左上角保持不动 */
    function bindSize() {
      [els.cropW, els.cropH].forEach((input) => {
        input.addEventListener('change', () => {
          if (!state.cropMode || !state.cropRect) return;
          const scale = state.scale || 1;
          const rect = { ...state.cropRect };
          const isWidth = input === els.cropW;
          const bounds = isWidth ? els.cropLayer.clientWidth : els.cropLayer.clientHeight;
          const start = isWidth ? rect.x : rect.y;
          /* 旋转裁剪允许框越界，宽高输入不做画布边界夹紧，只保留最小尺寸与 8000 上限 */
          const rotated = !!readAngle();
          const max = rotated ? 8000 : Math.max(MIN_SIZE, bounds - start);
          const next = D.clamp((Number(input.value) || 0) * scale, MIN_SIZE, max);
          if (isWidth) rect.width = next;
          else rect.height = next;
          state.cropRect = rect;
          paintBox();
          /* 回写夹紧后的实际值 */
          input.value = Math.max(1, Math.round(next / scale));
        });
      });
    }

    /* 角度输入：实时预览内容旋转 */
    function bindAngle() {
      els.cropAngle.addEventListener('input', () => {
        if (state.cropMode) paintBox();
      });
    }

    /* 操作条内的圆角输入：修改后实时刷新裁剪框预览 */
    function bindRadii() {
      [els.cropTL, els.cropTR, els.cropBL, els.cropBR].forEach((input) => {
        input.addEventListener('input', () => {
          if (state.cropMode) paintBox();
        });
      });
    }

    function bind() {
      els.cropBtn.addEventListener('click', () => (state.cropMode ? exit() : enter()));
      els.applyCrop.addEventListener('click', apply);
      els.cancelCrop.addEventListener('click', exit);
      els.cropLayer.addEventListener('pointerdown', onPointerDown);
      bindSize();
      bindAngle();
      bindRadii();
    }

    return { bind, enter, exit, apply, relayout };
  };
})();
