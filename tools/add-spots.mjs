// 用法：node add-spots.mjs <專案根目錄> <additions.mjs>...
// additions：export default { file: 'korea', add: { key: { q?, spots: [[名稱, 說明, 英文維基條目]], foods?: [[名稱, 說明]] } } }
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [root, ...files] = process.argv.slice(2);
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cacheFile = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), 'en.cache.json');
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
async function enwiki(titles) {
  const need = titles.filter((t) => !(t in cache));
  for (let i = 0; i < need.length; i += 40) {
    const batch = need.slice(i, i + 40);
    const base = 'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=langlinks%7Ccoordinates&lllang=zh&lllimit=500&colimit=500&coprimary=primary&titles=' + encodeURIComponent(batch.join('|'));
    const hop = {}, pages = {};
    let cont = '';
    for (let g = 0; g < 10; g++) {
      let j;
      for (let a = 0; a < 10; a++) {
        const res = await fetch(base + cont, { headers: UA }).catch(() => null);
        if (res && res.ok) { j = await res.json(); break; }
        const w = res ? (Number(res.headers.get('retry-after')) || 10) : 10;
        console.warn('  等 ' + w + ' 秒…'); await sleep(w * 1000);
      }
      if (!j) throw new Error('enwiki 查詢失敗');
      const q = j.query || {};
      for (const l of [q.normalized, q.redirects]) (l || []).forEach((m) => { hop[m.from] = m.to; });
      (q.pages || []).forEach((p) => {
        const c = pages[p.title] || (pages[p.title] = { missing: !!p.missing });
        if (p.coordinates && p.coordinates[0]) c.at = [+p.coordinates[0].lat.toFixed(4), +p.coordinates[0].lon.toFixed(4)];
        if (p.langlinks && p.langlinks[0]) c.zh = p.langlinks[0].title;
      });
      if (!j.continue) break;
      cont = '&' + new URLSearchParams(j.continue).toString();
      await sleep(300);
    }
    for (const t of batch) { let x = t; for (let n = 0; n < 5 && hop[x]; n++) x = hop[x]; cache[t] = pages[x] || { missing: true }; }
    writeFileSync(cacheFile, JSON.stringify(cache));
    await sleep(500);
  }
}
const lit = (v) => (Array.isArray(v) ? '[' + v.map(lit).join(', ') + ']' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'");
let total = 0, located = 0; const noCoord = [];
for (const f of files) {
  const { file, add } = (await import(pathToFileURL(path.resolve(f)).href)).default;
  await enwiki([...new Set(Object.values(add).flatMap((v) => (v.spots || []).map((s) => s[2]).filter(Boolean)))]);
  const target = path.join(root, 'data', file + '.js');
  let s = readFileSync(target, 'utf8');
  for (const [key, v] of Object.entries(add)) {
    const entries = (v.spots || []).map(([n, d, en]) => {
      total++;
      const c = en ? cache[en] : null;
      if (c && c.at) { located++; return lit([n, d, c.zh || '', c.at]); }
      noCoord.push(key + ' ' + n + (en ? '（' + en + (c && c.missing ? '：沒有這個條目' : '：條目沒座標') + '）' : ''));
      return lit(c && c.zh ? [n, d, c.zh] : [n, d]);
    });
    const foods = (v.foods || []).map(lit);
    const k = s.indexOf("'" + key + "': {");
    if (k < 0) {
      const end = s.lastIndexOf('\n};');
      const block = `  '${key}': {\n` + (v.q ? `    q: ${lit(v.q)},\n` : '') + `    spots: [${entries.join(', ')}],\n    foods: [${foods.join(', ')}]\n  }`;
      s = s.slice(0, end) + (/\{\s*$/.test(s.slice(0, end)) ? '\n' : ',\n') + block + s.slice(end);
      continue;
    }
    const appendTo = (label, items) => {
      if (!items.length) return;
      const a = s.indexOf(label + ': [', k);
      const e = s.indexOf('\n', a);
      let line = s.slice(a, e);
      const comma = line.endsWith(',') ? ',' : '';
      if (comma) line = line.slice(0, -1);
      if (!line.endsWith(']')) throw new Error('格式不符：' + key + ' ' + label);
      const existing = line.slice(0, -1);
      // 同名的不重複加
      const fresh = items.filter((it) => !existing.includes(it.slice(0, it.indexOf(',')) + ','));
      if (!fresh.length) return;
      line = existing + (existing.endsWith('[') ? '' : ', ') + fresh.join(', ') + ']' + comma;
      s = s.slice(0, a) + line + s.slice(e);
    };
    appendTo('spots', entries);
    appendTo('foods', foods);
  }
  writeFileSync(target, s, 'utf8');
  console.log(file + '：已寫入');
}
console.log(`新增 ${total} 個景點，其中 ${located} 個已定位`);
if (noCoord.length) console.log('沒有座標（交給圖釘腳本自行比對）：\n  ' + noCoord.join('\n  '));
