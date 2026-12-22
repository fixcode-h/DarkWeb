// 构建扩展到 dist/；--zip 时再打包到 release/drak-<manifest 版本号>.zip
// 设置 BUILD_NUMBER 时，manifest 版本号写成 <version>.<BUILD_NUMBER>：Chrome 应用商店要求每次上传的版本号都更大
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const zip = process.argv.includes('--zip');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'icons'), { recursive: true });

const common = {
  bundle: true,
  target: 'chrome120',
  legalComments: 'none',
  minify: zip,
  sourcemap: zip ? false : 'inline',
  logLevel: 'warning',
  // Markdown 页面的 Mermaid 样式表按文本打包进 markdown.js
  loader: { '.css': 'text' },
  // 出包渠道（src/update/background.ts）：普通包 false；商店包在下面 buildStoreDir 里用 true 重新构建后台
  define: { __DRAK_STORE__: 'false' },
};

// KaTeX 字体按 base64 打进 markdown-katex.js（src/markdown/katex/entry.ts 用 FontFace 从内存加载）
const katexFonts = {
  name: 'katex-fonts',
  setup(b) {
    b.onResolve({ filter: /^katex-fonts$/ }, () => ({ path: 'katex-fonts', namespace: 'katex-fonts' }));
    b.onLoad({ filter: /.*/, namespace: 'katex-fonts' }, () => {
      const dir = join(root, 'node_modules/katex/dist/fonts');
      const map = {};
      for (const f of readdirSync(dir)) if (f.endsWith('.woff2')) map[f.slice(0, -6)] = readFileSync(join(dir, f)).toString('base64');
      return { contents: `export default ${JSON.stringify(map)}`, loader: 'js' };
    });
  },
};

await Promise.all([
  build({ ...common, entryPoints: [join(root, 'src/background/sw.ts')], outfile: join(dist, 'sw.js'), format: 'esm' }),
  build({ ...common, entryPoints: [join(root, 'src/content/index.ts')], outfile: join(dist, 'content.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/content/probe.ts')], outfile: join(dist, 'probe.js'), format: 'iife', sourcemap: false }),
  build({ ...common, entryPoints: [join(root, 'src/popup/popup.ts')], outfile: join(dist, 'popup.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/options/options.ts')], outfile: join(dist, 'options.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/translate/content.ts')], outfile: join(dist, 'translate.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/translate/fab.ts')], outfile: join(dist, 'translate-fab.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/translate/popup.ts')], outfile: join(dist, 'translate-popup.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/translate/options.ts')], outfile: join(dist, 'translate-options.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/page.ts')], outfile: join(dist, 'enhance-page.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/selection.ts')], outfile: join(dist, 'enhance-selection.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/options.ts')], outfile: join(dist, 'enhance-options.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/input.ts')], outfile: join(dist, 'enhance-input.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/subtitles.ts')], outfile: join(dist, 'enhance-subtitles.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/reader.ts')], outfile: join(dist, 'enhance-reader.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/picker.ts')], outfile: join(dist, 'enhance-picker.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/popup.ts')], outfile: join(dist, 'enhance-popup.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/direct-link.ts')], outfile: join(dist, 'direct-link.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/video.ts')], outfile: join(dist, 'enhance-video.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/enhance/md-extract.ts')], outfile: join(dist, 'md-extract.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/translate/hover.ts')], outfile: join(dist, 'translate-hover.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/qr/panel.ts')], outfile: join(dist, 'qr-panel.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/shot/page.ts')], outfile: join(dist, 'shot-page.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/shot/view.ts')], outfile: join(dist, 'shot.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/tools/popup.ts')], outfile: join(dist, 'tools-popup.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/ghaccel/content.ts')], outfile: join(dist, 'ghaccel.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/ghaccel/popup.ts')], outfile: join(dist, 'ghaccel-popup.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/ghaccel/options.ts')], outfile: join(dist, 'ghaccel-options.js'), format: 'iife' }),
  // Markdown 文件：检测脚本很小、每个页面都跑；渲染器（markdown-it、highlight.js、CodeMirror）只在 .md 页面由后台注入
  build({ ...common, entryPoints: [join(root, 'src/markdown/detect.ts')], outfile: join(dist, 'markdown-detect.js'), format: 'iife', sourcemap: false }),
  build({ ...common, entryPoints: [join(root, 'src/markdown/inject.ts')], outfile: join(dist, 'markdown.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/markdown/page.ts')], outfile: join(dist, 'md-page.js'), format: 'iife' }),
  // Mermaid 画图库（约 5MB）：只在文件里真有 mermaid 代码块时才由后台注入；体积大，始终压缩、不带 sourcemap
  build({ ...common, minify: true, sourcemap: false, entryPoints: [join(root, 'src/markdown/mermaid/entry.ts')], outfile: join(dist, 'markdown-mermaid.js'), format: 'iife' }),
  // KaTeX 数学公式（含字体约 600KB）：文件里有公式时才由后台注入
  build({ ...common, minify: true, sourcemap: false, plugins: [katexFonts], entryPoints: [join(root, 'src/markdown/katex/entry.ts')], outfile: join(dist, 'markdown-katex.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/markdown/options.ts')], outfile: join(dist, 'markdown-options.js'), format: 'iife' }),
]);

