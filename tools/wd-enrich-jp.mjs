// 用法：node tools/wd-enrich-jp.mjs
// 用 Wikidata 替日本景點補資料，結果寫到 tools/wd-jp.json（可中斷後接續）：
//   A) tools/osm-jp.json 裡帶 Wikidata 編號的景點 → 中文條目名稱、照片
//   B) tools/additions/jp-pending.json 的待補景點 → 用名稱搜尋，座標要落在所屬市町村範圍內才採用
import fs from 'node:fs';
import { variants } from './ja-names.mjs';
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = 'tools/wd-jp.json';
const done = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { A: {}, B: {} };
const save = () => fs.writeFileSync(OUT, JSON.stringify(done));
const API = 'https://www.wikidata.org/w/api.php?format=json&';
let limited = 0;
async function get(url) {
  for (let a = 0; a < 8; a++) {
    const r = await fetch(url, { headers: UA }).catch(() => null);
    if (r && r.ok) { const j = await r.json(); await sleep(1500); return j; }
    limited++;
    const w = r ? (Number(r.headers.get('retry-after')) || 20) : 20;
    console.log(`  HTTP ${r && r.status}，${w + 5} 秒後重試`); await sleep((w + 5) * 1000);
  }
  throw new Error('重試多次仍失敗');
}
const E = {};   // 編號 → 整理後的條目
async function entities(ids) {
  const need = [...new Set(ids)].filter((i) => !(i in E));
  for (let i = 0; i < need.length; i += 50) {
    const batch = need.slice(i, i + 50);
    const j = await get(API + 'action=wbgetentities&props=claims%7Csitelinks%7Clabels&languages=ja%7Czh-tw%7Czh&sitefilter=zhwiki%7Cjawiki&ids=' + batch.join('%7C'));
    for (const id of batch) {
      const e = (j.entities || {})[id];
      if (!e || e.missing !== undefined) { E[id] = null; continue; }
      const c = e.claims || {};
      const co = c.P625 && c.P625[0].mainsnak.datavalue && c.P625[0].mainsnak.datavalue.value;
      const im = c.P18 && c.P18[0].mainsnak.datavalue && c.P18[0].mainsnak.datavalue.value;
      const inst = (c.P31 || []).map((x) => x.mainsnak.datavalue && x.mainsnak.datavalue.value.id);
      E[id] = { id, la: co ? co.latitude : null, lo: co ? co.longitude : null, zh: (e.sitelinks && e.sitelinks.zhwiki && e.sitelinks.zhwiki.title) || '',
        ja: (e.sitelinks && e.sitelinks.jawiki && e.sitelinks.jawiki.title) || '',
        img: im ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(im.replace(/ /g, '_')) + '?width=500' : '',
        label: ((e.labels || {}).ja || (e.labels || {})['zh-tw'] || (e.labels || {}).zh || {}).value || '', inst };
    }
  }
}
const km = (a, b, c, d) => Math.hypot((a - c) * 111, (b - d) * 111 * Math.cos(a * Math.PI / 180));
// 車站、行政區、人、公司等不是景點本身
const NOT = new Set(['Q55488', 'Q928830', 'Q1190554', 'Q5', 'Q4830453', 'Q1059478', 'Q1122846', 'Q1145012', 'Q4167410', 'Q494721', 'Q17221353', 'Q5503', 'Q22808320']);

// ---- A) 已定位、帶編號 ----
const osm = JSON.parse(fs.readFileSync('tools/osm-jp.json', 'utf8'));
const listA = Object.entries(osm).filter(([id, v]) => v && v.qid && !(id in done.A));
await entities(listA.map(([, v]) => v.qid));
for (const [id, v] of listA) {
  const e = E[v.qid];
  // 編號指到的東西離 OSM 位置超過 5 公里：當作標錯，不用
  done.A[id] = e && (e.la == null || km(e.la, e.lo, v.lat, v.lon) < 5) && !e.inst.some((x) => NOT.has(x)) ? { qid: e.id, zh: e.zh, img: e.img } : null;
}
save();
{ const a = Object.values(done.A); console.log(`A：${a.length} 筆，有中文條目 ${a.filter((x) => x && x.zh).length}、只有照片 ${a.filter((x) => x && !x.zh && x.img).length}`); }

// ---- B) 待補清單 ----
const BB = JSON.parse(fs.readFileSync('tools/build-pins.report.json', 'utf8')).byCountry.jp.bb;
const pending = JSON.parse(fs.readFileSync('tools/additions/jp-pending.json', 'utf8'));
let n = 0;
for (const p of pending) {
  const id = p.key + ' ' + p.name;
  if (id in done.B) continue;
  const bb = BB[p.key]; if (!bb) { console.log('沒有範圍：' + p.key); continue; }
  const [s, no, we, ea] = bb, PAD = 0.08;
  const inTown = (e) => e && e.la != null && e.la > s - PAD && e.la < no + PAD && e.lo > we - PAD && e.lo < ea + PAD;
  const tries = [...variants(p.name.replace('綜合', '総合')).map((q) => ['ja', q]), ['zh-tw', p.name]];
  if (p.en) tries.push(['en', p.en.replace(/\s*\(.*\)$/, '')]);
  let found = null;
  for (const [lang, q] of tries) {
    const j = await get(API + 'action=wbsearchentities&type=item&limit=5&uselang=ja&language=' + lang + '&search=' + encodeURIComponent(q));
    const ids = ((j && j.search) || []).map((x) => x.id);
    if (!ids.length) continue;
    await entities(ids);
    const e = ids.map((i) => E[i]).find((e) => inTown(e) && !e.inst.some((x) => NOT.has(x)));
    if (e) { found = { qid: e.id, la: +e.la.toFixed(5), lo: +e.lo.toFixed(5), zh: e.zh, img: e.img, label: e.label, via: lang + ':' + q }; break; }
  }
  done.B[id] = found;
  console.log(id + ' → ' + (found ? found.label + '（' + found.qid + (found.zh ? '，中文：' + found.zh : '') + (found.img ? '，有照片' : '') + '）' : '無'));
  if (++n % 10 === 0) save();
}
save();
{ const b = Object.values(done.B); console.log(`B：${b.length} 筆，找到 ${b.filter(Boolean).length}（有中文條目 ${b.filter((x) => x && x.zh).length}、有照片 ${b.filter((x) => x && x.img).length}）；被限速 ${limited} 次`); }
