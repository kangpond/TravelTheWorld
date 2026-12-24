// 用法：node tools/wd-apply-jp.mjs
// 把 tools/wd-jp.json 寫回 data/japan.js：A＝替已定位的景點補中文條目或照片；B＝把查到位置的待補景點加回去，並從 jp-pending.json 移除
import fs from 'node:fs';
const D = JSON.parse(fs.readFileSync('tools/wd-jp.json', 'utf8'));
const PEND = 'tools/additions/jp-pending.json'; const pend = JSON.parse(fs.readFileSync(PEND, 'utf8'));
const p = 'data/japan.js'; let s = fs.readFileSync(p, 'utf8');
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\·]/g, '\\$&'), q = (x) => "'" + String(x || '').replace(/'/g, '%27') + "'";
function edit(key, fn) { const k = s.indexOf(`'${key}': {`); if (k < 0) return false; const a = s.indexOf('spots: [', k), e = s.indexOf('\n', a); const L = fn(s.slice(a, e)); if (L == null) return false; s = s.slice(0, a) + L + s.slice(e); return true; }
let a = 0, b = 0;
for (const [id, v] of Object.entries(D.A)) {
  if (!v || (!v.zh && !v.img)) continue;
  const key = id.slice(0, id.indexOf(' ')), name = id.slice(id.indexOf(' ') + 1);
  // 只處理「有座標、第三欄空白、還沒有照片」的
  const re = new RegExp(`\\['${esc(name)}', ('(?:[^'\\\\]|\\\\.)*'), '', (\\[[^\\]]*\\])\\]`);
  if (edit(key, (L) => { const m = L.match(re); return m ? L.replace(re, () => `['${name}', ${m[1]}, ${q(v.zh)}, ${m[2]}${v.img ? ', ' + q(v.img) : ''}]`) : null; })) a++;
}
const left = [];
for (const x of pend) {
  const v = D.B[x.key + ' ' + x.name];
  const item = v && `['${x.name}', '${x.desc}', ${q(v.zh)}, [${v.la}, ${v.lo}]${v.img ? ', ' + q(v.img) : ''}]`;
  if (item && edit(x.key, (L) => { const m = L.match(/^(spots: \[)([\s\S]*)(\],?)$/); return m ? m[1] + (m[2] ? m[2] + ', ' : '') + item + m[3] : null; })) b++; else left.push(x);
}
fs.writeFileSync(p, s); fs.writeFileSync(PEND, JSON.stringify(left));
console.log(`補條目或照片 ${a} 個；加回景點 ${b} 個；仍待補 ${left.length} 個`);
