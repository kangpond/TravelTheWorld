// 用法：node tools/set-coords.mjs <專案根目錄> <清單.json>
// 清單：{ 資料檔名: [[景點名, 緯度, 經度], ...] }；直接寫入座標並把第三欄（維基條目）清空
import { readFileSync, writeFileSync } from 'node:fs';
const root = process.argv[2];
const L = JSON.parse(readFileSync(process.argv[3], "utf8"));
for (const [f, list] of Object.entries(L)) {
  const p = `${root}/data/${f}.js`; let s = readFileSync(p, 'utf8');
  for (const [name, lat, lng] of list) {
    const re = new RegExp(`\\['${name.replace(/[·]/g, '\\$&')}', '([^']*)'(?:, '[^']*')?(?:, \\[[^\\]]*\\])?\\]`, 'g');
    const m = [...s.matchAll(re)];
    if (m.length !== 1) { console.error(f, '找到 ' + m.length + ' 筆：' + name); continue; }
    s = s.replace(re, `['${name}', '${m[0][1]}', '', [${lat}, ${lng}]]`);
  }
  writeFileSync(p, s, 'utf8');
}
console.log('ok');
