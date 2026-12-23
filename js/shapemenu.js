/* 形状工具：顶栏单按钮激活，类型在下方参数条选择（paint 与 vector 两条参数条共用同一组类型按钮） */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  D.createShapeMenu = ({ els, state, paint, vector }) => {
    /* 形状 id → 所属模块、图标、默认标题 */
    const SHAPES = {
      rect:    { mod: 'paint',  icon: 'i-rect',    title: '形状工具：矩形（拖拽绘制，用当前颜色填充）' },
      ellipse: { mod: 'vector', icon: 'i-ellipse', title: '形状工具：椭圆（拖拽绘制）' },
      polygon: { mod: 'vector', icon: 'i-polygon', title: '形状工具：多边形（逐点点击，点起点闭合 / 双击或 Enter 结束）' },
      line:    { mod: 'vector', icon: 'i-line',    title: '形状工具：直线（拖拽绘制）' }
    };
    let current = 'rect';

    function moduleFor(shape) {
      return SHAPES[shape].mod === 'paint' ? paint : vector;
    }

    /* 当前实际激活的形状工具 id（同时兼容 paint 与 vector 两个模块） */
    function activeShape() {
      const vectorTool = vector.currentTool();
      if (vectorTool !== 'none' && SHAPES[vectorTool]) return vectorTool;
      const paintTool = paint.currentTool();
      if (paintTool !== 'none' && SHAPES[paintTool]) return paintTool;
      return null;
    }

    /* 幂等激活指定形状：已激活则保持，未激活则开启（绕开 setTool 的 toggle 语义） */
    function activateShape(shape) {
      const mod = moduleFor(shape);
      if (mod.currentTool() !== shape) mod.setTool(shape);
    }

    /* 只在形状工具激活时显示类型条；同步高亮与禁用 */
    function syncTypeButtons() {
      const blocked = !state.work || state.cropMode;
      const active = activeShape();
      /* 类型条仅在对应模块的形状工具激活时可见 */
      if (els.shapeTypesPaint) els.shapeTypesPaint.hidden = !(active && SHAPES[active].mod === 'paint');
      if (els.shapeTypesVector) els.shapeTypesVector.hidden = !(active && SHAPES[active].mod === 'vector');
      /* 只同步形状类型条内的按钮，避免误伤填充类型条（同样是 .shape-type） */
      document.querySelectorAll('#shapeTypesPaint .shape-type, #shapeTypesVector .shape-type').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.shape === current);
        btn.disabled = blocked;
      });
    }

    function syncMain() {
      const cfg = SHAPES[current];
      if (els.shapeMainIcon) els.shapeMainIcon.setAttribute('href', `#${cfg.icon}`);
      els.shapeMainBtn.title = cfg.title;
      els.shapeMainBtn.setAttribute('aria-label', cfg.title);
      /* 主按钮高亮：以当前实际激活的形状工具为准，切到非形状工具时自动取消 */
      els.shapeMainBtn.classList.toggle('active', activeShape() !== null);
      syncTypeButtons();
    }

    /* 顶栏单按钮：切换当前形状的激活状态 */
    function onMainClick() {
      if (activeShape() === current) moduleFor(current).stop();
      else activateShape(current);
      syncMain();
    }

    function selectShape(shape) {
      if (!SHAPES[shape]) return;
      current = shape;
      activateShape(shape);
      syncMain();
    }

    function bind() {
      els.shapeMainBtn.addEventListener('click', onMainClick);
      /* 两份参数条的类型按钮统一用事件委托处理 */
      document.addEventListener('click', (event) => {
        /* 只处理形状类型按钮（带 data-shape），填充类型按钮用 data-fill-type，不在此处理 */
        const btn = event.target.closest('.shape-type[data-shape]');
        if (!btn) return;
        selectShape(btn.dataset.shape);
      });
      /* 绘制工具状态变化时刷新主按钮高亮与图标 */
      syncMain();
    }

    /* 供外部（paint/vector 工具状态变化）调用，保持主按钮与当前工具一致 */
    function refresh() {
      const activeTool = activeShape();
      if (activeTool) current = activeTool; // 有形状激活时同步图标；无形状时保留上一次选择
      syncMain();
    }

    return { bind, refresh };
  };
})();
