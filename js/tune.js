/* 调整组件：亮度/对比度/饱和度/色相与滤镜预设 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createTune = ({ els, state, renderer, onCommit = () => {} }) => {
    function syncSliders() {
      els.sliders.forEach((input) => {
        const key = input.dataset.adj;
        input.value = state.adjustments[key];
        D.updateFill(input);
        const output = input.closest('.slider-row').querySelector('output');
        if (output) output.textContent = D.formatAdjust(key, input.value);
      });
    }

    function syncPresets() {
      els.presets.querySelectorAll('.chip').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.preset === state.preset);
      });
    }

    function sync() {
      syncSliders();
      syncPresets();
    }

    function bind() {
      els.sliders.forEach((input) => {
        D.updateFill(input);
        input.addEventListener('input', () => {
          const key = input.dataset.adj;
          state.adjustments[key] = Number(input.value);
          const output = input.closest('.slider-row').querySelector('output');
          if (output) output.textContent = D.formatAdjust(key, input.value);
          D.updateFill(input);
          renderer.render();
        });
        /* 松手后提交一次历史 */
        input.addEventListener('change', onCommit);
      });

      els.presets.addEventListener('click', (event) => {
        const chip = event.target.closest('.chip');
        if (!chip) return;
        state.preset = chip.dataset.preset;
        syncPresets();
        renderer.render();
        onCommit();
      });

      els.resetAdjust.addEventListener('click', () => {
        state.adjustments = { ...D.DEFAULTS };
        syncSliders();
        renderer.render();
        onCommit();
      });
    }

    return { bind, sync };
  };
})();
