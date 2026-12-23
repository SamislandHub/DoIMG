/* 扩展工具：吸管取色与色板、涂抹组（模糊/锐化/减淡/加深/涂抹/图章）、对称绘制设置。
   与选区工具共用 #extraActions 参数条，由 app.js 统一协调互斥。 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createExtraTools = ({ els, state, renderer, layers, onCommit = () => {}, onToolOpen = () => {}, onToolChange = () => {} }) => {
    let active = null; // 'eyedropper' | 'smudge' | 'symmetry' | null
    let smudgeType = 'blur';
    let smudgeSize = 24;
    let smudgeStrength = 0.4;
    let drag = null;
    let stampOrigin = null;

    const $ = (id) => document.getElementById(id);

    function activeLayer() {
      return state.layers.find((l) => l.id === state.activeLayerId) || null;
    }

    function toDoc(event) {
      const rect = els.canvasWrap.getBoundingClientRect();
      const scale = state.scale || 1;
      return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
    }

    function toLayer(layer, docPt) {
      const x = docPt.x - (layer.offsetX || 0);
      const y = docPt.y - (layer.offsetY || 0);
      const sx = layer.scaleX || 1, sy = layer.scaleY || 1;
      const w = layer.canvas.width * sx, h = layer.canvas.height * sy;
      let lx = x, ly = y;
      if (layer.rotation) {
        const rad = (-layer.rotation * Math.PI) / 180;
        const cx = w / 2, cy = h / 2;
        const dx = x - cx, dy = y - cy;
        lx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
        ly = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
      }
      return { x: lx / sx, y: ly / sy };
    }

    function syncColors(hex) {
      const list = state.recentColors || (state.recentColors = []);
      const i = list.indexOf(hex);
      if (i >= 0) list.splice(i, 1);
      list.unshift(hex);
      if (list.length > 10) list.length = 10;
      ['paintColor', 'vectorFill', 'vectorStroke', 'textColor', 'shapeColor'].forEach((id) => {
        const el = $(id);
        if (el) el.value = hex;
      });
      renderSwatches();
    }

    function renderSwatches() {
      const box = els.recentColors || $('recentColors');
      if (!box) return;
      box.innerHTML = '';
      (state.recentColors || []).forEach((hex) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'color-swatch';
        btn.style.background = hex;
        btn.title = hex;
        btn.dataset.color = hex;
        if (els.paintColor && els.paintColor.value.toLowerCase() === hex.toLowerCase()) btn.classList.add('active');
        btn.addEventListener('click', () => syncColors(hex));
        box.appendChild(btn);
      });
    }

    /* 局部软边遮罩：把 patch 以径向衰减贴回目标画布 */
    function softComposite(ctx, patch, px, py, radius, alpha = 1) {
      const size = patch.width;
      const mask = document.createElement('canvas');
      mask.width = size; mask.height = size;
      const mctx = mask.getContext('2d');
      const g = mctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, radius);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.7, `rgba(255,255,255,${alpha * 0.75})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = g;
      mctx.fillRect(0, 0, size, size);
      const pctx = patch.getContext('2d');
      pctx.globalCompositeOperation = 'destination-in';
      pctx.drawImage(mask, 0, 0);
      pctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(patch, px, py);
    }

    function applySmudge(ctx, before, p, prev, opts) {
      const radius = Math.max(1, opts.radius);
      const size = Math.ceil(radius * 2 + 4);
      const px = Math.round(p.x - size / 2), py = Math.round(p.y - size / 2);
      const patch = document.createElement('canvas');
      patch.width = size; patch.height = size;
      const pctx = patch.getContext('2d');
      const strength = D.clamp(opts.strength, 0.02, 1);

      if (opts.mode === 'dodge' || opts.mode === 'burn') {
        const g = pctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, radius);
        const color = opts.mode === 'dodge' ? `rgba(255,250,235,${strength * 0.35})` : `rgba(45,30,20,${strength * 0.35})`;
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        pctx.fillStyle = g;
        pctx.fillRect(0, 0, size, size);
        ctx.save();
        ctx.globalCompositeOperation = opts.mode === 'dodge' ? 'color-dodge' : 'multiply';
        ctx.drawImage(patch, px, py);
        ctx.restore();
        return;
      }

      pctx.drawImage(before, px, py, size, size, 0, 0, size, size);
      if (opts.mode === 'blur') {
        const blurred = document.createElement('canvas');
        blurred.width = size; blurred.height = size;
        const bctx = blurred.getContext('2d');
        if ('filter' in bctx) {
          bctx.filter = `blur(${Math.max(0.8, radius * 0.22).toFixed(2)}px)`;
          bctx.drawImage(patch, 0, 0);
          bctx.filter = 'none';
        } else {
          bctx.drawImage(patch, 1, 0);
        }
        pctx.clearRect(0, 0, size, size);
        pctx.globalAlpha = strength;
        pctx.drawImage(blurred, 0, 0);
        pctx.globalAlpha = 1;
      } else if (opts.mode === 'sharpen') {
        const sharp = document.createElement('canvas');
        sharp.width = size; sharp.height = size;
        const sctx = sharp.getContext('2d');
        if ('filter' in sctx) {
          sctx.filter = 'contrast(165%) saturate(108%)';
          sctx.drawImage(patch, 0, 0);
        } else sctx.drawImage(patch, 0, 0);
        pctx.clearRect(0, 0, size, size);
        pctx.globalAlpha = strength;
        pctx.drawImage(sharp, 0, 0);
        pctx.globalAlpha = 1;
      } else if (opts.mode === 'smudge' || opts.mode === 'stamp') {
        const src = opts.mode === 'stamp'
          ? (opts.origin || { x: p.x - radius, y: p.y - radius })
          : (prev || { x: p.x - radius * 0.4, y: p.y - radius * 0.4 });
        const sx = Math.round(src.x - size / 2), sy = Math.round(src.y - size / 2);
        pctx.clearRect(0, 0, size, size);
        pctx.globalAlpha = strength;
        pctx.drawImage(before, sx, sy, size, size, 0, 0, size, size);
        pctx.globalAlpha = 1;
      }
      softComposite(ctx, patch, px, py, radius, 1);
    }

    function smudgeDown(event) {
      if (active !== 'smudge' || event.button !== 0 || !state.work || state.cropMode) return;
      const layer = activeLayer();
      if (!layer || !layer.visible || layer.locked || event.target.closest('[data-handle]')) return;
      event.preventDefault();
      const docPt = toDoc(event);
      if (event.altKey && smudgeType === 'stamp') {
        stampOrigin = docPt;
        $('eyedropperTip').textContent = '已设图章取样点';
        return;
      }
      const next = D.cloneCanvas(layer.canvas);
      layer.canvas = next;
      const before = D.cloneCanvas(next);
      const p = toLayer(layer, docPt);
      drag = { layer, before, ctx: next.getContext('2d'), last: p };
      applySmudge(drag.ctx, before, p, p, {
        mode: smudgeType, radius: smudgeSize, strength: smudgeStrength, origin: stampOrigin && toLayer(layer, stampOrigin)
      });
      renderer.render();
      window.addEventListener('pointermove', smudgeMove);
      window.addEventListener('pointerup', smudgeUp);
      window.addEventListener('pointercancel', smudgeUp);
    }

    function smudgeMove(event) {
      if (!drag) return;
      const p = toLayer(drag.layer, toDoc(event));
      const dist = Math.hypot(p.x - drag.last.x, p.y - drag.last.y);
      const step = Math.max(1, smudgeSize * 0.22);
      const n = Math.max(1, Math.ceil(dist / step));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const cur = { x: drag.last.x + (p.x - drag.last.x) * t, y: drag.last.y + (p.y - drag.last.y) * t };
        applySmudge(drag.ctx, drag.before, cur, drag.last, {
          mode: smudgeType, radius: smudgeSize, strength: smudgeStrength, origin: stampOrigin && toLayer(drag.layer, stampOrigin)
        });
        drag.last = cur;
      }
      renderer.render();
    }

    function smudgeUp() {
      if (!drag) return;
      window.removeEventListener('pointermove', smudgeMove);
      window.removeEventListener('pointerup', smudgeUp);
      window.removeEventListener('pointercancel', smudgeUp);
      drag = null;
      layers.syncPanel();
      onCommit();
    }

    function eyedropperDown(event) {
      if (active !== 'eyedropper' || event.button !== 0 || !state.work || event.target.closest('[data-handle]')) return;
      event.preventDefault();
      const p = toDoc(event);
      const sample = D.Engine.sampleColor(state, p.x, p.y);
      if (!sample || sample.alpha <= 0) {
        $('eyedropperTip').textContent = '此处为透明像素';
        return;
      }
      syncColors(sample.hex);
      $('eyedropperTip').textContent = `已取色 ${sample.hex.toUpperCase()}`;
    }

    function sync() {
      ['selectRegionBtn', 'eyedropperBtn', 'smudgeBtn', 'symmetryBtn'].forEach((id) => {
        const btn = els[id] || $(id);
        if (!btn) return;
        const on = active === id.replace('Btn', '');
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      document.body.classList.toggle('eyedropper-active', active === 'eyedropper');
      document.body.classList.toggle('smudging', active === 'smudge');
      if (els.extraActions) els.extraActions.hidden = !active;
      ['selectionActions', 'eyedropperActions', 'smudgeActions', 'symmetryActions'].forEach((id) => {
        const panel = els[id] || $(id);
        if (panel) panel.hidden = !(active && panel.id === `${active}Actions`);
      });
      if (els.symmetryModes) {
        els.symmetryModes.querySelectorAll('[data-sym]').forEach((b) => b.classList.toggle('active', b.dataset.sym === state.symmetry.mode));
      }
      if (els.symmetrySectorsGroup) els.symmetrySectorsGroup.hidden = !(active === 'symmetry' && state.symmetry.mode === 'radial');
      if (els.smudgeTypes) {
        els.smudgeTypes.querySelectorAll('[data-smudge]').forEach((b) => b.classList.toggle('active', b.dataset.smudge === smudgeType));
      }
      onToolChange();
    }

    function setActive(next) {
      if (active === next) return;
      active = next;
      if (active) onToolOpen();
      sync();
    }

    function stop() { setActive(null); }

    function bind() {
      const map = [['eyedropperBtn', 'eyedropper'], ['smudgeBtn', 'smudge'], ['symmetryBtn', 'symmetry']];
      map.forEach(([id, name]) => {
        const btn = els[id] || $(id);
        if (btn) btn.addEventListener('click', () => setActive(active === name ? null : name));
      });
      els.canvasWrap.addEventListener('pointerdown', eyedropperDown);
      els.canvasWrap.addEventListener('pointerdown', smudgeDown);

      if (els.smudgeTypes) {
        els.smudgeTypes.addEventListener('click', (e) => {
          const b = e.target.closest('[data-smudge]');
          if (!b) return;
          smudgeType = b.dataset.smudge;
          sync();
        });
      }
      const size = $('smudgeSize');
      if (size) size.addEventListener('input', () => {
        smudgeSize = Number(size.value);
        $('smudgeSizeVal').textContent = `${smudgeSize}px`;
        D.updateFill(size);
      });
      const strength = $('smudgeStrength');
      if (strength) strength.addEventListener('input', () => {
        smudgeStrength = Number(strength.value) / 100;
        $('smudgeStrengthVal').textContent = `${strength.value}%`;
        D.updateFill(strength);
      });
      const $id = (id) => $(id);
      $id('smudgeCancel').addEventListener('click', () => stop());

      if (els.symmetryModes) {
        els.symmetryModes.addEventListener('click', (e) => {
          const b = e.target.closest('[data-sym]');
          if (!b) return;
          state.symmetry.mode = b.dataset.sym;
          if (state.symmetry.mode === 'none') setActive(null);
          else sync();
        });
      }
      const sectors = $('symmetrySectors');
      if (sectors) sectors.addEventListener('input', () => {
        state.symmetry.sectors = Number(sectors.value);
        $('symmetrySectorsVal').textContent = sectors.value;
        D.updateFill(sectors);
      });
      $id('symmetryCancel').addEventListener('click', () => {
        state.symmetry.mode = 'none';
        stop();
      });

      document.addEventListener('keydown', (e) => {
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !state.work) return;
        const k = e.key.toLowerCase();
        if (k === 'i') setActive(active === 'eyedropper' ? null : 'eyedropper');
        else if (k === 's') setActive(active === 'smudge' ? null : 'smudge');
      });
      renderSwatches();
      sync();
    }

    return {
      bind, sync, stop, setTool: setActive, isActive: () => active,
      syncColors, renderSwatches,
      setSmudgeType: (t) => { if (D.BLEND_TOOLS[t]) { smudgeType = t; sync(); } },
      getSmudgeType: () => smudgeType,
      setSmudgeSize: (v) => { smudgeSize = D.clamp(Number(v) || 1, 1, 120); $('smudgeSize').value = smudgeSize; $('smudgeSizeVal').textContent = `${smudgeSize}px`; },
      setSmudgeStrength: (v) => { smudgeStrength = D.clamp(Number(v), 0.01, 1); $('smudgeStrength').value = Math.round(smudgeStrength * 100); $('smudgeStrengthVal').textContent = `${Math.round(smudgeStrength * 100)}%`; },
      setSymmetry: (mode, sectors) => {
        if (mode === 'none') state.symmetry.mode = 'none';
        else if (['mirror-x', 'mirror-y', 'quad', 'radial'].includes(mode)) state.symmetry.mode = mode;
        if (sectors) { state.symmetry.sectors = D.clamp(Number(sectors), 2, 24); $('symmetrySectors').value = state.symmetry.sectors; }
        sync();
      }
    };
  };
})();
