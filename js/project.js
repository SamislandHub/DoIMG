/* 工程组件：把多图层文档序列化为单文件 .doimg，以及从 .doimg 恢复 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  const FORMAT = 'doimg';
  const VERSION = 2;

  D.createProject = ({ els, state, layers, renderer, tune, history, onLoaded }) => {
    /* 导出：收集每层的画布 PNG 数据与全部元数据 */
    function serialize() {
      /* 活动层索引与旧版 id 同时保存，便于导入时优先恢复选中层 */
      const activeLayer = layers.activeLayer ? layers.activeLayer() : null;
      const activeIndex = activeLayer ? state.layers.indexOf(activeLayer) : -1;
      const payload = {
        format: FORMAT,
        version: VERSION,
        name: state.name,
        width: state.work ? state.work.width : 0,
        height: state.work ? state.work.height : 0,
        activeLayerId: state.activeLayerId,
        activeLayerIndex: activeIndex >= 0 ? activeIndex : 0,
        adjustments: { ...state.adjustments },
        preset: state.preset,
        layers: state.layers.map((layer) => ({
          id: layer.id,
          name: layer.name,
          type: layer.type,
          visible: layer.visible,
          opacity: layer.opacity,
          blend: layer.blend || 'source-over',
          groupId: layer.groupId || null,
          isGroup: !!layer.isGroup,
          locked: !!layer.locked,
          maskPng: layer.mask ? layer.mask.toDataURL('image/png') : null,
          offsetX: layer.offsetX || 0,
          offsetY: layer.offsetY || 0,
          rotation: layer.rotation || 0,
          scaleX: layer.scaleX || 1,
          scaleY: layer.scaleY || 1,
          text: layer.text,
          fontSize: layer.fontSize,
          color: layer.color,
          fontFamily: layer.fontFamily,
          bold: layer.bold,
          italic: layer.italic,
          textAlign: layer.textAlign,
          strokeColor: layer.strokeColor,
          strokeWidth: layer.strokeWidth,
          shadowColor: layer.shadowColor,
          shadowBlur: layer.shadowBlur,
          shape: layer.shape ? { color: layer.shape.color, radius: { ...layer.shape.radius } } : null,
          vector: layer.vector ? JSON.parse(JSON.stringify(layer.vector)) : null,
          png: layer.canvas.toDataURL('image/png')
        }))
      };
      return JSON.stringify(payload);
    }

    function exportProject(name) {
      if (!state.work || !state.layers.length) return;
      const json = serialize();
      const blob = new Blob([json], { type: 'application/json' });
      D.downloadBlob(blob, `${name || state.name || 'image'}.${FORMAT}`);
    }

    /* 把 dataURL 解码为 canvas */
    function decodePng(dataUrl) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          canvas.getContext('2d').drawImage(img, 0, 0);
          resolve(canvas);
        };
        img.onerror = () => reject(new Error('图层数据解码失败'));
        img.src = dataUrl;
      });
    }

    /* 导入：解析 .doimg 文件，恢复图层栈与调整参数 */
    async function importProject(file) {
      if (!file) return;
      let payload;
      try {
        payload = JSON.parse(await file.text());
      } catch {
        throw new Error('工程文件解析失败');
      }
      if (!payload || payload.format !== FORMAT || !Array.isArray(payload.layers) || !payload.layers.length) {
        throw new Error('不是有效的 .doimg 工程文件');
      }

      /* 先逐项严格校验：任一图层没有合法的 data:image/ 数据就整体失败，不静默跳过、不改变当前文档 */
      payload.layers.forEach((item, index) => {
        if (!item || typeof item.png !== 'string' || !item.png.startsWith('data:image/')) {
          throw new Error(`第 ${index + 1} 个图层缺少有效的图片数据`);
        }
      });

      const parts = [];
      for (const item of payload.layers) {
        const canvas = await decodePng(item.png);
        if (!canvas.width || !canvas.height) throw new Error('图层图片尺寸无效');
        const mask = item.maskPng && item.maskPng.startsWith('data:image/')
          ? await decodePng(item.maskPng) : null;
        parts.push({
          id: item.id, canvas, name: item.name, type: item.type,
          visible: item.visible, opacity: item.opacity,
          blend: item.blend || 'source-over',
          groupId: item.groupId || null, isGroup: !!item.isGroup, locked: !!item.locked,
          mask, maskVersion: mask ? 1 : 0,
          offsetX: item.offsetX, offsetY: item.offsetY,
          rotation: item.rotation, scaleX: item.scaleX, scaleY: item.scaleY,
          text: item.text, fontSize: item.fontSize, color: item.color, shape: item.shape, vector: item.vector || null,
          fontFamily: item.fontFamily, bold: item.bold, italic: item.italic,
          textAlign: item.textAlign, strokeColor: item.strokeColor, strokeWidth: item.strokeWidth,
          shadowColor: item.shadowColor, shadowBlur: item.shadowBlur
        });
      }

      /* 尺寸以首层（背景层）实际像素为准：不一致说明工程数据损坏，必须在替换文档前终止 */
      const firstWidth = parts[0].canvas.width;
      const firstHeight = parts[0].canvas.height;
      if (payload.width !== firstWidth || payload.height !== firstHeight) {
        throw new Error(`工程尺寸 ${payload.width}×${payload.height} 与首层实际尺寸 ${firstWidth}×${firstHeight} 不一致`);
      }

      /* activeLayerIndex 优先，旧工程仍可通过 activeLayerId 恢复 */
      const activeIndex = payload.activeLayerIndex;
      const hasActiveIndex = Number.isInteger(activeIndex) && activeIndex >= 0 && activeIndex < parts.length;
      layers.loadStack(parts, payload.name, {
        activeLayerIndex: hasActiveIndex ? activeIndex : undefined,
        activeLayerId: payload.activeLayerId,
        adjustments: payload.adjustments,
        preset: payload.preset
      });
      /* 兼容尚未读取 activeLayerIndex 的 loadStack：索引有效时仍按索引恢复选中态 */
      if (hasActiveIndex && layers.select && state.layers[activeIndex]
        && state.activeLayerId !== state.layers[activeIndex].id) {
        layers.select(state.layers[activeIndex].id);
      }

      state.zoom = 'fit';
      state.panX = 0;
      state.panY = 0;
      state.guides = [];
      if (history) history.reset();
      if (tune) tune.sync();
      if (onLoaded) onLoaded();
      renderer.render();
      D.setLoaded(els, true);
    }

    return { exportProject, importProject, serialize };
  };
})();
