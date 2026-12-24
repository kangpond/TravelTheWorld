// 用法：node tools/jawiki-official-jp.mjs
// tools/additions/jp-official.txt（中文名=日文正式名稱）→ 日文維基批次查座標、照片、中文條目；沒有的用 OpenStreetMap 查。
// 座標要落在所屬市町村範圍內才採用，結果併入 tools/wd-jp.json 的 B
import fs from 'node:fs';
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const done = JSON.parse(fs.readFileSync('tools/wd-jp.json', 'utf8'));
const BB = JSON.parse(fs.readFileSync('tools/build-pins.report.json', 'utf8')).byCountry.jp.bb;
const pend = JSON.parse(fs.readFileSync('tools/additions/jp-pending.json', 'utf8'));
const M = new Map(fs.readFileSync('tools/additions/jp-official.txt', 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => l.split('=')));
const todo = pend.filter((p) => M.has(p.name) && BB[p.key] && !done.B[p.key + ' ' + p.name]);
for (const k of M.keys()) if (!pend.some((p) => p.name === k)) console.log('待補清單沒有：' + k);
const inBB = (p, la, lo) => { const [s, n, w, e] = BB[p.key], D = 0.05; return la > s - D && la < n + D && lo > w - D && lo < e + D; };
const phase = process.argv[2];
if (phase !== 'osm') {
  const titles = [...new Set(todo.map((p) => M.get(p.name)))];
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50), hop = {}, pages = {}; let cont = '';
    for (let g = 0; g < 3; g++) {
      const r = await fetch('https://ja.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=coordinates%7Cpageimages%7Clanglinks&colimit=500&piprop=thumbnail&pithumbsize=400&pilimit=50&lllang=zh&lllimit=500&titles=' + encodeURIComponent(batch.join('|')) + cont, { headers: UA }).catch(() => null);
      if (!r || !r.ok) { const w = r ? (Number(r.headers.get('retry-after')) || 10) : 10; console.log('  HTTP', r && r.status, '等', w); await sleep((w + 1) * 1000); g--; continue; }
      const j = await r.json(), q = j.query || {};
      for (const l of [q.normalized, q.redirects]) (l || []).forEach((m) => { hop[m.from] = m.to; });
      (q.pages || []).forEach((p) => { const c = pages[p.title] || (pages[p.title] = { title: p.title, missing: p.missing }); if (p.coordinates) { c.la = p.coordinates[0].lat; c.lo = p.coordinates[0].lon; } if (p.thumbnail) c.img = p.thumbnail.source; if (p.langlinks) c.zh = p.langlinks[0].title; });
      await sleep(6600);
      if (!j.continue) break; cont = '&' + new URLSearchParams(j.continue);
    }
    for (const p of todo) { const t = M.get(p.name); if (!batch.includes(t)) continue; let x = t; for (let n = 0; n < 5 && hop[x]; n++) x = hop[x]; const c = pages[x];
      if (c && !c.missing) { p.page = c; if (c.la != null && inBB(p, c.la, c.lo)) done.B[p.key + ' ' + p.name] = { la: +c.la.toFixed(5), lo: +c.lo.toFixed(5), zh: c.zh || '', img: c.img || '', label: c.title, via: 'jawiki' }; } }
    console.log('日文維基', Math.min(i + 50, titles.length), '／', titles.length);
  }
  done.P = Object.fromEntries(todo.filter((p) => p.page && !done.B[p.key + ' ' + p.name]).map((p) => [p.key + ' ' + p.name, p.page]));
  fs.writeFileSync('tools/wd-jp.json', JSON.stringify(done));
}
const rest = todo.filter((p) => !done.B[p.key + ' ' + p.name]);
console.log(`要查 ${todo.length}，日文維基找到 ${todo.length - rest.length}，剩 ${rest.length}`);
if (phase !== 'wiki') {
  let h = 0;
  for (const p of rest) {
    const q = M.get(p.name).replace(/\s*\(.*\)$/, ''); const [s, n, w, e] = BB[p.key];
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=jp&accept-language=ja&bounded=1&viewbox=${w - 0.03},${n + 0.03},${e + 0.03},${s - 0.03}&q=` + encodeURIComponent(q), { headers: UA }).catch(() => null);
    const j = r && r.ok ? await r.json() : []; await sleep(1100);
    const x = j.find((x) => !['bus_stop', 'administrative', 'parking', 'platform', 'stop'].includes(x.type)); if (!x) continue;
    const pg = (done.P || {})[p.key + ' ' + p.name] || {};
    done.B[p.key + ' ' + p.name] = { la: +(+x.lat).toFixed(5), lo: +(+x.lon).toFixed(5), zh: pg.zh || '', img: pg.img || '', label: x.name + '(' + x.type + ')', via: 'osm' }; h++;
  }
  fs.writeFileSync('tools/wd-jp.json', JSON.stringify(done)); console.log('OSM 找到', h);
}
