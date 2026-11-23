/* 应用入口：依赖装配与事件初始化 */
(function () {
  const D = window.Doimage;

  const els = D.getElements();
  const state = D.createState();
  const renderer = D.createRenderer({ els, state });

  /* 各编辑操作完成后统一提交历史；history 在下方创建 */
  let history = null;
  const commit = () => { if (history) history.commit(); };

  const layers = D.createLayers({ els, state, renderer, onCommit: commit });
  /* 旋转参数条与绘制工具互斥，二者在创建时互相引用，用变量延后赋值 */
  let transformRef = null;
  let paintRef = null;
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
      move.sync();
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
    onOpen: () => { if (paintRef) paintRef.stop(); },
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
    onToolOpen: () => { if (transformRef) transformRef.close(); }
  });
  paintRef = paint;
  const move = D.createMove({ els, state, renderer, layers, onCommit: commit });

  /* 新建或导入后统一回到适配视图、清空辅助线与平移并重建历史 */
  function onLoaded() {
    crop.exit();
    if (transformRef) transformRef.close();
    tune.sync();
    state.zoom = 'fit';
    state.panX = 0;
    state.panY = 0;
    state.guides = [];
    history.reset();
  }

  const newdoc = D.createNewDoc({ els, state, renderer, layers, onLoaded });
  const importer = D.createImporter({ els, state, renderer, layers, onLoaded });
  const controls = D.createControls({ els, state, exporter });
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
    move.bind();
    importer.bind();
    newdoc.bind();
    controls.bind();
    zoom.bind();
    guides.bind();
    history.bind();
    shortcuts.bind();
    els.resetBtn.addEventListener('click', resetAll);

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

    tune.sync();
    newdoc.create();
  }

  init();
})();
