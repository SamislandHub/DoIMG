/* 应用入口：依赖装配与事件初始化 */
(function () {
  const D = window.Doimage;

  const els = D.getElements();
  const state = D.createState();
  const renderer = D.createRenderer({ els, state });

  /* 各编辑操作完成后统一提交历史；history 在下方创建 */
  let history = null;
  const commit = () => {
    /* 有选区时，把本次改动限制在选区内，再提交历史 */
    if (D.Engine && history) D.Engine.enforceSelection(state, history.current());
    if (history) history.commit();
  };

  const layers = D.createLayers({ els, state, renderer, onCommit: commit });
  /* 旋转参数条与绘制工具互斥，二者在创建时互相引用，用变量延后赋值 */
  let transformRef = null;
  let paintRef = null;
  let vectorRef = null;
  let shapeMenuRef = null;
  let selectRef = null;
  let selectionRef = null;
  let extraRef = null;
  let move = null;
  /* 裁剪、旋转进行中锁定图层面板与新建入口，避免中途改动图层 */
  function syncLayerLock() {
    const locked = !!state.cropMode || !els.rotateActions.hidden;
    state.layerLocked = locked;
    if (els.panel) els.panel.inert = locked;
    els.textBtn.disabled = locked || !state.work;
    els.imageBtn.disabled = locked || !state.work;
  }

  const crop = D.createCrop({
    els,
    state,
    renderer,
    layers,
    onCommit: commit,
    /* 裁剪模式下顶栏的画笔/橡皮/填充需要同步禁用，图层移动也需禁用 */
    onModeChange: () => {
      paint.syncTools();
      if (vectorRef) vectorRef.syncTools();
      if (selectRef) selectRef.stop();
      if (selectionRef) selectionRef.stop();
      if (extraRef) extraRef.stop();
      if (move) move.sync();
      if (transformRef) transformRef.close();
      syncLayerLock();
    }
  });
  const tune = D.createTune({ els, state, renderer, onCommit: commit });
  const transform = D.createTransform({
    els,
    state,
    renderer,
    crop,
    layers,
    onCommit: commit,
    onOpen: () => {
      if (paintRef) paintRef.stop();
      if (vectorRef) vectorRef.stop();
      if (selectRef) selectRef.stop();
      if (selectionRef) selectionRef.stop();
      if (extraRef) extraRef.stop();
    },
    onToggle: syncLayerLock
  });
  transformRef = transform;
  const exporter = D.createExporter({ state });
  /* guides 稍后创建，平移时通过回调刷新标尺与辅助线 */
  let guides = null;
  const zoom = D.createZoom({
    els,
    state,
    renderer,
    onViewChange: () => { if (guides) guides.refresh(); }
  });
  guides = D.createGuides({ els, state, renderer });
  history = D.createHistory({ els, state, renderer, layers, tune, crop });
  const paint = D.createPaint({
    els,
    state,
    renderer,
    layers,
    onCommit: commit,
    /* 选中绘制工具时正式关闭旋转参数条，确保图层面板重新可交互 */
    onToolOpen: () => {
      if (transformRef) transformRef.close();
      if (vectorRef) vectorRef.stop();
      if (selectRef) selectRef.stop();
      if (selectionRef) selectionRef.stop();
      if (extraRef) extraRef.stop();
    },
    onToolChange: () => { if (shapeMenuRef) shapeMenuRef.refresh(); },
    getVector: () => vectorRef
  });
  paintRef = paint;
  const vector = D.createVector({
    els,
    state,
    renderer,
    layers,
    onCommit: commit,
    onToolOpen: () => {
      if (paintRef) paintRef.stop();
      if (transformRef) transformRef.close();
      if (selectRef) selectRef.stop();
      if (selectionRef) selectionRef.stop();
      if (extraRef) extraRef.stop();
    },
    onToolChange: () => {
      if (shapeMenuRef) shapeMenuRef.refresh();
      if (paintRef) paintRef.syncTools();
    }
  });
  vectorRef = vector;
  const shapeMenu = D.createShapeMenu({ els, state, paint, vector });
  shapeMenuRef = shapeMenu;
  selectRef = D.createSelect({
    els,
    state,
    layers,
    onToolOpen: () => {
      if (paintRef) paintRef.stop();
      if (vectorRef) vectorRef.stop();
      if (transformRef) transformRef.close();
      if (selectionRef) selectionRef.stop();
      if (extraRef) extraRef.stop();
    },
    onToolChange: () => {
      if (shapeMenuRef) shapeMenuRef.refresh();
      if (move) move.sync();
    }
  });
  selectionRef = D.createSelectionTool({
    els, state, renderer,
    onToolOpen: () => {
      if (paintRef) paintRef.stop();
      if (vectorRef) vectorRef.stop();
      if (selectRef) selectRef.stop();
      if (transformRef) transformRef.close();
      if (extraRef) extraRef.stop();
    }
  });
  extraRef = D.createExtraTools({
    els, state, renderer, layers, onCommit: commit,
    onToolOpen: () => {
      if (paintRef) paintRef.stop();
      if (vectorRef) vectorRef.stop();
      if (selectRef) selectRef.stop();
      if (transformRef) transformRef.close();
      if (selectionRef) selectionRef.stop();
    }
  });
  move = D.createMove({ els, state, renderer, layers, select: selectRef, onCommit: commit });
  const proFeatures = D.createProFeatures({ els, state, renderer, layers, history, onCommit: commit });

  /* 新建或导入后统一回到适配视图、清空辅助线与平移并重建历史 */
  function onLoaded() {
    crop.exit();
    if (transformRef) transformRef.close();
    if (vectorRef) vectorRef.stop();
    if (paintRef) paintRef.stop();
    if (selectRef) selectRef.stop();
    if (selectionRef) selectionRef.stop();
    if (extraRef) extraRef.stop();
    D.Engine.clearSelection(state);
    if (shapeMenuRef) shapeMenuRef.refresh();
    tune.sync();
    state.zoom = 'fit';
    state.panX = 0;
    state.panY = 0;
    state.guides = [];
    history.reset();
  }

  const newdoc = D.createNewDoc({ els, state, renderer, layers, onLoaded });
  const importer = D.createImporter({ els, state, renderer, layers, onLoaded });
  const project = D.createProject({ els, state, layers, renderer, tune, history, onLoaded });
  const controls = D.createControls({ els, state, exporter, project });
  const shortcuts = D.createShortcuts({ state, importer, exportDialog: controls, crop, newdoc, zoom, guides, history });

  function resetAll() {
    if (!state.source) return;
    crop.exit();
    layers.reset(D.cloneCanvas(state.source), '背景');
    state.adjustments = { ...D.DEFAULTS };
    state.preset = 'none';
    tune.sync();
    renderer.render();
    commit();
  }

  function init() {
    D.setLoaded(els, false);
    crop.bind();
    tune.bind();
    transform.bind();
    layers.bind();
    paint.bind();
    vector.bind();
    shapeMenu.bind();
    selectRef.bind();
    selectionRef.bind();
    extraRef.bind();
    move.bind();
    proFeatures.bind();
    importer.bind();
    newdoc.bind();
    controls.bind();
    zoom.bind();
    guides.bind();
    history.bind();
    shortcuts.bind();
    els.resetBtn.addEventListener('click', resetAll);

    /* 双击画布：按指针位置自动切换选中图层并切到选择工具；文字层同时聚焦右侧输入框直接改字。
       用 pointerdown 自行判双次点击：文字层控制框 #layerBox 盖在文字上且是 canvas 的兄弟节点，
       dblclick 不会冒泡到 canvas；move.down 的 preventDefault 也可能抑制兼容鼠标事件。 */
    /* 笔画间隙兜底：按文字层包围盒（反向抵消偏移、旋转与缩放）命中 */
    function textLayerByBounds(clientX, clientY) {
      if (!state.work) return null;
      const rect = els.canvasWrap.getBoundingClientRect();
      const scale = state.scale || 1;
      if (!rect.width || !rect.height || !scale) return null;
      const docX = (clientX - rect.left) / scale;
      const docY = (clientY - rect.top) / scale;
      for (let i = state.layers.length - 1; i >= 0; i--) {
        const layer = state.layers[i];
        if (layer.type !== 'text' || !layer.visible || layer.opacity <= 0) continue;
        const width = layer.canvas.width * (layer.scaleX || 1);
        const height = layer.canvas.height * (layer.scaleY || 1);
        let x = docX - (layer.offsetX || 0);
        let y = docY - (layer.offsetY || 0);
        if (layer.rotation) {
          const rad = (-layer.rotation * Math.PI) / 180;
          const cx = width / 2;
          const cy = height / 2;
          const dx = x - cx;
          const dy = y - cy;
          x = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
          y = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
        }
        x /= (layer.scaleX || 1);
        y /= (layer.scaleY || 1);
        if (x >= 0 && y >= 0 && x < layer.canvas.width && y < layer.canvas.height) return layer;
      }
      return null;
    }

    /* 像素命中优先；落在文字笔画间隙或背景上时再用包围盒兜底 */
    function layerAtDouble(clientX, clientY) {
      const hit = selectRef.hitTest(clientX, clientY);
      if (hit && !hit.isBase) return hit;
      const text = textLayerByBounds(clientX, clientY);
      if (text) return text;
      return hit || null;
    }

    let lastTap = { t: 0, x: 0, y: 0 };
    els.canvasWrap.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !state.work || state.cropMode || state.layerLocked) return;
      if (['painting', 'selecting-region', 'eyedropper-active', 'smudging'].some((c) => document.body.classList.contains(c))) return;
      if (event.target.closest('[data-handle]')) return;
      const now = Date.now();
      const isDouble = now - lastTap.t < 400
        && Math.abs(event.clientX - lastTap.x) < 8
        && Math.abs(event.clientY - lastTap.y) < 8;
      lastTap = { t: now, x: event.clientX, y: event.clientY };
      if (!isDouble) return;
      lastTap.t = 0;
      const hit = layerAtDouble(event.clientX, event.clientY);
      if (!hit) return;
      event.preventDefault();
      /* 无论当前处于哪个非绘制工具，双击一律切回选择工具并按命中点切换选中 */
      if (!selectRef.isActive()) selectRef.setTool(true);
      if (hit.id !== state.activeLayerId) layers.select(hit.id);
      if (hit.type === 'text') {
        if (document.body.classList.contains('panel-hidden')) els.panelToggle.click();
        if (els.tabLayers.getAttribute('aria-selected') !== 'true') els.tabLayers.click();
        els.textContent.focus();
        els.textContent.select();
      }
    });

    /* 打开 .doimg 工程：恢复全部图层与调整参数 */
    if (els.openProjectBtn && els.projectFileInput) {
      els.openProjectBtn.addEventListener('click', () => els.projectFileInput.click());
      els.projectFileInput.addEventListener('change', async () => {
        const file = els.projectFileInput.files && els.projectFileInput.files[0];
        els.projectFileInput.value = '';
        if (!file) return;
        try {
          await project.importProject(file);
        } catch (err) {
          window.alert(`工程导入失败：${err.message || err}`);
        }
      });
    }

    let resizeFrame = 0;
    window.addEventListener('resize', () => {
      if (!state.work) return;
      if (resizeFrame) cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0;
        if (state.cropMode) crop.relayout();
        else renderer.render();
      });
    });

    D.installAPI({
      els, state, renderer, layers, paint, vector,
      select: selectRef, selection: selectionRef, extra: extraRef,
      crop, transform, history, project, exporter, newdoc, tune, proFeatures,
      commit, onLoaded
    });
    tune.sync();
    newdoc.create();
  }

  init();
})();
