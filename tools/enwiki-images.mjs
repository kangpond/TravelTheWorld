// 用法：node tools/enwiki-images.mjs <additions.mjs>...
// 沒有中文條目的景點，用英文條目的代表照片補第五欄（照片網址）
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' }; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\·]/g, '\\$&');
const jobs = [];
for (const f of process.argv.slice(2)) { const { file, add } = (await import(pathToFileURL(path.resolve(f)).href)).default;
  const s = fs.readFileSync(`data/${file}.js`, 'utf8');
  for (const v of Object.values(add)) for (const [n, , en] of v.spots || []) { const re = new RegExp(`\\['${esc(n)}', ('(?:[^'\\\\]|\\\\.)*'), '', (\\[[^\\]]*\\])\\]`); if (en && re.test(s)) jobs.push({ file, n, en, re }); } }
const T = [...new Set(jobs.map((j) => j.en))], IMG = {};
for (let i = 0; i < T.length; i += 50) { const b = T.slice(i, i + 50), hop = {}, pg = {};
  const r = await fetch('https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=400&pilimit=50&titles=' + encodeURIComponent(b.join('|')), { headers: UA }).catch(() => null);
  if (!r || !r.ok) { const w = r ? (Number(r.headers.get('retry-after')) || 10) : 10; console.log('等', w); await sleep((w + 1) * 1000); i -= 50; continue; }
  const q = (await r.json()).query || {}; for (const l of [q.normalized, q.redirects]) (l || []).forEach((m) => { hop[m.from] = m.to; }); (q.pages || []).forEach((p) => { if (p.thumbnail) pg[p.title] = p.thumbnail.source; });
  for (const t of b) { let x = t; for (let n = 0; n < 5 && hop[x]; n++) x = hop[x]; if (pg[x]) IMG[t] = pg[x]; } await sleep(6600); }
let k = 0; for (const f of new Set(jobs.map((j) => j.file))) { let s = fs.readFileSync(`data/${f}.js`, 'utf8');
  for (const j of jobs) if (j.file === f && IMG[j.en]) { s = s.replace(j.re, (_, d, at) => { k++; return `['${j.n}', ${d}, '', ${at}, '${IMG[j.en].replace(/'/g, '%27')}']`; }); } fs.writeFileSync(`data/${f}.js`, s); }
console.log(`沒有中文條目 ${jobs.length} 個，補上照片 ${k} 個`);