// 资源嗅探（src/sniff/）
await Promise.all([
  build({ ...common, entryPoints: [join(root, 'src/sniff/popup.ts')], outfile: join(dist, 'sniff-popup.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/sniff/options.ts')], outfile: join(dist, 'sniff-options.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/sniff/offscreen.ts')], outfile: join(dist, 'sniff-offscreen.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/sniff/bili/entry.ts')], outfile: join(dist, 'sniff-bili.js'), format: 'iife' }),
  // 边播边录：只在普通包（完整版），商店版目录里删掉
  build({ ...common, entryPoints: [join(root, 'src/sniff/record/hook.ts')], outfile: join(dist, 'sniff-record-hook.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/sniff/record/recorder.ts')], outfile: join(dist, 'sniff-record.js'), format: 'iife' }),
]);
copyFileSync(join(root, 'src/sniff/sniff.css'), join(dist, 'sniff.css'));
copyFileSync(join(root, 'src/shot/shot.html'), join(dist, 'shot.html'));
copyFileSync(join(root, 'src/shot/shot.css'), join(dist, 'shot.css'));
copyFileSync(join(root, 'src/markdown/md-page.html'), join(dist, 'md-page.html'));
copyFileSync(join(root, 'src/sniff/offscreen.html'), join(dist, 'sniff-offscreen.html'));

// 检查更新（src/update/）：弹窗入口和设置页卡片
await Promise.all([
  build({ ...common, entryPoints: [join(root, 'src/update/popup.ts')], outfile: join(dist, 'update-popup.js'), format: 'iife' }),
  build({ ...common, entryPoints: [join(root, 'src/update/options.ts')], outfile: join(dist, 'update-options.js'), format: 'iife' }),
]);
copyFileSync(join(root, 'src/update/update.css'), join(dist, 'update.css'));
// 扩展名称、简介、快捷键说明的中英文（manifest 里的 __MSG_*__）
cpSync(join(root, 'src/_locales'), join(dist, '_locales'), { recursive: true });

// 静态文件
for (const f of ['popup/popup.html', 'popup/ui.css', 'options/options.html', 'translate/translate.html', 'enhance/enhance.html']) {
  copyFileSync(join(root, 'src', f), join(dist, f.split('/').pop()));
}
const base = readFileSync(join(root, 'src/content/base.css'), 'utf8');
writeFileSync(join(dist, 'base.css'), base);
writeFileSync(join(dist, 'base-system.css'), base.replace('@media screen {', '@media screen and (prefers-color-scheme: dark) {'));

const manifest = JSON.parse(readFileSync(join(root, 'src/manifest.json'), 'utf8'));
manifest.version = pkg.version;
const buildNumber = process.env.BUILD_NUMBER;
if (buildNumber) {
  if (!/^\d+$/.test(buildNumber) || Number(buildNumber) > 65535) throw new Error(`BUILD_NUMBER 必须是 0-65535 的整数：${buildNumber}`);
  if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) throw new Error(`package.json 的 version 必须是 x.y.z：${pkg.version}`);
  manifest.version = `${pkg.version}.${Number(buildNumber)}`;
  manifest.version_name = `${pkg.version} (build ${Number(buildNumber)})`;
}
writeFileSync(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2));

