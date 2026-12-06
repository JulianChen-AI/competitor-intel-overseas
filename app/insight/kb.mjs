// 反哺 b：把出海简报存进知乎直答知识库，再用知识库检索验证能搜到（结果都存进 cache，上传只做一次，绝不自动重试）
// 用法：node insight/kb.mjs <id> "<检索验证用的问题>"     例：node insight/kb.mjs k10-us "美国冬天智能锁为什么掉电快"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { knowledgeUpload, knowledgeSearch } from './zhihu.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const [id, testQ] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(path.join(DIR, 'data', id + '.json'), 'utf8'));

// 简报：卡片 → Markdown，每条「为什么」后面带知乎原文链接
export function brief(d) {
  const S = d.sources, link = (r) => S[r] ? (S[r].kind === '知乎直答' ? '知乎直答' : `[${S[r].title}](${S[r].url})`) : '';
  let md = `# 出海简报：${d.productShort} → ${d.market.split(' ·')[0]}\n\n`
    + `${d.lead || ''}\n\n评论 ${d.stats.reviews} 条（1–3★ ${d.stats.negative} 条），来自亚马逊美国站公开评论；解释来自知乎搜索、知乎直答与全网搜索。由「竞品情报台 · 出海洞察」生成（${d.generatedAt}）。\n\n`;
  d.cards.forEach((c, i) => {
    md += `## ${i + 1}. 【${c.tag}】${c.title}\n\n${c.mentions}\n\n**美国买家原话**\n\n`
      + c.quotes.map((q) => `> ${q.en}\n>\n> ${q.zh}（${q.rating}★，${q.date}）`).join('\n\n') + '\n\n**为什么**\n\n'
      + c.why.map((w) => `- ${w.text}${w.refs.length ? '（' + w.refs.map(link).filter(Boolean).join('；') + '）' : '（来自评论本身）'}`).join('\n') + '\n\n**该怎么做**\n\n'
      + Object.entries(c.actions).map(([k, v]) => `- ${k}：${v}`).join('\n') + '\n\n';
  });
  if (d.categoryNote) md += `## ${d.categoryNote.title}\n\n${d.categoryNote.text}\n`;
  return md;
}

const up = path.join(DIR, 'cache', `kb-${id}.json`);
let rec = fs.existsSync(up) ? JSON.parse(fs.readFileSync(up, 'utf8')) : null;
if (!rec) {
  // 账号没在知乎直答里初始化知识库时，上传一律返回 40006「解析失败」（11-30 踩过，12-01 初始化后正常）
  const name = `zhihu-chuhai-brief-${id}.md`;
  const md = brief(d);
  fs.writeFileSync(path.join(DIR, 'cache', `brief-${id}.md`), md);
  try {
    const r = await knowledgeUpload(name, md);
    rec = { ...r, uploadedAt: new Date().toISOString(), chars: md.length };
    fs.writeFileSync(up, JSON.stringify(rec, null, 1));
    console.log('上传成功', JSON.stringify(rec));
  } catch (e) { console.log('上传失败（不重试）：' + e.message); process.exit(1); }
} else console.log('已上传过（不重复上传）', rec.FileName, rec.KnowledgeBaseID);

if (testQ) {
  const sf = path.join(DIR, 'cache', `kb-search-${id}.json`);
  if (fs.existsSync(sf)) { console.log('检索验证已做过', sf); process.exit(0); }
  try {
    // 只传知识库 ID 会搜出 0 条，要同时带上 RecallScopes: personal（12-01 实测）
    const items = await knowledgeSearch(testQ, { kbIds: [rec.KnowledgeBaseID], scopes: ['personal'], limit: 3 });
    const hit = items.find((x) => x.doc && rec.FileName && x.doc.replace(/\.md$/, '') === rec.FileName.replace(/\.md$/, '')) || items[0];
    // 刚上传完索引还没建好时会返回 0 条：不存，过几分钟再跑一次
    if (!items.length) { console.log(`检索「${testQ}」0 条（索引可能还在建，过几分钟再跑）`); process.exit(0); }
    fs.writeFileSync(sf, JSON.stringify({ q: testQ, at: new Date().toISOString(), items }, null, 1));
    console.log(`检索「${testQ}」${items.length} 条`, hit ? `命中「${hit.doc}」：${(hit.snippets || []).join(' ').slice(0, 120)}` : '');
  } catch (e) { console.log('检索失败：' + e.message); }
}
