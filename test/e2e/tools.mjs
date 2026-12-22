// 工具类功能的端到端验收：截图（整页 / 选区 / 可见区域）、二维码（识别、生成）、存为 Markdown、视频倍速、悬停翻译段落
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-generator';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = join(root, 'dist');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `  (${detail})` : ''}`);
}

// 长页面：每 500px 一种颜色，顶上一条固定的红色顶栏
const COLORS = ['#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#00acc1', '#f4511e', '#6d4c41', '#3949ab'];
const LONG = `<!doctype html><html><head><meta charset="utf-8"><title>长页面</title><style>
*{margin:0}body{width:100%}.b{height:500px}#top{position:fixed;top:0;left:0;right:0;height:40px;background:#ff0000}</style></head><body>
<div id="top"></div><script>addEventListener('scroll', () => { if (document.getElementById('back')) return; const b = document.createElement('div'); b.id = 'back'; b.style.cssText = 'position:fixed;left:0;top:300px;width:60px;height:60px;background:#ffffff'; document.body.append(b); });</script>${COLORS.map((c) => `<div class="b" style="background:${c}"></div>`).join('')}</body></html>`;

const QR_TEXT = 'https://example.com/扫码测试?id=42';
const qr = qrcode(0, 'M');
qr.addData(String.fromCharCode(...new TextEncoder().encode(QR_TEXT)), 'Byte');
qr.make();
const QR_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>二维码</title></head><body style="margin:40px">
<p>扫码看看</p><img id="qr" src="${qr.createDataURL(6, 4)}"></body></html>`;

const ARTICLE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Saving pages as Markdown</title></head><body>
<nav><a href="/">Home</a></nav>
<article><h1>Saving pages as Markdown</h1>
${Array.from({ length: 6 }, (_, i) => `<p>Paragraph ${i + 1} explains why plain text notes outlive every app. ${'Markdown keeps structure without locking you in. '.repeat(3)}</p>`).join('')}
<h2>Steps</h2><ol><li>Open the page</li><li>Click <strong>Save</strong> and <em>edit</em></li></ol>
<ul><li>Fast</li><li>Portable</li></ul>
<pre><code class="language-js">const a = 1;\nconsole.log(a);</code></pre>
<blockquote><p>Plain text is forever.</p></blockquote>
<table><thead><tr><th>Name</th><th>Size</th></tr></thead><tbody><tr><td>notes.md</td><td>2 KB</td></tr></tbody></table>
<p id="cjk"><strong>重点：</strong>写成 a &lt;b&gt; c，见<a href="/wiki/A_(b)">括号链接</a></p>
<p>See <a href="/docs/guide">the guide</a> and <code>inline</code> code.</p>
<img src="/pic.png" alt="diagram">
</article></body></html>`;

const VIDEO = `<!doctype html><html><head><meta charset="utf-8"><title>video</title></head><body style="margin:40px">
<video id="v" src="/media/sample.webm" muted loop width="640" height="360"></video></body></html>`;

