/* 图层数据模型：统一的 Layer 基类，以及按用途继承扩展的具体图层类型。
   约定：type 字段是持久化/兼容用的类型标识；原型只提供语义与便捷方法，
   所有模块仍按公开字段读写，因此快照（{...layer}）与工程序列化均可安全使用。 */
(function () {
  const D = (window.Doimage = window.Doimage || {});

  class Layer {
    constructor(canvas, name, options = {}) {
      this.id = options.id;
      this.name = name || '图层';
      this.canvas = canvas;
      this.visible = options.visible !== false;
      this.opacity = Number.isFinite(options.opacity) ? options.opacity : 1;
      this.isBase = !!options.isBase;
      this.type = options.type || 'raster';
      /* offsetX/offsetY：相对背景画布的像素偏移；rotation：绕自身中心的角度（度）；scaleX/scaleY：图层级缩放 */
      this.offsetX = options.offsetX || 0;
      this.offsetY = options.offsetY || 0;
      this.rotation = options.rotation || 0;
      this.scaleX = Number.isFinite(options.scaleX) ? options.scaleX : 1;
      this.scaleY = Number.isFinite(options.scaleY) ? options.scaleY : 1;
      this.shape = options.shape || null;
      /* 扩展字段：混合模式、蒙版、图层组与锁定 */
      this.blend = options.blend || 'source-over';
      this.mask = options.mask || null;
      this.maskVersion = options.maskVersion || 0;
      this.groupId = options.groupId || null;
      this.isGroup = !!options.isGroup;
      this.locked = !!options.locked;
    }

    get kind() { return this.type; }
    get width() { return this.canvas.width; }
    get height() { return this.canvas.height; }

    /* 快照：保留全部自有数据字段，不携带 canvas 引用以外的原型方法 */
    snapshot() { return { ...this }; }

    /* 可序列化元数据：工程文件只保存画布 PNG 与这些字段 */
    metadata() {
      const { canvas, ...rest } = this;
      return JSON.parse(JSON.stringify(rest));
    }
  }

  class BaseLayer extends Layer {
    constructor(canvas, name, options = {}) { super(canvas, name, { ...options, isBase: true, type: 'base' }); }
  }

  class RasterLayer extends Layer {
    constructor(canvas, name, options = {}) { super(canvas, name, { ...options, type: options.type || 'raster' }); }
  }

  class ImageLayer extends Layer {
    constructor(canvas, name, options = {}) { super(canvas, name, { ...options, type: 'image' }); }
  }

  class TextLayer extends Layer {
    constructor(canvas, name, options = {}) {
      super(canvas, name, { ...options, type: 'text' });
      this.text = options.text != null ? options.text : '';
      this.fontSize = options.fontSize || 48;
      this.color = options.color || '#111111';
      this.fontFamily = options.fontFamily || '"Microsoft YaHei", "PingFang SC", sans-serif';
      this.bold = !!options.bold;
      this.italic = !!options.italic;
      this.textAlign = options.textAlign || 'center';
      this.strokeColor = options.strokeColor || '#3a2b1a';
      this.strokeWidth = options.strokeWidth || 0;
      this.shadowColor = options.shadowColor || '#000000';
      this.shadowBlur = options.shadowBlur || 0;
    }
  }

  class ShapeLayer extends Layer {
    constructor(canvas, name, options = {}) {
      super(canvas, name, { ...options, type: options.type || 'raster' });
      this.shape = options.shape || { radius: { tl: 0, tr: 0, br: 0, bl: 0 }, color: '#111111' };
    }
  }

  class GroupLayer extends Layer {
    constructor(canvas, name, options = {}) { super(canvas, name, { ...options, type: 'group', isGroup: true }); }
  }

  const TYPES = { base: BaseLayer, raster: RasterLayer, image: ImageLayer, text: TextLayer, shape: ShapeLayer, group: GroupLayer };

  /* 统一创建入口：type 为 base/image/text/shape/raster */
  D.createLayer = (type, canvas, name, options = {}) => {
    const Cls = TYPES[type] || RasterLayer;
    return new Cls(canvas, name, options);
  };

  /* 由普通快照/工程数据恢复原型：保留 id 与全部字段，供历史撤销与工程导入使用 */
  D.rehydrateLayer = (data) => {
    if (!data) return null;
    if (data instanceof Layer) return data;
    const type = data.isGroup ? 'group' : data.isBase ? 'base' : data.shape ? 'shape' : data.type;
    const Cls = TYPES[type] || RasterLayer;
    const layer = new Cls(data.canvas, data.name, data);
    Object.assign(layer, data);
    return layer;
  };

  D.Layer = Layer;
  D.BaseLayer = BaseLayer;
  D.RasterLayer = RasterLayer;
  D.ImageLayer = ImageLayer;
  D.TextLayer = TextLayer;
  D.ShapeLayer = ShapeLayer;
  D.GroupLayer = GroupLayer;
})();
