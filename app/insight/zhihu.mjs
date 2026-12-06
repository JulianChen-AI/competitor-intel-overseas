// 知乎数据开放平台客户端（出海洞察用）
// 密钥来源按顺序：环境变量 ZHIHU_ACCESS_SECRET → app/.zhihu_secret（部署包里）→ ../.secrets/zhihu（本机开发）
// 文档：https://developer.zhihu.com/docs  鉴权：Authorization: Bearer <secret> + X-Request-Timestamp（秒）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://developer.zhihu.com';

function secret() {
  if (process.env.ZHIHU_ACCESS_SECRET) return process.env.ZHIHU_ACCESS_SECRET.trim();
  for (const f of [path.join(DIR, '..', '.zhihu_secret'), path.join(DIR, '..', '..', '.secrets', 'zhihu')]) {
    try { const s = fs.readFileSync(f, 'utf8').trim(); if (s) return s; } catch {}
  }
  throw new Error('没有配置知乎开放平台密钥');
}
const headers = () => ({
  Authorization: 'Bearer ' + secret(),
  'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
  'Content-Type': 'application/json',
});

async function get(p, params, timeout = 20000) {
  const u = new URL(BASE + p);
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  const r = await fetch(u, { headers: headers(), signal: AbortSignal.timeout(timeout) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.Code !== undefined && j.Code !== 0)) throw new Error(`知乎接口 ${p} 失败：${j.Code ?? r.status} ${j.Message || ''}`.trim());
  return j.Data;
}

/** 知乎站内搜索：问题 / 回答 / 文章，最多 10 条 */
export async function zhihuSearch(query, { count = 10, sortBy } = {}) {
  const d = await get('/api/v1/content/zhihu_search', { Query: query, Count: count, SortBy: sortBy });
  return (d.Items || []).map((x) => ({
    title: x.Title, type: x.ContentType, id: x.ContentID, text: x.ContentText, url: x.Url,
    votes: x.VoteUpCount, comments: x.CommentCount, author: x.AuthorName, authorBadge: x.AuthorBadgeText,
    time: x.EditTime || x.CreateTime, authority: x.AuthorityLevel, score: x.RankingScore,
  }));
}

/** 全网搜索：补官方标准、海外资料，最多 20 条 */
export async function globalSearch(query, { count = 10, filter } = {}) {
  const d = await get('/api/v1/content/global_search', { Query: query, Count: count, Filter: filter });
  return (d.Items || []).map((x) => ({ title: x.Title, text: (x.ContentText || '').replace(/<\/?em>/g, ''), url: x.Url, author: x.AuthorName, type: x.ContentType }));
}

/** 某个知乎问题下的回答摘要（和问题推荐共用每天 100 次的「问题发现」额度，省着用） */
export async function questionAnswers(questionUrl, { limit = 5 } = {}) {
  const d = await get('/api/v1/content/question_answers', { QuestionUrl: questionUrl, Limit: limit });
  return (d.Items || []).map((x) => ({ url: x.Url, summary: x.Summary }));
}

/** 当日额度（不消耗额度） */
export async function quota() {
  return get('/api/v1/quota', {});
}

/** 知乎直答（OpenAI 兼容）。model：zhida-fast-1p5 / zhida-thinking-1p5 / zhida-agent */
export async function zhida(messages, { model = 'zhida-thinking-1p5', timeout = 180000 } = {}) {
  const r = await fetch(BASE + '/v1/chat/completions', {
    method: 'POST', headers: headers(), signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({ model, messages, stream: false }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`知乎直答失败：${(j.error && (j.error.code || j.error.message)) || r.status}`);
  const m = (j.choices && j.choices[0] && j.choices[0].message) || {};
  return { content: m.content || '', reasoning: m.reasoning_content || '', model: j.model };
}

/** 问题推荐：按主题推荐适合回答的知乎问题（和回答摘要共用「问题发现」额度） */
export async function questionRecommendations(query, { count = 10 } = {}) {
  const d = await get('/api/v1/user/question_recommendations', { Query: query, Count: count });
  return (d.Items || []).map((x) => ({ title: x.Title, url: x.Url }));
}

/** 知识库文件上传（同步解析）。不传 kbId 进默认知识库。超时 / 结果未知时不要自动重试（文档要求） */
export async function knowledgeUpload(fileName, content, { kbId, mime = 'text/plain', timeout = 180000 } = {}) {
  const fd = new FormData();
  fd.append('File', new Blob([content], { type: mime }), fileName);
  if (kbId) fd.append('KnowledgeBaseID', kbId);
  const h = headers(); delete h['Content-Type'];
  const r = await fetch(BASE + '/api/v1/knowledge/files', { method: 'POST', headers: h, body: fd, signal: AbortSignal.timeout(timeout) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.Code !== undefined && j.Code !== 0)) throw new Error(`知识库上传失败：${j.Code ?? r.status} ${j.Message || ''}`.trim());
  return j.Data;
}

/** 知识库检索（RAG）：在指定知识库 / 召回范围里找相关片段 */
export async function knowledgeSearch(query, { kbIds = [], scopes = [], limit = 3 } = {}) {
  const r = await fetch(BASE + '/api/v1/knowledge/search', {
    method: 'POST', headers: headers(), signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ Query: query, KnowledgeBaseIDs: kbIds, RecallScopes: scopes, Limit: limit }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.Code !== undefined && j.Code !== 0)) throw new Error(`知识库检索失败：${j.Code ?? r.status} ${j.Message || ''}`.trim());
  return (j.Data.Items || []).map((x) => ({ doc: x.DocName, kbId: x.KnowledgeBaseID, snippets: x.Content, url: x.OriginUrl }));
}

/** 单篇创作数据：本人已发布的回答 / 文章的阅读、赞同等（和「创作能力」共用额度） */
export async function creatorContentStats(contentUrl) {
  const d = await get('/api/v1/user/creator_content_stats', { ContentUrl: contentUrl });
  return d.Items || [];
}
