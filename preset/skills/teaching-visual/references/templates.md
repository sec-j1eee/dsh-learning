# 骨架模板：直接抄，再改内容

两个骨架都满足尺寸、主题变量、自包含的要求。复制后**只改内容和坐标**，不要改外层结构。

**不要自己定义 `:root` 颜色变量**：宿主会注入一套，自己再定义就会覆盖掉深色主题。所有颜色都写成 `var(--名字, 回退值)`。

## 一、SVG 骨架（静态结构）

````
```visual svg
<svg viewBox="0 0 760 400" role="img" aria-label="一句话描述这张图">
  <defs>
    <marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/>
    </marker>
    <marker id="ahd" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#94a3b8"/>
    </marker>
  </defs>
  <style>
    text { font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif; }
    .title { font-size: 15px; font-weight: 600; fill: var(--fg, #1f2937); }
    .sub   { font-size: 11.5px; fill: var(--muted, #6b7280); }
    .hd    { font-size: 12.5px; font-weight: 600; fill: var(--fg, #1f2937); }
    .row   { font-size: 12.5px; fill: var(--fg, #1f2937); }
    .box   { fill: var(--surface, #ffffff); stroke: var(--line, #cbd5e1); stroke-width: 1.2; }
    .hi    { fill: var(--accent-soft, #dbeafe); }
    .div   { stroke: var(--line, #e5e7eb); stroke-width: 1; }
    .path  { stroke: var(--accent, #2563eb); stroke-width: 1.8; fill: none; marker-end: url(#ah); }
    .hint  { stroke: var(--hint, #94a3b8); stroke-width: 1.2; stroke-dasharray: 5 4; fill: none; marker-end: url(#ahd); }
  </style>

  <text class="title" x="40" y="34">图标题：这张图回答什么问题</text>
  <text class="sub" x="40" y="54">示意：省略了……（没有简化就删掉这一行）</text>

  <rect class="box" x="40" y="150" width="190" height="130" rx="6"/>
  <text class="hd" x="54" y="174">方框一</text>
  <line class="div" x1="40" y1="184" x2="230" y2="184"/>
  <text class="row" x="54" y="206">条目 0x00 → 0x07</text>
  <text class="row" x="54" y="234">条目 0x01 → 0x09</text>

  <rect class="box" x="290" y="150" width="190" height="130" rx="6"/>
  <text class="hd" x="304" y="174">方框二</text>
  <line class="div" x1="290" y1="184" x2="480" y2="184"/>
  <text class="row" x="304" y="206">条目</text>

  <rect class="box" x="540" y="150" width="190" height="130" rx="6"/>
  <text class="hd" x="554" y="174">方框三</text>

  <path class="path" d="M230,214 L290,214"/>
  <text class="sub" x="260" y="206" text-anchor="middle">这一步做什么</text>

  <path class="hint" d="M440,214 L540,214"/>

  <text class="sub" x="40" y="312">① 第一步计算：什么 × 什么 + 什么 → 得到什么</text>
  <text class="sub" x="40" y="334">② 第二步计算：和上面同一层级的第二句话</text>

  <line class="path" x1="40" y1="372" x2="70" y2="372"/>
  <text class="sub" x="78" y="376">实际路径</text>
  <line class="hint" x1="200" y1="372" x2="230" y2="372"/>
  <text class="sub" x="238" y="376">字段作用范围</text>
</svg>
```
````

改动要点：

- `aria-label` 必须换成真实描述，不要留模板文字。
- 方框数量按需要增减；超过 3 个横向排不下，改两行或换布局。
- 高亮行用 `<rect class="hi">` 压在对应行下面，位置对齐该行 `y - 20`、高 28。
- 有标题副标题就保留，没有就删掉那一行，不要留空。
- **①②③ 步骤条一行一条**，`y` 每次 +20；不要两个步骤共用一行，也不要塞进方框上方的窄缝（那里没有空间）。

## 二、HTML 动画骨架（状态迁移）

