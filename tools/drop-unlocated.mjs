// 用法：node tools/drop-unlocated.mjs <國碼:資料檔名>...   例：node tools/drop-unlocated.mjs kr:korea
// 把 build-pins.report.json 裡「對不到位置」的景點從資料檔刪掉，讓清單上的景點都有圖釘
import { readFileSync, writeFileSync } from 'node:fs';
const r = JSON.parse(readFileSync('tools/build-pins.report.json', 'utf8'));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\·]/g, '\\$&');
for (const arg of process.argv.slice(2)) {
  const [cc, f] = arg.split(':'); const p = `data/${f}.js`; let s = readFileSync(p, 'utf8'); let n = 0, miss = 0;
  for (const d of r.byCountry[cc].dropped) {
    const key = d.slice(0, d.indexOf(' ')), name = d.slice(d.indexOf(' ') + 1);
    const k = s.indexOf(`'${key}': {`); if (k < 0) { miss++; continue; }
    const a = s.indexOf('spots: [', k), e = s.indexOf('\n', a);
    let line = s.slice(a, e);
    const re = new RegExp(`\\['${esc(name)}', '(?:[^'\\\\]|\\\\.)*'(?:, '(?:[^'\\\\]|\\\\.)*')?(?:, \\[[^\\]]*\\])?\\](, )?`);
    if (!re.test(line)) { miss++; console.error('找不到：' + d); continue; }
    line = line.replace(re, '').replace(/, \](,?)$/, ']$1');
    s = s.slice(0, a) + line + s.slice(e); n++;
  }
  writeFileSync(p, s, 'utf8'); console.log(`${f}：刪除 ${n} 個，找不到 ${miss} 個`);
}
