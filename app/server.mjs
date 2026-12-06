// 竞品情报台 · 公网演示版（回放）
// 不连数据库：页面发来的读请求，按「路径 + 参数」到 data/ 里找事先录好、已脱敏的回包；
// 所有写操作（生图、提需求、改设置、上传、删除）一律回 403，页面会提示「演示版只读」。
// 只用 Node 自带模块，PORT 环境变量决定端口（默认 3000）。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseSourceCSV } from './public/profit-source.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const PUB = path.join(DIR, 'public');
const DATA = path.join(DIR, 'data');
const INDEX = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
// INDEX: { exact: { "<path>?<query>": entry }, byPath: { "<path>": entry } }，entry = { f, ct, s }

const PAGES = { '/': 'board.html', '/replenish': 'replenish.html', '/negrev': 'negrev.html', '/cs': 'cs.html', '/roles': 'roles.html', '/insight': 'insight.html', '/insight-v2': 'insight.html', '/compare': 'compare.html', '/profit': 'profit.html' };
const SCRIPTS = new Set(['/demo-badge.js', '/insight-nav.js', '/ui-shell.js', '/home-kpi.js', '/profit.js', '/profit-engine.js', '/profit-source.js']);
const STYLES = new Set(['/ui.css', '/ui-shell.css', '/icons.css', '/ui-type.css', '/ui-system.css', '/tokens.css', '/base.css', '/wayfind-shell.css', '/insight-wayfind.css', '/compare.css', '/profit.css', '/profit-wayfind.css']);

// 出海洞察：卡片 + 过程（1–5 步的中间产物）+ 反哺（回答草稿 / 知识库 / 已发布）+ 知乎直答原文。全部是采集时存好的，这里只读
const INS = path.join(DIR, 'insight');
const readJson = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
function insightList() {
  return fs.readdirSync(path.join(INS, 'data')).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => {
    const d = readJson(path.join(INS, 'data', f));
    return { id: d.id, productShort: d.productShort, product: d.product, kind: d.kind, market: d.market, cards: d.cards.length, zhihu: d.stats.zhihuSources };
  }).sort((a, b) => (a.kind === '自家' ? 0 : 1) - (b.kind === '自家' ? 0 : 1) || (a.id === 'k10-us' ? -1 : 1));
}
function insightData(id) {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  const d = readJson(path.join(INS, 'data', id + '.json'));
  if (!d) return null;
  const ev = readJson(path.join(INS, 'cache', 'evidence-' + id + '.json'));
  if (ev && ev._zhida && ev._zhida.content) d.zhida = { model: ev._zhida.model, content: ev._zhida.content };
  d.process = readJson(path.join(INS, 'data', id + '.process.json'));
  const gb = (readJson(path.join(INS, 'giveback.json')) || {})[id] || {};
  const stats = readJson(path.join(INS, 'cache', 'published-stats.json')) || {};
  d.giveBack = Object.assign({}, d.giveBack, {
    answers: gb.answers || [], articleIntro: (gb.article || {}).intro, articleOutro: (gb.article || {}).outro,
    published: (gb.published || []).map((p) => Object.assign({}, p, { stats: stats[p.url] || null })),
    kb: readJson(path.join(INS, 'cache', 'kb-' + id + '.json')),
    kbSearch: readJson(path.join(INS, 'cache', 'kb-search-' + id + '.json')),
  });
  d.products = insightList();
  return d;
}
const READONLY_POST = new Set(['/api/role_manager/search']);
const NOISE = new Set(['_', 't', 'ts', 'nocache', 'r']); // 防缓存参数，查找时忽略

