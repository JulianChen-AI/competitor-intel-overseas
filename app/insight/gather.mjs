// 为一组诉求去知乎 / 全网 / 直答取依据（全部走缓存，重复跑不花额度）
// 用法：node insight/gather.mjs <诉求清单.json>   清单格式：[{ id, zhihu:[检索词], global:[检索词], answersOf:[问题URL] }]
import fs from 'node:fs';
import { zhihuSearch, globalSearch, questionAnswers, zhida } from './zhihu.mjs';
import { cached } from './cache.mjs';

const plan = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out = {};
for (const it of plan.items) {
  const r = { zhihu: [], global: [], answers: [] };
  for (const q of it.zhihu || []) {
    try { const c = await cached('zhihu_search', { q, count: 10 }, () => zhihuSearch(q, { count: 10 })); r.zhihu.push({ q, fromCache: c.fromCache, items: c.data }); }
    catch (e) { r.zhihu.push({ q, error: e.message }); }
  }
  for (const q of it.global || []) {
    try { const c = await cached('global_search', { q, count: 10 }, () => globalSearch(q, { count: 10 })); r.global.push({ q, fromCache: c.fromCache, items: c.data }); }
    catch (e) { r.global.push({ q, error: e.message }); }
  }
  for (const u of it.answersOf || []) {
    try { const c = await cached('question_answers', { u, limit: 5 }, () => questionAnswers(u, { limit: 5 })); r.answers.push({ u, fromCache: c.fromCache, items: c.data }); }
    catch (e) { r.answers.push({ u, error: e.message }); }
  }
  out[it.id] = r;
}
if (plan.zhida) {
  try {
    const c = await cached('zhida', plan.zhida, () => zhida([{ role: 'user', content: plan.zhida.prompt }], { model: plan.zhida.model }));
    out._zhida = { fromCache: c.fromCache, ...c.data };
  } catch (e) { out._zhida = { error: e.message }; }
}
fs.writeFileSync(plan.out, JSON.stringify(out, null, 1));
for (const [id, r] of Object.entries(out)) {
  if (id === '_zhida') { console.log('\n■ 直答', r.error || `${(r.content || '').length} 字${r.fromCache ? '（缓存）' : ''}`); continue; }
  console.log('\n■', id);
  for (const s of r.zhihu) console.log('  知乎「' + s.q + '」', s.error || `${s.items.length} 条${s.fromCache ? '（缓存）' : ''}`);
  for (const s of r.global) console.log('  全网「' + s.q + '」', s.error || `${s.items.length} 条${s.fromCache ? '（缓存）' : ''}`);
  for (const s of r.answers) console.log('  回答摘要', s.error || `${s.items.length} 条${s.fromCache ? '（缓存）' : ''}`);
}
