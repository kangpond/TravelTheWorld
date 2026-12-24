// 用法：node tools/osm-apply-jp.mjs
// 把 tools/osm-jp.json 查到的位置寫回 data/japan.js（補上第四欄座標；第三欄的條目名稱保留）
import fs from 'node:fs';
const R = JSON.parse(fs.readFileSync('tools/osm-jp.json', 'utf8'));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\·]/g, '\\$&');
const p = 'data/japan.js'; let s = fs.readFileSync(p, 'utf8'); let n = 0, miss = 0;
for (const [id, v] of Object.entries(R)) {
  if (!v) continue;
  const key = id.slice(0, id.indexOf(' ')), name = id.slice(id.indexOf(' ') + 1);
  const k = s.indexOf(`'${key}': {`); if (k < 0) { miss++; continue; }
  const a = s.indexOf('spots: [', k), e = s.indexOf('\n', a);
  let line = s.slice(a, e);
  const re = new RegExp(`\\['${esc(name)}', ('(?:[^'\\\\]|\\\\.)*')(, '(?:[^'\\\\]|\\\\.)*')?\\]`);
  const m = line.match(re);
  if (!m) { miss++; continue; }   // 已經有座標或找不到
  line = line.replace(re, `['${name}', ${m[1]}${m[2] || ", ''"}, [${v.lat}, ${v.lon}]]`);
  s = s.slice(0, a) + line + s.slice(e); n++;
}
fs.writeFileSync(p, s, 'utf8'); console.log(`寫入 ${n} 筆座標，略過 ${miss} 筆`);