// ---- 图标：月牙，纯代码生成 PNG ----
function crc32(buf) {
  let c;
  const table = crc32.t || (crc32.t = Array.from({ length: 256 }, (_, n) => {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function icon(size) {
  const ss = 4; // 超采样抗锯齿
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const r = size * 0.46;
  const c = size / 2;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let bgCov = 0;
      let moonCov = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss;
          const py = y + (sy + 0.5) / ss;
          const inBg = (px - c) ** 2 + (py - c) ** 2 <= r * r;
          if (!inBg) continue;
          bgCov++;
          const inMoon = (px - c) ** 2 + (py - c) ** 2 <= (r * 0.62) ** 2;
          const inBite = (px - (c + r * 0.32)) ** 2 + (py - (c - r * 0.28)) ** 2 <= (r * 0.52) ** 2;
          if (inMoon && !inBite) moonCov++;
        }
      const a = bgCov / (ss * ss);
      const m = bgCov ? moonCov / bgCov : 0;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      // 背景 #1d2330，月牙 #f2c94c
      raw[o] = Math.round(0x1d + (0xf2 - 0x1d) * m);
      raw[o + 1] = Math.round(0x23 + (0xc9 - 0x23) * m);
      raw[o + 2] = Math.round(0x30 + (0x4c - 0x30) * m);
      raw[o + 3] = Math.round(a * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
for (const s of [16, 32, 48, 128]) writeFileSync(join(dist, 'icons', `icon-${s}.png`), icon(s));

/**
 * 商店版目录：在 dist 的基础上
 * - 去掉 manifest 里的 key。商店用自己的密钥给扩展签名，ID 由商店决定；
 *   key 只用于让本地安装的包保持固定 ID，新包覆盖旧包而不是装成另一个扩展
 * - 去掉检查更新：商店版由浏览器自动更新，不显示更新按钮、不访问 GitHub。
 *   页面里的入口和脚本删掉，后台用 __DRAK_STORE__ = true 重新构建，定时检查被整段剔除
 */
async function buildStoreDir(target) {
  rmSync(target, { recursive: true, force: true });
  cpSync(dist, target, { recursive: true });
  // minifySyntax：把 __DRAK_STORE__ 为 true 时走不到的分支（检查更新、边播边录）连同它们引用的模块一起剔除
  await build({ ...common, minifySyntax: true, define: { __DRAK_STORE__: 'true' }, entryPoints: [join(root, 'src/background/sw.ts')], outfile: join(target, 'sw.js'), format: 'esm' });
  for (const f of ['update-popup.js', 'update-options.js', 'update.css', ...FULL_ONLY]) rmSync(join(target, f));
  // 每个页面要删掉的行数：样式表、挂载点、脚本各一行，对不上说明 HTML 改过，宁可出包失败也不漏删
  const hooks = { 'popup.html': 4, 'options.html': 3 };
  const pattern = /update\.css|id="updateSlot"|id="updateRow"|id="update"|update-(popup|options)\.js/;
  for (const [f, n] of Object.entries(hooks)) {
    const lines = readFileSync(join(target, f), 'utf8').split('\n');
    const kept = lines.filter((l) => !pattern.test(l));
    if (lines.length - kept.length !== n) throw new Error(`商店版去掉 ${f} 里的检查更新入口时，删掉了 ${lines.length - kept.length} 行，应为 ${n} 行`);
    writeFileSync(join(target, f), kept.join('\n'));
  }
  const { key: _key, ...storeManifest } = manifest;
  writeFileSync(join(target, 'manifest.json'), JSON.stringify(storeManifest, null, 2));
  checkStoreDir(target);
}

/** 只在完整版里的文件：边播边录（YouTube 也靠它） */
const FULL_ONLY = ['sniff-record-hook.js', 'sniff-record.js'];

/**
 * 商店包里不能有 YouTube 下载和边播边录的代码（应用商店政策）。查到就让出包失败。
 * 后台里“屏蔽 YouTube 域名”的判断会留着（那是禁止嗅探用的），所以只查这些只有下载 / 录制才会用到的标记
 */
function checkStoreDir(target) {
  const banned = [/sniff-record/, /drak-rec/, /ytInitialPlayerResponse/, /__drakRec/, /createRecorder/];
  const scripts = readdirSync(target).filter((f) => f.endsWith('.js'));
  for (const f of FULL_ONLY) if (existsSync(join(target, f))) throw new Error(`商店包里不应有 ${f}`);
  for (const f of scripts) {
    const text = readFileSync(join(target, f), 'utf8');
    const hit = banned.find((re) => re.test(text));
    if (hit) throw new Error(`商店包的 ${f} 里有只属于完整版的代码：${hit}`);
  }
}

if (zip) {
  const out = join(root, 'release');
  mkdirSync(out, { recursive: true });
  // 把本次调整说明（scripts/release-notes.mjs 生成）放进包里
  const notes = join(out, 'notes.md');
  if (existsSync(notes)) copyFileSync(notes, join(dist, 'CHANGES.md'));
  const file = join(out, `drak-${manifest.version}.zip`);
  rmSync(file, { force: true });
  execFileSync('zip', ['-qr', file, '.'], { cwd: dist });
  console.log(`packed ${file}`);
  const storeDir = join(root, 'dist-store');
  await buildStoreDir(storeDir);
  const storeFile = join(out, `drak-${manifest.version}-store.zip`);
  rmSync(storeFile, { force: true });
  execFileSync('zip', ['-qr', storeFile, '.'], { cwd: storeDir });
  rmSync(storeDir, { recursive: true, force: true });
  console.log(`packed ${storeFile}`);
} else if (process.argv.includes('--store')) {
  // 端到端验收用：只生成商店版目录，不打包
  await buildStoreDir(join(root, 'dist-store'));
  console.log(`built ${dist} and dist-store`);
} else {
  console.log(`built ${dist}`);
}
