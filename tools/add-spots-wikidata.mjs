// 用法：node fix-coords.mjs <專案根目錄> <additions.mjs>...
// 對「英文條目存在但沒座標」的景點，改查 Wikidata 的座標，並把資料檔裡已寫入的那一筆換成帶座標的寫法
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [root, ...files] = process.argv.slice(2);
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cacheFile = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), 'en.cache.json');
const cache = JSON.parse(readFileSync(cacheFile, 'utf8'));
const get = async (url) => { for (let a = 0; a < 10; a++) { const r = await fetch(url, { headers: UA }).catch(() => null); if (r && r.ok) return r.json(); const w = r ? (Number(r.headers.get('retry-after')) || 10) : 10; console.warn('  等 ' + w + ' 秒…'); await sleep(w * 1000); } throw new Error('查詢失敗'); };
const lit = (v) => (Array.isArray(v) ? '[' + v.map(lit).join(', ') + ']' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'");
const need = Object.keys(cache).filter((t) => !cache[t].missing && !cache[t].at && !cache[t].tried);
for (let i = 0; i < need.length; i += 40) {
  const batch = need.slice(i, i + 40);
  const j = await get('https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=pageprops&ppprop=wikibase_item&titles=' + encodeURIComponent(batch.join('|')));
  const hop = {}; for (const l of [j.query.normalized, j.query.redirects]) (l || []).forEach((m) => { hop[m.from] = m.to; });
  const qid = {}; (j.query.pages || []).forEach((p) => { if (p.pageprops) qid[p.title] = p.pageprops.wikibase_item; });
  const ids = {}; for (const t of batch) { let x = t; for (let n = 0; n < 5 && hop[x]; n++) x = hop[x]; if (qid[x]) ids[t] = qid[x]; }
  const list = [...new Set(Object.values(ids))];
  const w = list.length ? await get('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=' + list.join('|')) : { entities: {} };
  for (const t of batch) {
    cache[t].tried = true;
    const e = w.entities[ids[t]]; const c = e && e.claims && e.claims.P625 && e.claims.P625[0].mainsnak.datavalue;
    if (c) cache[t].wd = [+c.value.latitude.toFixed(4), +c.value.longitude.toFixed(4)];
  }
  writeFileSync(cacheFile, JSON.stringify(cache));
  await sleep(500);
}
let fixed = 0; const left = [];
for (const f of files) {
  const { file, add } = (await import(pathToFileURL(path.resolve(f)).href)).default;
  const target = path.join(root, 'data', file + '.js');
  let s = readFileSync(target, 'utf8');
  for (const [key, v] of Object.entries(add)) for (const [n, d, en] of v.spots || []) {
    const c = en ? cache[en] : null;
    if (!c || c.at) continue;
    const old = lit(c.zh ? [n, d, c.zh] : [n, d]);
    if (c.wd && s.includes(old)) { s = s.replace(old, lit([n, d, c.zh || '', c.wd])); fixed++; }
    else left.push(key + ' ' + n + (c.missing ? '' : c.zh ? '（有中文條目：' + c.zh + '）' : ''));
  }
  writeFileSync(target, s, 'utf8');
}
console.log('補上座標 ' + fixed + ' 個；仍沒有座標 ' + left.length + ' 個：\n  ' + left.join('\n  '));