// 与 ../record.mjs 的 normQuery 必须一字不差
function normQuery(p, search) {
  const sp = new URLSearchParams(search);
  // 产品页里的「评论时间维度」按「今天往前 365 天」取起点，日期天天变 → 带了具体产品时不认日期
  const dropDates = p === '/api/negrev/query' && sp.has('asins');
  const kv = [...sp].filter(([k]) => !NOISE.has(k) && !(dropDates && (k === 'from' || k === 'to')))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return kv.length ? '?' + new URLSearchParams(kv).toString() : '';
}
// 精确匹配不到时，只有这些接口允许退回「同路径录到的第一份」；按产品 / 按条目取的接口宁可报没录到，也不给错数据
const FALLBACK_OK = [/^\/api\/negrev\/query$/, /^\/api\/mkt-(request|studio)\//, /^\/api\/negrev\/subscribers$/];

function send(req, res, status, ct, buf, extra = {}) {
  const gz = buf.length > 2048 && /gzip/.test(req.headers['accept-encoding'] || '') && /json|html|javascript|text/.test(ct);
  const body = gz ? zlib.gzipSync(buf) : buf;
  res.writeHead(status, { 'content-type': ct, 'content-length': body.length, 'cache-control': 'no-store', ...(gz ? { 'content-encoding': 'gzip' } : {}), ...extra });
  res.end(body);
}
const json = (req, res, status, obj) => send(req, res, status, 'application/json; charset=utf-8', Buffer.from(JSON.stringify(obj)));

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname.replace(/\/+$/, '') || '/';
  try {
    if (PAGES[p] && req.method === 'GET') {
      return send(req, res, 200, 'text/html; charset=utf-8', fs.readFileSync(path.join(PUB, PAGES[p])));
    }
    if (p === '/favicon.svg') return send(req, res, 200, 'image/svg+xml', fs.readFileSync(path.join(PUB, 'favicon.svg')));
    if (SCRIPTS.has(p)) return send(req, res, 200, 'application/javascript; charset=utf-8', fs.readFileSync(path.join(PUB, p.slice(1))));
    if (STYLES.has(p)) return send(req, res, 200, 'text/css; charset=utf-8', fs.readFileSync(path.join(PUB, p.slice(1))));
    if (p === '/api/insight' && req.method === 'GET') return json(req, res, 200, insightList());
    // 单品利润与方案测算（队友 12-04 新做）：预填数据 = 内置的公开价格样例（标注为测试）+ 可选的 data/profit-source.csv（店铺报表，演示版没有）
    if (p === '/api/profit/source' && req.method === 'GET') {
      const sourceFile = path.join(DATA, 'profit-source.csv');
      const samplesFile = path.join(DATA, 'profit-market-samples.json');
      const samples = fs.existsSync(samplesFile) ? JSON.parse(fs.readFileSync(samplesFile, 'utf8')) : { products: [], records: [] };
      if (!fs.existsSync(sourceFile)) return json(req, res, 200, { records: samples.records, products: samples.products, status: samples.records.length ? 'sample' : 'missing', message: '真实店铺报表尚未提供；内置记录如有则均为标注的测试数据' });
      try {
        return json(req, res, 200, { records: [...samples.records, ...parseSourceCSV(fs.readFileSync(sourceFile, 'utf8'))], products: samples.products, status: 'ready' });
      } catch (e) {
        return json(req, res, 422, { records: [], status: 'invalid', message: e.message });
      }
    }
    // 目标市场对比（美国 vs 越南）：采集时存好的知乎线索 + 两地发言 + 结论 + 简报模板，只读
    const cmp = p.match(/^\/api\/compare\/([a-z0-9-]+)$/);
    if (cmp && req.method === 'GET') {
      const d = readJson(path.join(INS, 'compare', cmp[1] + '.json'));
      return d ? json(req, res, 200, d) : json(req, res, 404, { error: { code: 'COMPARE_NOT_FOUND', message: '还没有这组市场对比' } });
    }
    const ins = p.match(/^\/api\/insight\/([^/]+)$/);
    if (ins && req.method === 'GET') {
      const d = insightData(ins[1]);
      return d ? json(req, res, 200, d) : json(req, res, 404, { error: { code: 'INSIGHT_NOT_FOUND', message: '这个产品还没有出海洞察' } });
    }

    const isApi = p.startsWith('/api/') || p.startsWith('/img/');
    if (!isApi) return send(req, res, 302, 'text/plain', Buffer.from(''), { location: '/' });

    if (req.method !== 'GET' && req.method !== 'HEAD' && !READONLY_POST.has(p)) {
      req.resume();
      return json(req, res, 403, { error: { code: 'DEMO_READONLY', message: '演示版只读：这个操作不会真的执行（不会生图、发通知或改数据）' } });
    }
    if (p === '/api/competitor/ping') return json(req, res, 200, { data: { ok: true } });

    const hit = INDEX.exact[p + normQuery(p, u.search)] || (FALLBACK_OK.some((r) => r.test(p)) ? INDEX.byPath[p] : null);
    if (!hit) return json(req, res, 404, { error: { code: 'DEMO_NOT_RECORDED', message: '演示版没有录到这项数据' } });
    const buf = fs.readFileSync(path.join(DATA, hit.f));
    return send(req, res, hit.s || 200, hit.ct || 'application/json; charset=utf-8', buf);
  } catch (e) {
    console.error('[demo]', req.method, req.url, e.message);
    return json(req, res, 500, { error: { code: 'DEMO_ERROR', message: '演示版出错了：' + e.message } });
  }
});

server.listen(PORT, () => console.log(`竞品情报台演示版已启动：http://localhost:${PORT}/`));
