// 反哺 c：本人在知乎发出去以后，把链接填进 giveback.json 的 published，再跑这个脚本，用「单篇创作数据」接口取阅读 / 赞同 / 收藏
// 结果存 cache/published-stats.json，页面显示「数据取于 …」。公网包里不带密钥，所以是本机取好再打包，不是实时
// 用法：node insight/stats.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { creatorContentStats } from './zhihu.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const gb = JSON.parse(fs.readFileSync(path.join(DIR, 'giveback.json'), 'utf8'));
const out = path.join(DIR, 'cache', 'published-stats.json');
const all = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
let n = 0;
for (const [id, g] of Object.entries(gb)) {
  if (id.startsWith('_')) continue;
  for (const p of g.published || []) {
    try {
      const items = await creatorContentStats(p.url);
      const m = (items[0] && items[0].Metrics) || {};
      all[p.url] = { at: new Date().toISOString(), views: m.ViewCount, upvotes: m.UpvoteCount, comments: m.CommentCount, collects: m.CollectCount, title: items[0] && items[0].Title };
      console.log(`✓ ${id} ${p.url}  阅读 ${m.ViewCount ?? '—'} · 赞同 ${m.UpvoteCount ?? '—'} · 收藏 ${m.CollectCount ?? '—'}`); n++;
    } catch (e) { console.log(`✗ ${id} ${p.url}  ${e.message}`); }
  }
}
fs.writeFileSync(out, JSON.stringify(all, null, 1));
console.log(n ? `取了 ${n} 篇` : 'giveback.json 里还没有已发布的链接');
