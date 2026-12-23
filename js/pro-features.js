/* 专业辅助：历史记录面板、浮动参考图、矢量图层改色重绘 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createProFeatures = ({ els, state, renderer, layers, history, onCommit }) => {
    const $id = (id) => document.getElementById(id);
    let reference = null;

    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function renderHistory(info) {
      const list = $id('historyList');
      if (!list) return;
      list.textContent = '';
      history.describe().forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `history-item${item.current ? ' current' : ''}`;
        const title = item.index === 0 ? '初始状态' : `#${item.index} · ${esc(item.top)}`;
        btn.innerHTML = `<span>${title}</span><span class="history-step">${item.layers} 层</span>`;
        btn.title = '点击回到此步骤';
        btn.addEventListener('click', () => history.jump(item.index));
        list.appendChild(btn);
      });
      if ($id('historyCount')) $id('historyCount').textContent = String(info.count);
      const cur = list.querySelector('.history-item.current');
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    }

    function drawReference() {
      const overlay = els.referenceOverlay;
      if (!overlay) return;
      if (!reference || !state.work) { overlay.hidden = true; return; }
      const w = parseFloat(els.canvas.style.width) || els.canvas.width;
      const h = parseFloat(els.canvas.style.height) || els.canvas.height;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w * dpr > 4096 || h * dpr > 4096) dpr = 1;
      overlay.hidden = false;
      overlay.style.width = `${w}px`;
      overlay.style.height = `${h}px`;
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(h * dpr);
      const ctx = overlay.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const k = Math.min(w / reference.canvas.width, h / reference.canvas.height);
      const dw = reference.canvas.width * k, dh = reference.canvas.height * k;
      ctx.globalAlpha = D.clamp(reference.opacity, 0.05, 1);
      ctx.drawImage(reference.canvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
    }

    function setReference(canvas, opacity = 0.35) {
      reference = canvas ? { canvas, opacity } : null;
      drawReference();
    }

    function syncVectorPanel() {
      const layer = layers.activeLayer();
      const vector = layer && layer.vector;
      const info = $id('vectorInfo');
      const apply = $id('vecEditApply');
      const fill = $id('vecEditFill');
      const stroke = $id('vecEditStroke');
      if (info) info.textContent = vector
        ? `当前矢量：${vector.kind}（${(vector.commands || []).length} 段路径）`
        : '选中矢量图层后可重新填充、描边。';
      if (apply) apply.disabled = !vector;
      if (fill) { fill.disabled = !vector; if (vector && vector.fill) fill.value = vector.fill; }
      if (stroke) { stroke.disabled = !vector; if (vector && vector.stroke) stroke.value = vector.stroke; }
    }

    function redrawVector(overrides = {}) {
      const layer = layers.activeLayer();
      if (!layer || !layer.vector || !Array.isArray(layer.vector.commands)) return false;
      const v = layer.vector;
      const nextFill = overrides.fill || $id('vecEditFill').value;
      const nextStroke = overrides.stroke || $id('vecEditStroke').value;
      const nextWidth = overrides.strokeWidth || v.strokeWidth || 2;
      const before = D.cloneCanvas(layer.canvas);
      const next = D.cloneCanvas(layer.canvas);
      const ctx = next.getContext('2d');
      ctx.clearRect(0, 0, next.width, next.height);
      D.Engine.tracePath(ctx, v.commands);
      if (v.close && v.filled !== false) {
        ctx.fillStyle = nextFill;
        ctx.fill();
      }
      if (v.stroked || !v.close || v.filled === false) {
        ctx.strokeStyle = v.stroked ? nextStroke : nextFill;
        ctx.lineWidth = nextWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      layer.canvas = next;
      layer.vector = { ...v, fill: nextFill, stroke: nextStroke, strokeWidth: nextWidth };
      D.Engine.clipToSelection(state, layer, before);
      layers.syncPanel();
      renderer.render();
      onCommit();
      return true;
    }

    function bind() {
      history.subscribe(renderHistory);
      renderHistory(history.info());
      renderer.subscribe(drawReference);
      renderer.subscribe(syncVectorPanel);
      layers.onChange(syncVectorPanel);
      syncVectorPanel();

      const loadBtn = $id('refLoadBtn');
      const input = $id('refFileInput');
      if (loadBtn && input) {
        loadBtn.addEventListener('click', () => input.click());
        input.addEventListener('change', () => {
          const file = input.files && input.files[0];
          input.value = '';
          if (!file) return;
          const url = URL.createObjectURL(file);
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            canvas.getContext('2d').drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            const op = Number($id('refOpacity').value) / 100;
            setReference(canvas, op);
          };
          img.onerror = () => URL.revokeObjectURL(url);
          img.src = url;
        });
      }
      const clearBtn = $id('refClearBtn');
      if (clearBtn) clearBtn.addEventListener('click', () => setReference(null));
      const opInput = $id('refOpacity');
      if (opInput) opInput.addEventListener('input', () => {
        const val = Number(opInput.value);
        $id('refOpacityVal').textContent = `${val}%`;
        D.updateFill(opInput);
        if (reference) { reference.opacity = val / 100; drawReference(); }
      });
      const apply = $id('vecEditApply');
      if (apply) apply.addEventListener('click', () => redrawVector());
    }

    return { bind, renderHistory, setReference, drawReference, redrawVector, syncVectorPanel, getReference: () => reference };
  };
})();
