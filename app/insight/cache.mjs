// 知乎接口结果缓存：额度很小（未实名每天 10 次搜索、2 次直答），查过的一律存盘，演示和评委都读缓存
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'cache');
fs.mkdirSync(DIR, { recursive: true });
const file = (kind, key) => path.join(DIR, kind + '-' + crypto.createHash('sha1').update(JSON.stringify(key)).digest('hex').slice(0, 16) + '.json');

/** 有缓存直接返回；没有就调 fn，成功才存（失败不存，免得把报错缓存下来） */
export async function cached(kind, key, fn, { offline = false } = {}) {
  const f = file(kind, key);
  if (fs.existsSync(f)) return { ...JSON.parse(fs.readFileSync(f, 'utf8')), fromCache: true };
  if (offline) return null;
  const data = await fn();
  const rec = { kind, key, at: new Date().toISOString(), data };
  fs.writeFileSync(f, JSON.stringify(rec, null, 1));
  return { ...rec, fromCache: false };
}

export function listCache(kind) {
  return fs.readdirSync(DIR).filter((f) => f.startsWith(kind + '-')).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));
}