const HOVER = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>hover</title></head><body style="margin:40px;font:18px/1.6 Arial">
<p id="h1">The first paragraph talks about calm reading.</p>
<p id="h2">The second paragraph is about steady line length.</p>
<div id="h3"><span>A div that holds text directly.</span></div></body></html>`;

function startServer() {
  return new Promise((done) => {
    const server = createServer((req, res) => {
      if (req.url === '/v1/chat/completions') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          const items = JSON.parse(JSON.parse(body).messages[1].content);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(items.map((t) => `【译:${t}】`)) } }] }));
        });
        return;
      }
      if (req.url.startsWith('/media/sample.webm')) {
        res.writeHead(200, { 'content-type': 'video/webm' });
        return res.end(readFileSync(join(root, 'test/fixtures/media/sample.webm')));
      }
      if (req.url === '/favicon.ico' || req.url === '/pic.png') {
        res.writeHead(404);
        return res.end();
      }
      const pages = { '/long': LONG, '/qr': QR_PAGE, '/article': ARTICLE, '/video': VIDEO, '/hover': HOVER };
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(pages[req.url] ?? '<!doctype html><title>x</title>');
    });
    server.listen(0, '127.0.0.1', () => done({ server, port: server.address().port }));
  });
}

async function main() {
  const { server, port } = await startServer();
  const userData = mkdtempSync(join(tmpdir(), 'drak-tools-'));
  const ctx = await chromium.launchPersistentContext(userData, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1000, height: 700 },
    env: { ...process.env, LANGUAGE: 'zh_CN', LC_ALL: 'C.UTF-8' },
    args: [`--lang=zh-CN`, `--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  try {
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    const base = `http://127.0.0.1:${port}`;
    await sw.evaluate(async (b) => {
      const tr = (await chrome.storage.local.get('translate')).translate || {};
      const st = (await chrome.storage.local.get('settings')).settings || {};
      await chrome.storage.local.set({
        translate: { ...tr, engine: 'llm', target: 'zh-CN', fallback: false, fab: { enabled: false, side: 'right', y: 0.6, hiddenSites: [] }, llm: { baseUrl: `${b}/v1`, apiKey: 'test', model: 'fake' } },
        // 暗色关掉，截图颜色才好比对
        settings: { ...st, enabled: false },
      });
    }, base);
    const tabIdOf = (url) => sw.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0]?.id, url);
    // 后台自己发给自己的消息收不到：从扩展页面发
    const ui = await ctx.newPage();
    await ui.goto(`chrome-extension://${new URL(sw.url()).host}/options.html`);
    const ask = (msg) => ui.evaluate((m) => chrome.runtime.sendMessage(m), msg);

    // ---- 截图 ----
    const page = await ctx.newPage();
    await page.goto(`${base}/long`);
    await page.bringToFront();
    let tabId = await tabIdOf(`${base}/long`);
    const nextTab = () => ctx.waitForEvent('page', { predicate: (p) => p.url().includes('shot.html'), timeout: 60000 });
    const pixels = (p, ys) =>
      p.evaluate(async (list) => {
        const img = document.getElementById('img');
        // 结果页从 IndexedDB 读出来才设 src
        for (let i = 0; i < 100 && !img.src.startsWith('blob:'); i++) await new Promise((r) => setTimeout(r, 50));
        await img.decode();
        const c = new OffscreenCanvas(img.naturalWidth, img.naturalHeight);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const px = (y) => Array.from(g.getImageData(20, y, 1, 1).data.slice(0, 3));
        return { w: img.naturalWidth, h: img.naturalHeight, px: list.map(px) };
      }, ys);
    const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
    const near = (a, b) => {
      const x = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
      return a.every((v, i) => Math.abs(v - x[i]) < 12);
    };

    let opened = nextTab();
    const fullRes = await ask({ type: 'shot:take', tabId, mode: 'full' });
    let shot = await opened;
    await shot.waitForLoadState();
    const ys = [10, ...COLORS.map((_, i) => i * 500 + 250), 520];
    const full = await pixels(shot, ys);
    check('整页截图：拼出整页高度', fullRes?.ok && full.h === 4000 && full.w >= 980, `${full.w}×${full.h} ${JSON.stringify(fullRes)}`);
    check('整页截图：每一屏接得上（各色块颜色对）', COLORS.every((c, i) => near(full.px[i + 1], c)), full.px.map(hex).join(' '));
    check('整页截图：固定顶栏只在第一屏出现', near(full.px[0], '#ff0000') && near(full.px[ys.length - 1], COLORS[1]), `${hex(full.px[0])} ${hex(full.px[ys.length - 1])}`);
    // 左边 300px 处的白块是滚动后才冒出来的“回到顶部”，每一屏都不该有
    const later = await pixels(shot, [700 + 330, 1400 + 330, 2100 + 330, 2800 + 330, 3300 + 330]);
    check('整页截图：滚动后才出现的悬浮按钮也不会拍进去', later.px.every((c) => !near(c, '#ffffff')), later.px.map(hex).join(' '));
    check('整页截图：截完页面滚回原处、顶栏恢复', await page.evaluate(() => scrollY === 0 && getComputedStyle(document.getElementById('top')).visibility === 'visible'));
    check('截图结果页：有复制和下载按钮', (await shot.locator('#copy').isVisible()) && (await shot.locator('#save').isVisible()));
    await shot.close();

    await page.bringToFront();
    await page.evaluate(() => scrollTo(0, 1000));
    opened = nextTab();
    const vis = await ask({ type: 'shot:take', tabId, mode: 'visible' });
    shot = await opened;
    const v = await pixels(shot, [100]);
    check('可见区域截图：大小等于窗口、截的是当前位置', vis?.ok && v.w === 1000 && v.h === 700 && near(v.px[0], COLORS[2]), `${v.w}×${v.h} ${hex(v.px[0])}`);
    await shot.close();

    await page.bringToFront();
    opened = nextTab();
    const regionDone = ask({ type: 'shot:take', tabId, mode: 'region' });
    await page.waitForFunction(() => !!document.querySelector('drak-shot-region'));
    await page.mouse.move(100, 100);
    await page.mouse.down();
    await page.mouse.move(200, 160, { steps: 4 });
    await page.mouse.move(300, 250, { steps: 4 });
    await page.mouse.up();
    shot = await opened;
    await regionDone;
    const r = await pixels(shot, [10]);
    check('选区截图：截出拖选的大小，选框没被截进去', r.w === 200 && r.h === 150 && near(r.px[0], COLORS[2]), `${r.w}×${r.h} ${hex(r.px[0])}`);
    await shot.close();

    await page.bringToFront();
    const esc = ask({ type: 'shot:take', tabId, mode: 'region' });
    await page.waitForFunction(() => !!document.querySelector('drak-shot-region'));
    await page.keyboard.press('Escape');
    await esc;
    check('选区截图：Esc 取消', !(await page.evaluate(() => !!document.querySelector('drak-shot-region'))) && ctx.pages().every((p) => !p.url().includes('shot.html')));

    // ---- 二维码 ----
    await page.goto(`${base}/qr`);
    tabId = await tabIdOf(`${base}/qr`);
    const src = await page.evaluate(() => document.getElementById('qr').src);
    const scan = await ask({ type: 'qr:scan', tabId, src });
    check('识别二维码：认出中文网址', scan?.text === QR_TEXT, scan?.text);
    const panel = () => page.evaluate(() => document.querySelector('drak-qr-panel')?.shadowRoot?.querySelector('.card')?.innerText ?? '');
    const pt = await panel();
    check('识别二维码：页面上显示内容和“打开链接”', pt.includes(QR_TEXT) && pt.includes('打开链接'), pt.replace(/\n/g, ' '));
    await page.keyboard.press('Escape');
    check('识别二维码：Esc 关闭面板', !(await page.evaluate(() => !!document.querySelector('drak-qr-panel'))));
    // 图片地址取不到（blob:）时截屏再认
    const blobSrc = await page.evaluate(async () => {
      const img = document.getElementById('qr');
      const b = await (await fetch(img.src)).blob();
      img.src = URL.createObjectURL(b);
      await img.decode();
      return img.src;
    });
    const scan2 = await ask({ type: 'qr:scan', tabId, src: blobSrc });
    check('识别二维码：blob 图片改为截屏识别', scan2?.text === QR_TEXT, scan2?.text);
    await page.keyboard.press('Escape');
    await ask({ type: 'qr:make', tabId, text: QR_TEXT });
    const made = await page.evaluate(() => {
      const c = document.querySelector('drak-qr-panel')?.shadowRoot?.querySelector('canvas');
      return c ? c.toDataURL('image/png') : '';
    });
    check('生成二维码：页面上画出二维码', made.startsWith('data:image/png'));
    const back = await ask({ type: 'qr:scan', tabId, src: made });
    check('生成二维码：生成的码能认回原文', back?.text === QR_TEXT, back?.text);
    await page.keyboard.press('Escape');

    // ---- 存为 Markdown ----
    await page.goto(`${base}/article`);
    tabId = await tabIdOf(`${base}/article`);
    const mdNext = () => ctx.waitForEvent('page', { predicate: (p) => p.url().includes('md-page.html'), timeout: 20000 });
    // 页面上已有的悬停译文不该进 Markdown
    await page.evaluate(() => document.querySelector('article p').insertAdjacentHTML('beforeend', '<drak-hover-tr>悬停译文</drak-hover-tr>'));
    let mdOpened = mdNext();
    await ask({ type: 'md:save-page', tabId });
    let md = await mdOpened;
    await md.waitForSelector('.md-body h1', { timeout: 15000 });
    const mdInfo = await md.evaluate(() => ({
      name: document.querySelector('.md-file b')?.textContent,
      h1: document.querySelector('.md-body h1')?.textContent,
      h2: document.querySelector('.md-body h2')?.textContent,
      ol: document.querySelectorAll('.md-body ol li').length,
      ul: document.querySelectorAll('.md-body ul li').length,
      strong: document.querySelector('.md-body ol strong')?.textContent,
      pre: document.querySelector('.md-body pre')?.textContent ?? '',
      quote: Array.from(document.querySelectorAll('.md-body blockquote')).at(-1)?.textContent?.trim(),
      table: Array.from(document.querySelectorAll('.md-body table td, .md-body table th'), (c) => c.textContent?.trim()),
      link: document.querySelector('.md-body a[href$="/docs/guide"]')?.getAttribute('href'),
      img: document.querySelector('.md-body img')?.getAttribute('src'),
    }));
    check('存为 Markdown：在编辑器里打开，文件名是网页标题', mdInfo.name === 'Saving pages as Markdown.md', mdInfo.name);
    check('存为 Markdown：标题、小标题', mdInfo.h1 === 'Saving pages as Markdown' && mdInfo.h2 === 'Steps', `${mdInfo.h1} / ${mdInfo.h2}`);
    check('存为 Markdown：有序、无序列表和粗体', mdInfo.ol === 2 && mdInfo.ul >= 2 && mdInfo.strong === 'Save', JSON.stringify([mdInfo.ol, mdInfo.ul, mdInfo.strong]));
    check('存为 Markdown：代码块、引用、表格', mdInfo.pre.includes('console.log(a);') && mdInfo.quote === 'Plain text is forever.' && mdInfo.table.join(',') === 'Name,Size,notes.md,2 KB', JSON.stringify(mdInfo.table));
    check('存为 Markdown：链接和图片换成绝对地址', mdInfo.link === `${base}/docs/guide` && mdInfo.img === `${base}/pic.png`, `${mdInfo.link} ${mdInfo.img}`);
    await md.click('button[data-act="edit"]');
    await md.waitForSelector('.cm-content');
    // 编辑器只渲染看得见的行：源码从存储里取
    const src0 = await md.evaluate(async () => Object.values(await chrome.storage.session.get(null)).at(-1)?.markdown ?? '');
    if (process.env.DEBUG_MD) console.log(src0, JSON.stringify(mdInfo));
    const cjk = await md.evaluate(() => {
      const p = Array.from(document.querySelectorAll('.md-body p')).find((x) => x.textContent?.includes('重点'));
      return { text: p?.textContent, strong: p?.querySelector('strong')?.textContent, href: p?.querySelector('a')?.getAttribute('href') };
    });
    check('存为 Markdown：中文加粗、尖括号文字、带括号的链接都渲染得回来', cjk.text === '重点：写成 a <b> c，见括号链接' && cjk.strong === '重点' && cjk.href === `${base}/wiki/A_%28b%29`, JSON.stringify(cjk));
    check('存为 Markdown：不带页面上的译文', !src0.includes('悬停译文'));
    check('存为 Markdown：可以编辑源码', (await md.locator('.cm-content').isVisible()) && src0.includes('```js') && src0.includes(`<${base}/article>`), src0.slice(0, 80));
    await md.close();

    // 阅读模式里的“存为 Markdown”
    await page.bringToFront();
    await ask({ type: 'enh:run', tool: 'reader', tabId });
    await page.waitForFunction(() => !!document.querySelector('[data-drak-reader]')?.shadowRoot?.querySelector('button[data-act="markdown"]'));
    mdOpened = mdNext();
    await page.evaluate(() => document.querySelector('[data-drak-reader]').shadowRoot.querySelector('button[data-act="markdown"]').click());
    md = await mdOpened;
    await md.waitForSelector('.md-body h1', { timeout: 15000 });
    check('阅读模式：工具条“存为 Markdown”', (await md.textContent('.md-body h1')) === 'Saving pages as Markdown');
    await md.close();

    // ---- 视频倍速 ----
    await page.bringToFront();
    await page.goto(`${base}/video`);
    await page.waitForFunction(() => document.getElementById('v').readyState >= 1);
    const vb = await page.locator('#v').boundingBox();
    await page.mouse.move(vb.x + 300, vb.y + 200);
    await page.mouse.move(vb.x + 320, vb.y + 210);
    await page.waitForTimeout(250);
    check('视频：鼠标停在视频上出现按钮', await page.evaluate(() => !!document.querySelector('drak-video-tools')));
    await page.keyboard.press('Alt+Period');
    await page.keyboard.press('Alt+Period');
    check('视频：Alt+. 加速', (await page.evaluate(() => document.getElementById('v').playbackRate)) === 1.5);
    await page.keyboard.press('Alt+Comma');
    check('视频：Alt+, 减速', (await page.evaluate(() => document.getElementById('v').playbackRate)) === 1.25);
    // 点左上角的倍速按钮，选 2×
    await page.mouse.click(vb.x + 8 + 3 + 12, vb.y + 8 + 3 + 12);
    await page.waitForTimeout(100);
    await page.mouse.click(vb.x + 8 + 3 + 20, vb.y + 8 + 30 + 4 + 6 * 24 + 12);
    check('视频：点按钮选 2 倍速，视频没有被暂停或播放', (await page.evaluate(() => [document.getElementById('v').playbackRate, document.getElementById('v').paused].join())) === '2,true');
    await page.evaluate(() => {
      const v = document.getElementById('v');
      v.src = '/media/sample.webm?next';
    });
    await page.waitForFunction(() => document.getElementById('v').readyState >= 1);
    await page.waitForTimeout(100);
    check('视频：换下一个视频沿用倍速', (await page.evaluate(() => document.getElementById('v').playbackRate)) === 2);
    await page.keyboard.press('Alt+Digit0');
    check('视频：Alt+0 恢复 1 倍', (await page.evaluate(() => document.getElementById('v').playbackRate)) === 1);

    // ---- 悬停翻译段落 ----
    await page.goto(`${base}/hover`);
    const tr = (id) => page.evaluate((i) => document.querySelector(`#${i} drak-hover-tr`)?.textContent ?? null, id);
    const h1 = await page.locator('#h1').boundingBox();
    await page.mouse.move(h1.x + 20, h1.y + h1.height / 2);
    await page.keyboard.press('Control');
    await page.waitForFunction(() => /【译/.test(document.querySelector('#h1 drak-hover-tr')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
    check('悬停翻译：按一下 Ctrl 翻译鼠标下这段', (await tr('h1')) === '【译:The first paragraph talks about calm reading.】', await tr('h1'));
    await page.keyboard.press('Control');
    check('悬停翻译：再按一次收起', (await tr('h1')) === null);
    const h2 = await page.locator('#h2').boundingBox();
    await page.mouse.move(h2.x + 20, h2.y + h2.height / 2);
    await page.keyboard.press('Control+KeyC');
    await page.waitForTimeout(400);
    check('悬停翻译：Ctrl+C 不触发', (await tr('h2')) === null);
    // 按住不放，从第二段移到第三段
    await page.keyboard.down('Control');
    await page.waitForTimeout(400);
    const h3 = await page.locator('#h3').boundingBox();
    await page.mouse.move(h3.x + 20, h3.y + h3.height / 2, { steps: 3 });
    await page.keyboard.up('Control');
    await page.waitForFunction(() => /【译/.test(document.querySelector('#h3 drak-hover-tr')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
    check('悬停翻译：按住移到别的段落接着翻', /【译/.test((await tr('h2')) ?? '') && /【译/.test((await tr('h3')) ?? ''), `${await tr('h2')} | ${await tr('h3')}`);
    await sw.evaluate(async () => {
      const t = (await chrome.storage.local.get('translate')).translate;
      await chrome.storage.local.set({ translate: { ...t, hover: { enabled: true, key: 'Alt' } } });
    });
    await page.reload();
    const h1b = await page.locator('#h1').boundingBox();
    await page.mouse.move(h1b.x + 20, h1b.y + h1b.height / 2);
    await page.keyboard.press('Control');
    await page.waitForTimeout(300);
    const noCtrl = (await tr('h1')) === null;
    await page.keyboard.press('Alt');
    await page.waitForFunction(() => /【译/.test(document.querySelector('#h1 drak-hover-tr')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
    check('悬停翻译：修饰键改成 Alt 后按 Alt 才翻', noCtrl && /【译/.test((await tr('h1')) ?? ''));
  } finally {
    await ctx.close();
    server.close();
    rmSync(userData, { recursive: true, force: true });
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n工具验收：${passed} / ${results.length} 通过`);
  if (passed !== results.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
