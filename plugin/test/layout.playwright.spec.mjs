import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', viewport: { width: 1000, height: 720 } })

function fixture() {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const match = /const STYLES = \[([\s\S]*?)\]\.join\(''\)/.exec(source)
  if (match === null) throw new Error('STYLES not found')
  const styles = eval('[' + match[1] + ']').join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
:root{--dsw-alias-bg-layer-1:#1b1c20;--dsw-alias-bg-layer-2:#22242a;--dsw-alias-bg-overlay:#121316;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#999;--dsw-alias-border-l1:#333;--dsw-alias-border-l2:#444;--dsw-alias-brand-primary:#7aa2ff;--dsw-alias-state-error-primary:#ff7a7a;--dsw-alias-state-success-primary:#7ad49a;}
body{margin:0;background:#0d0e11;color:#eee;font-family:system-ui,sans-serif;padding:20px;}
${styles}
</style></head><body>
<div class="dsh-lb-generate" style="width:720px;min-width:0;">
  <div class="dsh-lb-generate-picker">
    <div class="dsh-lb-generate-picker-head"><span class="dsh-lb-generate-picker-label">从资料库选择</span><span class="dsh-lb-generate-picked">已选 0 个资料库文件</span><button class="dsh-lb-course-mini">清空路径</button></div>
    <div class="dsh-lb-generate-tree">
      <div class="dsh-lb-generate-tree-root"><div class="dsh-lb-generate-tree-root-head">课件 · 21</div>
        <label class="dsh-lb-generate-tree-file"><input type="checkbox"><span>conc-1.pdf</span></label>
        <label class="dsh-lb-generate-tree-file"><input type="checkbox"><span>conc-2.pdf</span></label>
        <details class="dsh-lb-generate-tree-node"><summary>Translate · 11</summary><label class="dsh-lb-generate-tree-file"><input type="checkbox"><span>conc-1-中文版.pdf</span></label></details>
        <details class="dsh-lb-generate-tree-node"><summary>conc-1-中文版 · 1</summary><label class="dsh-lb-generate-tree-file"><input type="checkbox"><span>conc-1-中文版.pdf</span></label></details>
      </div>
      <div class="dsh-lb-generate-tree-root"><div class="dsh-lb-generate-tree-root-head">教材 · 24</div>
        <details class="dsh-lb-generate-tree-node"><summary>ppt · 9</summary><label class="dsh-lb-generate-tree-file"><input type="checkbox"><span>vm1.pdf</span></label></details>
      </div>
    </div>
  </div>
</div>
</body></html>`
}

function libraryFixture() {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const match = /const STYLES = \[([\s\S]*?)\]\.join\(''\)/.exec(source)
  if (match === null) throw new Error('STYLES not found')
  const styles = eval('[' + match[1] + ']').join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
:root{--dsw-alias-bg-layer-1:#1b1c20;--dsw-alias-bg-layer-2:#22242a;--dsw-alias-bg-overlay:#121316;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#999;--dsw-alias-border-l1:#333;--dsw-alias-border-l2:#444;--dsw-alias-brand-primary:#7aa2ff;--dsw-alias-state-error-primary:#ff7a7a;--dsw-alias-state-success-primary:#7ad49a;}
body{margin:0;background:#0d0e11;color:#eee;font-family:system-ui,sans-serif;padding:20px;}
${styles}
</style></head><body>
<div class="dsh-lb-library-preview" style="width:360px;height:420px;">
  <div class="dsh-lb-library-preview-title" role="tablist"><button role="tab" aria-selected="true" class="dsh-lb-library-preview-tab is-active">预览</button><button role="tab" aria-selected="false" class="dsh-lb-library-preview-tab">概述</button></div>
  <div class="dsh-lb-library-excerpt dsh-lb-library-excerpt-md dsh-cr-md"><h2>标题</h2><p><strong>粗体</strong> 和 <code>code</code></p><ul><li>第一项</li><li>第二项</li></ul></div>
  <button class="dsh-lb-course-mini dsh-lb-library-more">显示更多（还有 20 个）</button>
  <label class="dsh-lb-library-overview-range"><span>范围</span><input disabled placeholder="页码范围仅对 PDF 生效"></label>
</div>
</body></html>`
}

test('library markdown preview is readable and range input is disabled for text', async ({ page }) => {
  await page.setContent(libraryFixture())
  const style = await page.locator('.dsh-lb-library-excerpt-md').evaluate((element) => ({
    whiteSpace: getComputedStyle(element).whiteSpace,
    fontFamily: getComputedStyle(element).fontFamily,
  }))
  expect(style.whiteSpace).toBe('normal')
  expect(style.fontFamily.toLowerCase()).not.toContain('monospace')
  await expect(page.locator('.dsh-lb-library-excerpt-md h2')).toHaveText('标题')
  await expect(page.locator('.dsh-lb-library-excerpt-md li')).toHaveCount(2)
  await expect(page.locator('.dsh-lb-library-overview-range input')).toBeDisabled()
  await expect(page.locator('.dsh-lb-library-preview-tab.is-active')).toHaveText('预览')
  await expect(page.locator('.dsh-lb-library-more')).toBeVisible()
  await expect(page.locator('[role="tab"]')).toHaveCount(2)
})

function walkthroughFixture() {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const match = /const STYLES = \[([\s\S]*?)\]\.join\(''\)/.exec(source)
  if (match === null) throw new Error('STYLES not found')
  const styles = eval('[' + match[1] + ']').join('')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
:root{--dsw-alias-bg-layer-1:#1b1c20;--dsw-alias-bg-layer-2:#22242a;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#999;--dsw-alias-border-l1:#333;--dsw-alias-brand-primary:#7aa2ff;}
body{margin:0;background:#0d0e11;color:#eee;font-family:system-ui,sans-serif;padding:20px;}
${styles}
</style></head><body>
<div class="dsh-cr-walk"><div class="dsh-cr-walk-wide"><div class="dsh-cr-walk-grid">
<div class="dsh-cr-walk-row"><span class="dsh-cr-walk-no">4</span><span class="dsh-cr-walk-code">void *mythread(void *arg) {</span><span class="dsh-cr-walk-grip"></span><span class="dsh-cr-walk-note">start_routine 签名：void* 入参、void* 返回，正好匹配 create 的第 3 参数要求。</span></div>
</div></div></div>
</body></html>`
}

test('walkthrough notes are capped and pulled left of the far edge', async ({ page }) => {
  await page.setContent(walkthroughFixture())
  const row = page.locator('.dsh-cr-walk-row')
  const note = page.locator('.dsh-cr-walk-note')
  const code = page.locator('.dsh-cr-walk-code')
  const rowWidth = await row.evaluate((element) => element.getBoundingClientRect().width)
  const noteBox = await note.boundingBox()
  const codeBox = await code.boundingBox()
  expect(rowWidth).toBeGreaterThan(800)
  expect(noteBox.width).toBeGreaterThanOrEqual(300)
  expect(noteBox.width).toBeLessThanOrEqual(481)
  expect(noteBox.x).toBeLessThan(rowWidth * 0.72)
  expect(codeBox.width).toBeGreaterThan(300)
})

test('narrow window keeps the home overview panel instead of hiding it', async ({ page }) => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const styles = eval('[' + /const STYLES = \[([\s\S]*?)\]\.join\(''\)/.exec(source)[1] + ']').join('')
  const body = `<!doctype html><html><head><meta charset="utf-8"><style>
:root{--dsw-alias-bg-layer-1:#ffffff;--dsw-alias-bg-layer-2:#f4f5f7;--dsw-alias-label-primary:#111318;--dsw-alias-label-secondary:#5b6270;--dsw-alias-border-l1:rgba(0,0,0,.12);--dsw-alias-border-l2:rgba(0,0,0,.2);--dsw-alias-brand-primary:#4176e6;}
body{margin:0;background:#fff;color:#111;font-family:system-ui,sans-serif;}
${styles}
</style></head><body>
<div class="dsh-lb-home-body">
  <main class="dsh-lb-home-main">
    <div class="dsh-lb-home-section"><h2>我的课程</h2><span>7</span></div>
    <div class="dsh-lb-home-grid">
      <button class="dsh-lb-home-card"><span class="dsh-lb-home-card-name">密码学及应用</span><span class="dsh-lb-home-card-mark">→</span></button>
      <button class="dsh-lb-home-card"><span class="dsh-lb-home-card-name">算法设计与分析</span><span class="dsh-lb-home-card-mark">→</span></button>
    </div>
  </main>
  <aside class="dsh-lb-home-aside">
    <section class="dsh-lb-home-panel dsh-lb-home-overview">
      <div class="dsh-lb-home-panel-head"><h3>学习概览</h3></div>
      <div class="dsh-lb-home-stats"><div><span>知识点</span><b>42</b></div><div><span>待复习</span><b>7</b></div></div>
    </section>
  </aside>
</div>
</body></html>`

  await page.route('http://home.test/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }))
  await page.setViewportSize({ width: 1000, height: 700 })
  await page.goto('http://home.test/home')

  const aside = page.locator('.dsh-lb-home-aside')
  await expect(aside).toBeVisible()
  const display = await aside.evaluate((node) => getComputedStyle(node).display)
  expect(display).not.toBe('none')
  const mainBox = await page.locator('.dsh-lb-home-main').boundingBox()
  const asideBox = await aside.boundingBox()
  expect(asideBox.y).toBeGreaterThan(mainBox.y + mainBox.height - 1)
  // Stacked, it must still span the content column (align-self:start used to shrink it).
  expect(Math.abs(asideBox.width - mainBox.width)).toBeLessThanOrEqual(2)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test('generation tree keeps roots expanded and subdirectories collapsed', async ({ page }) => {
  await page.setContent(fixture())
  await expect(page.locator('.dsh-lb-generate-tree-root')).toHaveCount(2)
  await expect(page.locator('.dsh-lb-generate-tree-root .dsh-lb-generate-tree-root-head').first()).toBeVisible()
  await expect(page.locator('.dsh-lb-generate-tree-root .dsh-lb-generate-tree-file').first()).toBeVisible()
  const details = page.locator('.dsh-lb-generate-tree-node')
  await expect(details).toHaveCount(3)
  expect(await details.evaluateAll((nodes) => nodes.map((node) => node.open))).toEqual([false, false, false])
  const treeStyle = await page.locator('.dsh-lb-generate-tree').evaluate((element) => ({
    maxHeight: getComputedStyle(element).maxHeight,
    overflowY: getComputedStyle(element).overflowY,
  }))
  expect(treeStyle).toEqual({ maxHeight: '260px', overflowY: 'auto' })
  const width = await page.locator('.dsh-lb-generate').evaluate((element) => element.getBoundingClientRect().width)
  expect(width).toBeLessThanOrEqual(720)
})

function visualFixture() {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const match = /const STYLES = \[([\s\S]*?)\]\.join\(''\)/.exec(source)
  if (match === null) throw new Error('STYLES not found')
  const styles = eval('[' + match[1] + ']').join('')
  const svg = '<svg viewBox="0 0 760 400" role="img" aria-label="两级页表">'
    + '<rect x="40" y="120" width="200" height="120" rx="6" fill="#ffffff" stroke="#cbd5e1"/>'
    + '<text x="60" y="150" font-size="14" font-family="sans-serif" fill="#1f2937">页目录表</text>'
    + '</svg>'
  const doc = '<!doctype html><html><head><meta charset="utf-8"><style>'
    + ':root{--fg:#1f2937;--muted:#6b7280;--line:#cbd5e1;--surface:#fff;--accent:#2563eb}'
    + 'html,body{margin:0;padding:0;background:transparent}'
    + 'svg{max-width:100%;height:auto;display:block}'
    + '</style></head><body>' + svg + '</body></html>'
  const attr = doc.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
:root{--dsw-alias-bg-layer-1:#1b1c20;--dsw-alias-bg-layer-2:#22242a;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#999;--dsw-alias-label-tertiary:#777;--dsw-alias-border-l1:#333;--dsw-alias-border-l2:#444;--dsw-alias-brand-primary:#7aa2ff;}
body{margin:0;background:#0d0e11;color:#eee;font-family:system-ui,sans-serif;padding:20px;}
${styles}
</style></head><body>
<div style="width:760px;max-width:100%;">
  <figure class="dsh-cr-visual">
    <iframe class="dsh-cr-visual-frame" title="结构示意图" sandbox="allow-scripts" style="height:360px" srcdoc="${attr}"></iframe>
    <div class="dsh-cr-visual-bar"><span class="dsh-cr-visual-chip">结构示意图</span><button type="button" class="dsh-cr-visual-open">新窗口打开</button></div>
  </figure>
</div>
</body></html>`
}

test('visual frame is a sandboxed, height-controlled card inside the reading column', async ({ page }) => {
  // A real http origin: a sandboxed srcdoc iframe inside a setContent page
  // (about:blank + document.write) kills this Chrome renderer, while the same
  // frame on a served page renders normally.
  await page.route('http://visual.test/**', (route) => route.fulfill({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    body: visualFixture(),
  }))
  await page.goto('http://visual.test/fixture')
  const card = page.locator('.dsh-cr-visual')
  const box = await card.boundingBox()
  expect(box.width).toBeLessThanOrEqual(760)
  const frameElement = page.locator('iframe.dsh-cr-visual-frame')
  await expect(frameElement).toHaveAttribute('sandbox', 'allow-scripts')
  const frameBox = await frameElement.boundingBox()
  expect(Math.round(frameBox.height)).toBe(360)
  const frame = page.frameLocator('iframe.dsh-cr-visual-frame')
  await expect(frame.locator('svg')).toBeVisible()
  const svgBox = await frame.locator('svg').boundingBox()
  expect(svgBox.width).toBeLessThanOrEqual(frameBox.width + 1)
  await expect(page.locator('.dsh-cr-visual-chip')).toHaveText('结构示意图')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
