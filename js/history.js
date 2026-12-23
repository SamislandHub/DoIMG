/* 历史记录：基于快照的撤销/重做，并维护顶栏按钮可用状态 */
(function () {
  const D = (window.Doimage = window.Doimage || {});
  const LIMIT = 40;

  D.createHistory = ({ els, state, renderer, layers, tune, crop }) => {
    let entries = [];
    let index = -1;
    const listeners = new Set();
    const emit = () => listeners.forEach((fn) => fn(info()));

    /* 图层画布只在操作时整体替换、从不原地修改，因此快照可直接引用画布 */
    function snapshot() {
      return {
        layers: state.layers.map((layer) => ({ ...layer })),
        activeLayerId: state.activeLayerId,
        adjustments: { ...state.adjustments },
        preset: state.preset
      };
    }

    function equal(a, b) {
      if (!a || !b) return false;
      if (a.activeLayerId !== b.activeLayerId || a.preset !== b.preset) return false;
      if (a.layers.length !== b.layers.length) return false;

      const keys = Object.keys(D.DEFAULTS);
      if (keys.some((key) => a.adjustments[key] !== b.adjustments[key])) return false;

      return a.layers.every((layer, i) => {
        const other = b.layers[i];
        return layer.id === other.id
          && layer.canvas === other.canvas
          && (layer.mask || null) === (other.mask || null)
          && (layer.maskVersion || 0) === (other.maskVersion || 0)
          && (layer.blend || 'source-over') === (other.blend || 'source-over')
          && (layer.groupId || null) === (other.groupId || null)
          && !!layer.isGroup === !!other.isGroup
          && !!layer.locked === !!other.locked
          && layer.name === other.name
          && (layer.vector || null) === (other.vector || null)
          && layer.visible === other.visible
          && layer.opacity === other.opacity
          && layer.isBase === other.isBase
          && (layer.offsetX || 0) === (other.offsetX || 0)
          && (layer.offsetY || 0) === (other.offsetY || 0)
          && (layer.rotation || 0) === (other.rotation || 0)
          && (layer.scaleX || 1) === (other.scaleX || 1)
          && (layer.scaleY || 1) === (other.scaleY || 1);
      });
    }

    function syncButtons() {
      els.undoBtn.disabled = index <= 0;
      els.redoBtn.disabled = index >= entries.length - 1;
    }

    /* 新建或导入后重建历史起点 */
    function reset() {
      entries = [snapshot()];
      index = 0;
      syncButtons();
      emit();
    }

    function commit() {
      if (!state.work) return;
      const next = snapshot();
      if (index >= 0 && equal(entries[index], next)) return;

      entries.splice(index + 1);
      entries.push(next);
      if (entries.length > LIMIT) entries.shift();
      index = entries.length - 1;
      syncButtons();
      emit();
    }

    function apply(entry) {
      /* 快照只有数据字段，撤销时恢复对应的图层子类原型 */
      state.layers = entry.layers.map((layer) => D.rehydrateLayer({ ...layer }));
      state.activeLayerId = entry.activeLayerId;
      state.adjustments = { ...entry.adjustments };
      state.preset = entry.preset;

      const baseLayer = state.layers[0] || null;
      state.activeLayerId = entry.activeLayerId;
      state.adjustments = { ...entry.adjustments };
      state.preset = entry.preset;
      /* 文档尺寸始终取背景层画布 */
      state.work = baseLayer ? baseLayer.canvas : null;
      if (!state.layers.some((layer) => layer.id === state.activeLayerId)) {
        const last = state.layers[state.layers.length - 1] || null;
        state.activeLayerId = last ? last.id : null;
      }

      if (state.work) {
        layers.syncPanel();
        tune.sync();
        renderer.render();
      }
      syncButtons();
      emit();
    }

    function undo() {
      if (index <= 0) return;
      if (state.cropMode) crop.exit();
      index -= 1;
      apply(entries[index]);
    }

    function redo() {
      if (index >= entries.length - 1) return;
      if (state.cropMode) crop.exit();
      index += 1;
      apply(entries[index]);
    }

    function jump(target) {
      const i = D.clamp(Math.round(Number(target)), 0, entries.length - 1);
      if (i === index || i < 0) return;
      if (state.cropMode) crop.exit();
      index = i;
      apply(entries[index]);
    }

    function info() {
      return { index, count: entries.length, canUndo: index > 0, canRedo: index < entries.length - 1 };
    }

    function describe() {
      return entries.map((entry, i) => ({
        index: i,
        layers: entry.layers.length,
        top: (entry.layers[entry.layers.length - 1] || {}).name || '背景',
        current: i === index
      }));
    }

    function bind() {
      els.undoBtn.addEventListener('click', undo);
      els.redoBtn.addEventListener('click', redo);
      syncButtons();
    }

    return { bind, reset, commit, undo, redo, jump, info, describe, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, syncButtons, current: () => (index >= 0 ? entries[index] : null) };
  };
})();