````
```visual html
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 10px 12px 12px; color: var(--fg, #1f2937); font: 14px/1.5 "Segoe UI", "Microsoft YaHei", system-ui, sans-serif; }
  .wrap { max-width: 800px; margin: 0 auto; }
  .stage-wrap { position: relative; width: 100%; overflow: hidden; }
  .stage { position: relative; width: 780px; height: 360px; transform-origin: top left; }
  .stage svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .node { position: absolute; width: 120px; height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1.5px solid var(--line, #cbd5e1); border-radius: 10px; background: var(--surface, #ffffff); color: var(--fg, #1f2937); transition: .25s; }
  .node.on { border-color: var(--accent, #2563eb); background: var(--accent-soft, #dbeafe); }
  .edge { stroke: var(--hint, #94a3b8); stroke-width: 1.8; fill: none; marker-end: url(#a); }
  .edge.on { stroke: var(--accent, #2563eb); stroke-width: 3; marker-end: url(#a-on); }
  .elabel { font-size: 11.5px; fill: var(--muted, #6b7280); }
  .elabel.on { fill: var(--accent, #2563eb); font-weight: 600; }
  .cap { min-height: 42px; margin: 4px 0 10px; font-size: 13px; }
  .cap b { color: var(--accent, #2563eb); font-variant-numeric: tabular-nums; margin-right: 6px; }
  .bar { display: flex; align-items: center; gap: 8px; }
  button { font: inherit; font-size: 13px; padding: 4px 12px; border: 1px solid var(--line, #cbd5e1); border-radius: 8px; background: var(--panel, #f8fafc); color: var(--fg, #1f2937); cursor: pointer; }
  button:disabled { opacity: .45; cursor: default; }
  button.primary { background: var(--accent, #2563eb); border-color: var(--accent, #2563eb); color: #fff; }
  .count { margin-left: auto; font-size: 12px; color: var(--muted, #6b7280); font-variant-numeric: tabular-nums; }
</style>

<div class="wrap">
  <div class="stage-wrap" id="wrap">
    <div class="stage" id="stage">
      <svg viewBox="0 0 780 360" aria-hidden="true">
        <defs>
          <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#94a3b8"/></marker>
          <marker id="a-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/></marker>
        </defs>
        <path class="edge" id="e1" d="M160,80 L240,80"/>
        <text class="elabel" id="l1" x="200" y="70" text-anchor="middle">转移条件</text>
      </svg>
      <div class="node" id="n1" style="left:40px;top:48px">状态 A</div>
      <div class="node" id="n2" style="left:240px;top:48px">状态 B</div>
      <div class="node" id="n3" style="left:240px;top:220px">状态 C</div>
    </div>
  </div>
  <p class="cap" id="cap"></p>
  <div class="bar">
    <button type="button" id="reset">重置</button>
    <button type="button" id="prev">上一步</button>
    <button type="button" id="play" class="primary">播放</button>
    <button type="button" id="next">下一步</button>
    <span class="count" id="count"></span>
  </div>
</div>

<script>
(function () {
  var STEPS = [
    { node: 'n1', edge: null, text: '起始状态：说明此时进程/数据在哪' },
    { node: 'n2', edge: 'e1', text: '这一步发生了什么，为什么' }
  ];
  var NODES = ['n1', 'n2', 'n3'];
  var EDGES = ['e1'];
  var LABELS = { e1: 'l1' };

  var at = 0, timer = null;
  var cap = document.getElementById('cap');
  var count = document.getElementById('count');
  var play = document.getElementById('play');
  var prev = document.getElementById('prev');
  var next = document.getElementById('next');

  function clear() {
    NODES.forEach(function (id) { document.getElementById(id).classList.remove('on'); });
    EDGES.forEach(function (id) {
      document.getElementById(id).classList.remove('on');
      var label = document.getElementById(LABELS[id]);
      if (label) label.classList.remove('on');
    });
  }

  function render() {
    clear();
    var step = STEPS[at];
    document.getElementById(step.node).classList.add('on');
    if (step.edge) {
      document.getElementById(step.edge).classList.add('on');
      var label = document.getElementById(LABELS[step.edge]);
      if (label) label.classList.add('on');
    }
    cap.innerHTML = '<b>' + (at + 1) + ' / ' + STEPS.length + '</b>' + step.text;
    count.textContent = (at + 1) + ' / ' + STEPS.length;
    prev.disabled = at === 0;
    next.disabled = at === STEPS.length - 1;
    if (at === STEPS.length - 1) stop();
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    play.textContent = '播放';
  }

  function forward() { if (at < STEPS.length - 1) { at += 1; render(); } }
  function back() { if (at > 0) { at -= 1; render(); } }

  var wrap = document.getElementById('wrap');
  var stage = document.getElementById('stage');
  function fit() {
    var scale = Math.min(1, wrap.clientWidth / 780);
    stage.style.transform = 'scale(' + scale + ')';
    wrap.style.height = (360 * scale) + 'px';
  }
  if (window.ResizeObserver) new ResizeObserver(fit).observe(wrap);
  window.addEventListener('resize', fit);
  fit();

  play.addEventListener('click', function () {
    if (timer) { stop(); return; }
    if (at === STEPS.length - 1) { at = 0; render(); }
    play.textContent = '暂停';
    timer = setInterval(forward, 1600);
  });
  next.addEventListener('click', function () { stop(); forward(); });
  prev.addEventListener('click', function () { stop(); back(); });
  document.getElementById('reset').addEventListener('click', function () { stop(); at = 0; render(); });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowRight') { event.preventDefault(); stop(); forward(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); stop(); back(); }
  });

  render();
})();
</script>
```
````

改动要点：

- `STEPS` 里 `node` / `edge` 必须用下面真实存在的 `id`，写错会静默不动（控制台报 null 错误）。
- 新增状态就加一个 `.node` 和一个 id，并加进 `NODES`；新增转移就加一条 `.edge` 和 `EDGES`。
- 5–9 步。超过 9 步说明值得拆成两轮。
- 舞台尺寸固定 780×360；状态多了就把节点排成两行，不要缩小框。
- 这个片段**没有** `<!doctype>`、`<html>`、`<body>`，也没有 `:root`，这是刻意的：宿主会补上外壳和主题变量。
