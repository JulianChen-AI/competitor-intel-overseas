// 「1–5 步」过程数据：把每一步真实的中间产物整理出来，页面上点开每一步就能看到（不是装饰条）
// 输入：评论库（回放数据里的 board + reviews）、采集计划 plans/<id>.json、采集缓存 evidence-<id>.json、卡片 data/<id>.json
// 输出：data/<id>.process.json      用法：node insight/build-process.mjs [id ...]（不给就全部）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(DIR, '..', 'data');
const idx = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
const rec = (k) => idx.exact[k] && JSON.parse(fs.readFileSync(path.join(DATA, idx.exact[k].f), 'utf8'));
const board = rec('/api/competitor/board');
const byAsin = Object.fromEntries(board.asins.map((a) => [a.asin, a]));
const TYPE = { Answer: '回答', Article: '文章', Question: '问题' };

const ids = process.argv.slice(2).length ? process.argv.slice(2)
  : fs.readdirSync(path.join(DIR, 'data')).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => f.replace('.json', ''));

for (const id of ids) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, 'data', id + '.json'), 'utf8'));
  // ① 评论：取有评论的那个 ASIN（同一父体的变体共用评论）
  const asin = (d.asins || []).find((a) => rec(`/api/competitor/reviews?asin=${a}&perStar=30`));
  const rv = rec(`/api/competitor/reviews?asin=${asin}&perStar=30`);
  const stars = Object.fromEntries(rv.buckets.map((b) => [b.star, b.total]));
  const vt = ((byAsin[asin] || {}).voc_themes || {})['主题分布'] || {};
  const th = (t) => ({ base: vt[t] ? `${vt[t]['档位']} ${vt[t]['该档评论数']} 条评论 · 提及 ${vt[t]['提及合计']} 次` : '', items: ((vt[t] || {})['项'] || []).slice(0, 8).map((x) => ({ name: x['名'], n: x['条数'] })) });
  const step1 = { asin, total: rv.total, stars, negTotal: [1, 2, 3].reduce((s, k) => s + (stars[k] || 0), 0), sampled: rv.buckets.reduce((s, b) => s + b.items.length, 0), neg: th('差评'), pos: th('好评') };

  // ② 知乎 / 全网 / 直答：按采集计划列出每次检索、命中条数和前三条
  const plan = JSON.parse(fs.readFileSync(path.join(DIR, 'plans', id + '.json'), 'utf8'));
  const ev = JSON.parse(fs.readFileSync(path.join(DIR, 'cache', `evidence-${id}.json`), 'utf8'));
  const calls = [];
  for (const it of plan.items) {
    const r = ev[it.id] || {};
    for (const s of r.zhihu || []) calls.push({ via: '知乎搜索', q: s.q, error: s.error, n: (s.items || []).length, top: (s.items || []).slice(0, 3).map((x) => ({ title: x.title.replace(/ - 知乎$/, ''), type: TYPE[x.type] || x.type, author: x.author, votes: x.votes, url: x.url })) });
    for (const s of r.global || []) calls.push({ via: '全网搜索', q: s.q, error: s.error, n: (s.items || []).length, top: (s.items || []).slice(0, 3).map((x) => ({ title: x.title, url: x.url, host: (x.url.split('/')[2] || '').replace('www.', '') })) });
    for (const s of r.answers || []) calls.push({ via: '问题回答摘要', q: s.u, error: s.error, n: (s.items || []).length, top: [] });
  }
  const zd = ev._zhida || {};
  const step2 = { calls, zhida: plan.zhida ? { q: plan.zhida.prompt, model: zd.model || plan.zhida.model, chars: (zd.content || '').length, error: zd.error } : null };

  // ③ 对齐：每张卡用了哪些评论原话、哪些知乎依据
  const S = d.sources;
  const step3 = {
    by: d.generatedBy, hits: calls.reduce((s, c) => s + c.n, 0),
    cards: d.cards.map((c) => {
      const refs = [...new Set(c.why.flatMap((w) => w.refs))];
      return { tag: c.tag, title: c.title, quotes: c.quotes.length, zhihu: refs.filter((r) => S[r] && S[r].kind === '知乎').length, web: refs.filter((r) => S[r] && S[r].kind === '全网').length, zhida: refs.includes('zd'), own: c.why.filter((w) => !w.refs.length).length };
    }),
  };
  // ④ 落地：四类动作各多少条 + 产出物
  const per = {}; d.cards.forEach((c) => Object.keys(c.actions).forEach((k) => { per[k] = (per[k] || 0) + 1; }));
  const step4 = { per, listing: d.outputs.listing.length, cs: d.outputs.cs.length, image: d.outputs.imageBrief ? 1 : 0 };

  const out = { id, runAt: d.generatedAt, step1, step2, step3, step4 };
  fs.writeFileSync(path.join(DIR, 'data', id + '.process.json'), JSON.stringify(out, null, 1));
  console.log(`✓ ${id}  评论 ${step1.total}（1–3★ ${step1.negTotal}）· 检索 ${calls.length} 次 / 命中 ${step3.hits} 条 · 直答 ${step2.zhida ? step2.zhida.chars + ' 字' : '无'} · 卡片 ${d.cards.length}`);
}
