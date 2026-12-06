// 生成 app/public/icons.css：只打包用到的 Tabler 线性图标（MIT），SVG 内联成 CSS mask，颜色跟着文字走。
// 不走 CDN —— jsdelivr 在国内时好时坏，评审打开公网链接时图标不能挂。
// 用法：node build-icons.mjs   （图标源：本机已装的 @tabler/icons，找不到就用 TABLER_DIR 指定）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.TABLER_DIR || path.join(os.homedir(), '.hermes/hermes-agent/node_modules/@tabler/icons/icons/outline');

// 页面里用到的图标。新页面要加图标就往这里加名字再跑一次
export const ICONS = `
world world-search radar-2 arrows-diff package lock-square photo-star clipboard-list brush rocket chart-line
target-arrow search satellite headset sparkles settings message-2 bolt pin link compass speakerphone
alert-triangle plant-2 chart-bar home coin hourglass star camera scissors pencil circle-check plus file-text
clock calendar medal user eye chart-pie chart-donut ruler-measure flag puzzle truck hand-finger-right
arrow-down-right arrows-exchange brand-zhihu bulb checklist chevron-down chevron-right clock-hour-9 confetti
file-description home-signal message-chatbot message-circle-question message-report photo point quote
shield-lock snowflake tool wand users moon sun lock bell download external-link refresh arrow-left
credit-card map-pin lock-open key battery-2 trash arrow-up arrow-down
check door building-skyscraper route send language square-check square info-circle arrow-right x list-search git-compare file-certificate
`.trim().split(/\s+/);

const enc = (svg) => svg
  .replace(/<!--.*?-->/gs, '').replace(/\s*class="[^"]*"/, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim()
  .replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E');

let css = `/* 线性图标（Tabler Icons, MIT），由 build-icons.mjs 生成，别手改。用法：<i class="lic lic-world"></i> */
.lic{display:inline-block;width:1em;height:1em;flex:none;vertical-align:-.14em;background-color:currentColor;
  -webkit-mask:var(--ti) center/contain no-repeat;mask:var(--ti) center/contain no-repeat;font-style:normal}
`;
const miss = [];
for (const n of ICONS) {
  const f = path.join(SRC, n + '.svg');
  if (!fs.existsSync(f)) { miss.push(n); continue; }
  css += `.lic-${n}{--ti:url("data:image/svg+xml,${enc(fs.readFileSync(f, 'utf8'))}")}\n`;
}
fs.writeFileSync(path.join(DIR, 'app/public/icons.css'), css);
console.log(`icons.css  ${ICONS.length - miss.length} 个图标  ${(css.length / 1024).toFixed(1)} KB` + (miss.length ? `  缺：${miss.join(' ')}` : ''));
if (miss.length) process.exitCode = 1;
