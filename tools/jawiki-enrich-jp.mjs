// 用法：node tools/jawiki-enrich-jp.mjs
// 待補的日本景點：把中文名轉成日文寫法，到日文維基「依名稱批次查詢」（一次 50 個，不用搜尋接口）。
// 座標要落在所屬市町村範圍內才採用，結果併入 tools/wd-jp.json 的 B。
import fs from 'node:fs';
import { variants } from './ja-names.mjs';
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = JSON.parse(fs.readFileSync('tools/wd-jp.json', 'utf8'));
const BB = JSON.parse(fs.readFileSync('tools/build-pins.report.json', 'utf8')).byCountry.jp.bb;
const todo = JSON.parse(fs.readFileSync('tools/additions/jp-pending.json', 'utf8')).filter((p) => !done.B[p.key + ' ' + p.name] && BB[p.key]);
const cand = new Map();   // 待補項 → 候選條目名
for (const p of todo) {
  const v = new Set(); const town = p.key.split('/')[1], t0 = town.replace(/[市区町村]$/, '');
  for (const q of variants(p.name.replace('綜合', '総合'))) { v.add(q); v.add(`${q} (${town})`); v.add(`${q} (${p.key.split('/')[0]})`); if (!q.startsWith(t0)) v.add(t0 + q); if (q.includes('之')) v.add(q.split('之').join('の')); }
  cand.set(p, [...v]);
}
const titles = [...new Set([...cand.values()].flat())];
const P = {};
async function get(url) {
  for (let a = 0; a < 8; a++) {
    const r = await fetch(url, { headers: UA }).catch(() => null);
    if (r && r.ok) { const j = await r.json(); await sleep(6600); return j; }   // 沒附聯絡方式的程式每分鐘限 10 次
    const w = r ? (Number(r.headers.get('retry-after')) || 10) : 10; console.log('  HTTP', r && r.status, '等', w); await sleep((w + 1) * 1000);
  }
  throw new Error('重試多次仍失敗');
}
for (let i = 0; i < titles.length; i += 50) {
  const batch = titles.slice(i, i + 50); const hop = {}, pages = {}; let cont = '';
  for (let g = 0; g < 4; g++) {
    const j = await get('https://ja.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=coordinates%7Cpageimages%7Clanglinks%7Cpageprops&ppprop=disambiguation&colimit=500&piprop=thumbnail&pithumbsize=400&pilimit=50&lllang=zh&lllimit=500&titles=' + encodeURIComponent(batch.join('|')) + cont);
    const q = j.query || {};
    for (const l of [q.normalized, q.redirects]) (l || []).forEach((m) => { hop[m.from] = m.to; });
    (q.pages || []).forEach((p) => { const c = pages[p.title] || (pages[p.title] = { title: p.title }); if (p.coordinates) { c.la = p.coordinates[0].lat; c.lo = p.coordinates[0].lon; } if (p.thumbnail) c.img = p.thumbnail.source; if (p.langlinks) c.zh = p.langlinks[0].title; });
    if (!j.continue) break;
    cont = '&' + new URLSearchParams(j.continue); 
  }
  for (const t of batch) { let x = t; for (let n = 0; n < 5 && hop[x]; n++) x = hop[x]; if (pages[x] && pages[x].la != null) P[t] = pages[x]; }
  console.log('已查', Math.min(i + 50, titles.length), '／', titles.length, '有座標的', Object.keys(P).length);
}
let hit = 0; const log = [];
for (const [p, v] of cand) {
  const [s, n, w, e] = BB[p.key], D = 0.05;
  const c = v.map((t) => P[t]).find((c) => c && c.la > s - D && c.la < n + D && c.lo > w - D && c.lo < e + D && !/駅$|[市町村区]$|停留場$/.test(c.title));
  if (!c) continue;
  done.B[p.key + ' ' + p.name] = { la: +c.la.toFixed(5), lo: +c.lo.toFixed(5), zh: c.zh || '', img: c.img || '', label: c.title, via: 'jawiki' };
  hit++; log.push(p.name + '→' + c.title);
}
fs.writeFileSync('tools/wd-jp.json', JSON.stringify(done));
console.log(`待補 ${todo.length} 個，候選名稱 ${titles.length} 個，找到 ${hit}`); console.log(log.join(' | '));
