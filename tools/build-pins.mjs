// 由 data/ 內各國資料檔產生地圖圖釘用的靜態資料：
//   data/pins/<國家代碼>.js  各國的圖釘詳細資料（說明、照片、維基摘要），頁面用到那一國時才載入
//   data/index.js            總索引（有哪些國家、各屬於哪一區、範圍與圖釘數），頁面一開始就載入，很小
//   data/index/<分區>.js     分區索引（該區所有圖釘的名稱與座標、城市範圍、美食名稱），地圖移到那一區或搜尋時才載入
// 用法：
//   node tools/build-pins.mjs                全部國家（有快取，只會查新增或改過的部分）
//   node tools/build-pins.mjs fr it          只重跑法國、義大利，其他國家的檔案不動
//   node tools/build-pins.mjs fr --fresh     不用快取，重新向維基百科／OpenStreetMap 查法國的資料
// 作法：
//   1. 向 OpenStreetMap Nominatim 查每個鄉鎮市區的範圍與中心點（每秒一筆）
//   2. 向中文維基百科批次查景點條目的座標、縮圖與開頭摘要；沒座標的再查 Wikidata
//   3. 還是對不到的，用維基站內搜尋，最後用 Nominatim 在該鄉鎮範圍內找同名地點
//   4. 座標必須落在所屬鄉鎮範圍內才採用
//   5. 每個有美食資料的鄉鎮，在鄉鎮中心點放一個美食圖釘
// 所有對外查詢都有快取（tools/api.cache.json），重跑只會查新增的部分。
// 跑完請看 tools/build-pins.report.json 檢查有沒有對錯。
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 比對地名用：把「台」與常見的日文漢字換成繁體字（與 index.html 的 KANJI 對照表相同）
const KANJI = { '台': '臺', '区': '區', '県': '縣', '広': '廣', '浜': '濱', '戸': '戶', '沢': '澤', '児': '兒', '縄': '繩', '徳': '德',
  '軽': '輕', '会': '會', '郷': '鄉', '覇': '霸', '姫': '姬', '豊': '豐', '渋': '澀', '竜': '龍', '関': '關', '国': '國', '条': '條',
  '塩': '鹽', '鉄': '鐵', '彦': '彥', '万': '萬', '内': '內', '栃': '櫪', '静': '靜', '横': '橫', '冨': '富', 'ノ': '之', '鎌': '鐮',
  '気': '氣', '満': '滿', '斉': '齊', '桜': '櫻', '滝': '瀧', '恵': '惠', '険': '險', '蔵': '藏', '歳': '歲' };
const norm = (s) => (s || '').replace(/[\u3000-\u9fff]/g, (ch) => KANJI[ch] || ch);

globalThis.window = {};
// 資料檔 → 國家代碼（Nominatim 查詢用）。要加其他國家就在這裡加一行。
const DATASETS = [['data/taiwan.js', 'CURATED_TW', 'tw'], ['data/japan.js', 'CURATED_JP', 'jp'],
  ['data/korea.js', 'CURATED_KR', 'kr'], ['data/thailand.js', 'CURATED_TH', 'th'], ['data/france.js', 'CURATED_FR', 'fr'], ['data/italy.js', 'CURATED_IT', 'it'],
  ['data/uk.js', 'CURATED_GB', 'gb'], ['data/spain.js', 'CURATED_ES', 'es'], ['data/usa.js', 'CURATED_US', 'us'],
  ['data/cities.js', 'CURATED_HK', 'hk'], ['data/cities.js', 'CURATED_MO', 'mo'], ['data/cities.js', 'CURATED_SG', 'sg'],
  ['data/germany.js', 'CURATED_DE', 'de'], ['data/switzerland.js', 'CURATED_CH', 'ch'], ['data/austria.js', 'CURATED_AT', 'at'], ['data/netherlands.js', 'CURATED_NL', 'nl'], ['data/belgium.js', 'CURATED_BE', 'be'],
  ['data/czechia.js', 'CURATED_CZ', 'cz'], ['data/hungary.js', 'CURATED_HU', 'hu'], ['data/greece.js', 'CURATED_GR', 'gr'], ['data/portugal.js', 'CURATED_PT', 'pt'],
  ['data/iceland.js', 'CURATED_IS', 'is'], ['data/norway.js', 'CURATED_NO', 'no'], ['data/sweden.js', 'CURATED_SE', 'se'], ['data/denmark.js', 'CURATED_DK', 'dk'], ['data/finland.js', 'CURATED_FI', 'fi'],
  ['data/vietnam.js', 'CURATED_VN', 'vn'], ['data/malaysia.js', 'CURATED_MY', 'my'], ['data/indonesia.js', 'CURATED_ID', 'id'], ['data/philippines.js', 'CURATED_PH', 'ph'], ['data/cambodia.js', 'CURATED_KH', 'kh'], ['data/china.js', 'CURATED_CN', 'cn'],
  ['data/australia.js', 'CURATED_AU', 'au'], ['data/newzealand.js', 'CURATED_NZ', 'nz'], ['data/canada.js', 'CURATED_CA', 'ca'],
  ['data/turkey.js', 'CURATED_TR', 'tr'], ['data/egypt.js', 'CURATED_EG', 'eg'],
  ['data/uae.js', 'CURATED_AE', 'ae'], ['data/india.js', 'CURATED_IN', 'in'], ['data/mexico.js', 'CURATED_MX', 'mx'], ['data/peru.js', 'CURATED_PE', 'pe']];
// 索引的分區：[代號, 名稱, [國家代碼...]]。新增國家時要把代碼放進其中一區（或加新的一區）。
// 亞洲的圖釘佔全部的一半，所以再拆成四區，歐洲拆成兩區；一區的檔案超過約 150KB 時可以再拆
const REGIONS = [
  ['tw', '台灣', ['tw']],
  ['japan', '日本', ['jp']],
  ['korea', '韓國', ['kr']],
  ['china', '中國、香港、澳門', ['cn', 'hk', 'mo']],
  ['seasia', '東南亞與南亞', ['th', 'vn', 'my', 'sg', 'id', 'ph', 'kh', 'in']],
  ['euwest', '西歐與南歐', ['fr', 'it', 'gb', 'es', 'pt', 'nl', 'be']],
  ['eucentral', '中歐、北歐與希臘', ['de', 'ch', 'at', 'cz', 'hu', 'gr', 'is', 'no', 'se', 'dk', 'fi']],
  ['americas', '美洲', ['us', 'ca', 'mx', 'pe']],
  ['oceania', '大洋洲', ['au', 'nz']],
  ['mideast', '中東與非洲', ['tr', 'eg', 'ae']],
];
const CURATED = {};
const CC = {};   // key → 國家代碼
for (const [file, name, cc] of DATASETS) {
  await import('file://' + path.join(root, file).replace(/\\/g, '/'));
  for (const [k, v] of Object.entries(window[name] || {})) { CURATED[k] = v; CC[k] = cc; }
}
// 命令列參數：國家代碼（可多個）與 --fresh
const ARGS = process.argv.slice(2);
const FRESH = ARGS.includes('--fresh');
// --no-search：維基全文搜尋只用快取裡已有的結果，不再發新的查詢（被限速時用）
const NOSEARCH = ARGS.includes('--no-search');
const ALL_CC = [...new Set(DATASETS.map((d) => d[2]))];
const ONLY = ARGS.filter((a) => !a.startsWith('--')).map((a) => a.toLowerCase());
const unknown = ONLY.filter((c) => !ALL_CC.includes(c));
if (unknown.length) { console.error('沒有這個國家代碼：' + unknown.join('、') + '；可用的有 ' + ALL_CC.join(' ')); process.exit(1); }
const RUN_CC = ONLY.length ? ONLY : ALL_CC;
{
  const inRegion = REGIONS.flatMap((r) => r[2]);
  const lost = ALL_CC.filter((c) => !inRegion.includes(c)), dup = inRegion.filter((c, i) => inRegion.indexOf(c) !== i || !ALL_CC.includes(c));
  if (lost.length || dup.length) { console.error('REGIONS 分區設定有誤：沒分到區的 ' + (lost.join(' ') || '無') + '；重複或不存在的 ' + (dup.join(' ') || '無')); process.exit(1); }
}
const ALL_CURATED = { ...CURATED };   // 索引要用到全部國家的城市清單與美食名稱
for (const k of Object.keys(CURATED)) if (!RUN_CC.includes(CC[k])) delete CURATED[k];
console.log('處理：' + RUN_CC.join(' ') + (FRESH ? '（不使用快取）' : ''));

const loadCache = (name) => {
  const f = path.join(root, 'tools', name);
  const data = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
  // 一筆一行：git 比對與備份時只會看到有變動的那幾行
  return { data, save: () => writeFileSync(f, '{\n' + Object.entries(data).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}\n') };
};

// 對外請求：有快取就不連線；被限流（429／5xx）會等一下重試
const apiCache = loadCache('api.cache.json');
let apiDirty = 0;
const NO_RAW = /action=wbgetentities|prop=coordinates/;
const fetched = new Set();   // --fresh 時，這次已經重新查過的網址
async function api(url) {
  if (apiCache.data[url] && !(FRESH && !fetched.has(url))) return apiCache.data[url];
  if (NOSEARCH && url.includes('list=search')) return {};
  for (let attempt = 0; attempt < 6; attempt++) {
    let res;
    try { res = await fetch(url, { headers: UA }); }
    catch (e) { console.warn('連線失敗，10 秒後重試'); apiCache.save(); await sleep(10000); continue; }
    if (res.ok) {
      const j = await res.json();
      // Wikidata 與條目批次查詢的回應很大，而且結果會整理進 wiki.cache.json，這裡不留原始回應
      if (!NO_RAW.test(url)) apiCache.data[url] = j;
      fetched.add(url);
      if (++apiDirty % 20 === 0) apiCache.save();
      // 維基：沒附聯絡方式的程式每分鐘限 10 次；Nominatim 每秒 1 次
      await sleep(/wikipedia\.org|wikidata\.org/.test(url) ? 6600 : 1100);
      return j;
    }
    if (res.status !== 429 && res.status < 500) throw new Error(res.status + ' ' + url.slice(0, 120));
    const wait = (Number(res.headers.get('retry-after')) || 5 * (attempt + 1)) * 1000;
    console.warn(`HTTP ${res.status}，${wait / 1000} 秒後重試`);
    await sleep(wait);
  }
  throw new Error('重試多次仍失敗：' + url.slice(0, 120));
}

// 香港、澳門在 Nominatim 裡的國家代碼是 cn
const ccq = (key) => ({ hk: 'cn', mo: 'cn' })[CC[key]] || CC[key];

// ---- 1) 鄉鎮範圍與中心點 ----
// 日本的鄉鎮名稱用日文比對（資料檔的 key 是日文寫法）
const nomi = (key, forTown) => 'https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language='
  + (forTown && CC[key] === 'jp' ? 'ja' : 'zh-TW') + '&countrycodes=' + ccq(key);
const towns = {};   // key → { bb:[s,n,w,e], c:[lat,lon] }
for (const key of Object.keys(CURATED)) {
  const [county, town] = norm(key).split('/');
  let hit;
  if (CURATED[key].q) {
    // 以城市為單位的國家：用資料檔寫的英文名稱查，取第一個行政區或聚落
    const list = await api('https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=en&limit=5&countrycodes=' + ccq(key)
      + '&q=' + encodeURIComponent(CURATED[key].q));
    hit = list.find((x) => x.category === 'boundary' || x.category === 'place' || x.type === 'nature_reserve');
  } else if (CC[key] === 'tw') {
    const list = await api(nomi(key, true) + '&limit=5&q=' + encodeURIComponent(county + town));
    hit = list.find((x) => norm(x.name) === town && norm(x.display_name).includes(county));
  } else {
    // 日本：用原本的日文寫法查；只收行政區（排除同名的學校、店家），地址裡的都道府縣有時會省略「都／県」
    const [c0, t0] = key.split('/');
    const list = await api(nomi(key, true) + '&limit=10&q=' + encodeURIComponent(t0 + ' ' + c0));
    const short = county.replace(/[都府縣]$/, '');
    const ok = (x) => (x.category === 'boundary' || x.category === 'place') && norm(x.name) === town && norm(x.display_name).includes(short);
    hit = list.find(ok);
    // 有些市町用「名稱 縣名」查到的全是店家，改用名稱單獨再查一次
    if (!hit) hit = (await api(nomi(key, true) + '&limit=10&q=' + encodeURIComponent(t0))).find(ok);
    // 還是沒有：限定只找聚落／行政區；地址沒寫縣名時，同名的只有一個才採用
    if (!hit) {
      const only = (await api(nomi(key, true) + '&limit=10&featureType=settlement&q=' + encodeURIComponent(t0 + ' ' + c0)))
        .filter((x) => norm(x.name) === town);
      hit = only.find(ok) || (only.length === 1 ? only[0] : undefined);
    }
    // 地圖資料的地址漏了縣名、或名稱用字不同（檮原町、沖縄）：單用名稱查，行政區只有一個時採用
    if (!hit) {
      const solo = (await api(nomi(key, true) + '&limit=10&q=' + encodeURIComponent(t0))).filter((x) => x.category === 'boundary' && x.type === 'administrative');
      if (solo.length === 1) hit = solo[0];
    }
  }
  if (hit) towns[key] = { bb: hit.boundingbox.map(Number), c: [Number(hit.lat), Number(hit.lon)], osm: hit.osm_type + hit.osm_id, found: hit.display_name };
  else console.warn('找不到鄉鎮範圍：', key);
}

// ---- 2) 維基百科／Wikidata：座標、縮圖、摘要 ----
const WIKI = 'https://zh.wikipedia.org/w/api.php?format=json&formatversion=2';
const brief = (text) => {
  const t = (text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= 170) return t;
  const cut = t.slice(0, 170);
  const end = cut.lastIndexOf('。');
  return end >= 60 ? cut.slice(0, end + 1) : cut + '…';
};

// 條目快取（tools/wiki.cache.json）：條目名稱 → 資料，null 表示沒有這個條目。
// 以名稱為單位，所以某個城市多加一個景點時，只會查那一個新名稱
const wikiCache = loadCache('wiki.cache.json');
const LOOKUP = WIKI + '&action=query&redirects=1&converttitles=1&variant=zh-tw'
  + '&prop=coordinates%7Cpageimages%7Cpageprops%7Cextracts&exintro=1&explaintext=1&exlimit=max'
  + '&ppprop=wikibase_item&piprop=thumbnail&pithumbsize=400&colimit=max&pilimit=max&titles=';
// 把一批名稱的查詢結果（可能分好幾頁）整理成「輸入名稱 → 條目」
function parseBatch(batch, responses) {
  const hop = {}, pages = {}, out = {};
  for (const j of responses) {
    const q = j.query || {};
    for (const list of [q.normalized, q.converted, q.redirects]) (list || []).forEach((m) => { hop[m.from] = m.to; });
    (q.pages || []).forEach((p) => {
      const cur = pages[p.title] || (pages[p.title] = { title: p.title, coords: [], missing: !!p.missing });
      if (p.coordinates) p.coordinates.forEach((c) => cur.coords.push([c.lat, c.lon]));
      if (p.thumbnail) cur.thumb = p.thumbnail.source;
      if (p.extract) cur.extract = brief(p.extract);
      if (p.pageprops && p.pageprops.wikibase_item) cur.qid = p.pageprops.wikibase_item;
    });
  }
  for (const name of batch) {
    let t = name;
    for (let n = 0; n < 5 && hop[t]; n++) t = hop[t];
    if (pages[t] && !pages[t].missing) out[name] = pages[t];
  }
  return out;
}
// 第一次使用：把舊快取（以整批網址為單位）裡查過的條目搬過來，不必重查
if (!Object.keys(wikiCache.data).length) {
  const groups = {};
  for (const url of Object.keys(apiCache.data)) {
    if (!url.startsWith(LOOKUP)) continue;
    const titles = url.slice(LOOKUP.length).split('&')[0];
    (groups[titles] || (groups[titles] = [])).push(apiCache.data[url]);
  }
  for (const [titles, responses] of Object.entries(groups)) {
    const batch = decodeURIComponent(titles).split('|');
    const out = parseBatch(batch, responses);
    for (const name of batch) if (!(name in wikiCache.data)) wikiCache.data[name] = out[name] || null;
  }
  console.log('條目快取：從舊快取搬入 ' + Object.keys(wikiCache.data).length + ' 個名稱');
  wikiCache.save();
}
const looked = new Set();   // --fresh 時，這次已經重查過的名稱
// 查一批條目：回傳「輸入名稱 → { title, coords:[[lat,lon]...], thumb, qid, extract }」
async function lookup(names) {
  const need = [...new Set(names)].filter((n) => !(n in wikiCache.data) || (FRESH && !looked.has(n)));
  for (let i = 0; i < need.length; i += 20) {
    const batch = need.slice(i, i + 20);
    const base = LOOKUP + encodeURIComponent(batch.join('|'));
    const responses = [];
    let cont = '';
    for (let guard = 0; guard < 12; guard++) { // 結果會分頁，要一路接續讀完
      const j = await api(base + cont);
      responses.push(j);
      if (!j.continue) break;
      cont = '&' + new URLSearchParams(j.continue).toString();
    }
    const out = parseBatch(batch, responses);
    for (const name of batch) { wikiCache.data[name] = out[name] || null; looked.add(name); }
    wikiCache.save();
    console.log(`  維基百科：已查 ${Math.min(i + 20, need.length)}／${need.length} 個新名稱`);
  }
  // 條目本身沒座標的，改查 Wikidata 的座標（P625）
  const found = [...new Set(names)].map((n) => wikiCache.data[n]).filter(Boolean);
  const qids = [...new Set(found.filter((p) => p.qid && !p.wdDone).map((p) => p.qid))];
  for (let i = 0; i < qids.length; i += 50) {
    const ids = qids.slice(i, i + 50);
    const j = await api('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=' + ids.join('|'));
    const wd = {};
    for (const [id, e] of Object.entries(j.entities || {})) {
      const c = e.claims && e.claims.P625 && e.claims.P625[0] && e.claims.P625[0].mainsnak.datavalue;
      if (c) wd[id] = [c.value.latitude, c.value.longitude];
    }
    for (const p of Object.values(wikiCache.data)) if (p && ids.includes(p.qid) && !p.wdDone) { if (wd[p.qid]) p.coords.push(wd[p.qid]); p.wdDone = true; }
    wikiCache.save();
  }
  return Object.fromEntries([...new Set(names)].filter((n) => wikiCache.data[n]).map((n) => [n, wikiCache.data[n]]));
}

const PAD = 0.03; // 範圍外擴約 3 公里，容許景點在邊界上
const inTown = (key, c, pad = PAD) => {
  const bb = towns[key] && towns[key].bb;
  return bb && c[0] >= bb[0] - pad && c[0] <= bb[1] + pad && c[1] >= bb[2] - pad && c[1] <= bb[3] + pad;
};
const pick = (key, page) => page && page.coords.find((c) => inTown(key, c));

const spots = [];
for (const [key, v] of Object.entries(CURATED)) {
  // 第四欄 at：人工指定的 [緯度, 經度]；有指定時只在第三欄有寫條目名稱的情況下才連到維基
  // 第五欄 img：沒有中文條目時用的照片網址（維基共享資源）
  v.spots.forEach(([name, desc, wiki, at, img], i) => spots.push({ key, name, desc, rank: i, q: wiki || name, at, hasWiki: !!wiki, img }));
}

// 2a) 直接用景點名稱當條目名稱
// 名稱剛好是別的東西的條目（多半是消歧義頁或同名異地），不可直接採用
const DENY_DIRECT = new Set(['屏東縣/恆春鎮 貓鼻頭', '屏東縣/恆春鎮 社頂自然公園']);   // 這兩個會被導向「墾丁國家公園」條目
const far = [];   // 人工指定的座標離所屬城市範圍超過約 30 公里：可能是對錯條目
const direct = await lookup(spots.map((s) => s.q));
for (const s of spots) {
  if (s.at) { s.coord = s.at; if (s.hasWiki && direct[s.q]) s.page = direct[s.q]; if (towns[s.key] && !inTown(s.key, s.at, 0.3)) far.push(s.key + ' ' + s.name); continue; }
  if (DENY_DIRECT.has(s.key + ' ' + s.name)) continue;
  const c = pick(s.key, direct[s.q]);
  if (c) { s.page = direct[s.q]; s.coord = c; }
}

// 2b) 對不到的改用站內搜尋；結果必須是「名稱有重疊、不是行政區、座標在該鄉鎮內」才採用
const ADMIN = /[縣市區鄉鎮里村]$/;
// 搜尋對到、但其實是「附近的另一個東西」的條目：人工檢查後排除
const DENY = new Set(['草悟道文創旅館', '臺中市立梨山國民中小學', '鹿港天后宮', '國立虎尾科技大學', '白河台灣電影文化城',
  '菁寮聖十字架堂', '旗津輪渡站', '屏東縣民公園', '霧台谷川大橋', '外澳車站', '新城社', '龍田崑慈堂', '山水上帝廟',
  '二崁二興宮', '花宅五府千歲廟', '馬祖境天后宮',
  '平溪線', '三峽老街', '新竹市立香山高級中學', '湖口車站', '國立臺灣美術館', '東勢車站', '鹿港玉渠宮', '日月潭',
  '國立虎尾高級中學', '台南鹽田太陽光電場', '美濃廣善堂', '臺灣糖業鐵路', '墾丁國家公園', '林投鳳凰殿', '湖西菓葉灰窯', '臺陽礦業公司平溪招待所',
  '富士山', '岡山城', '平和公園停留場',
  // 搜尋對到的是「城市本身」或別的東西
  '清邁', '芭達雅', '尼斯', '斯特拉斯堡', '巴勒莫', '镜浦台站', '鏡浦臺站', '卡尔卡松', '卡爾卡松']);
const share2 = (a, b) => { for (let i = 0; i + 2 <= a.length; i++) if (b.includes(a.slice(i, i + 2))) return true; return false; };
const cand = {};
for (const s of spots.filter((x) => !x.coord)) {
  const town = norm(s.key).split('/')[1];
  const j = await api(WIKI + '&action=query&list=search&srlimit=3&srsearch=' + encodeURIComponent(s.name + ' ' + town));
  const usable = (t) => !ADMIN.test(t.replace(/\s*\(.*\)$/, '')) && !DENY.has(t) && share2(norm(s.name), norm(t));
  s.cands = ((j.query && j.query.search) || []).map((r) => r.title).filter(usable);
  if (!s.cands.length && CURATED[s.key].q) {
    const j2 = await api(WIKI + '&action=query&list=search&srlimit=5&srsearch=' + encodeURIComponent(s.q));
    s.cands = ((j2.query && j2.query.search) || []).map((r) => r.title).filter(usable);
  }
  s.cands.forEach((t) => { cand[t] = 1; });
}
const searched = await lookup(Object.keys(cand));
for (const s of spots.filter((x) => !x.coord)) {
  for (const t of s.cands || []) {
    const c = pick(s.key, searched[t]);
    if (c) { s.page = searched[t]; s.coord = c; s.viaSearch = true; break; }
  }
}

// 2c) 維基沒有的（老街、步道、觀景點…），在該鄉鎮範圍內用 OpenStreetMap 找同名地點；這類圖釘沒有照片與摘要
// OSM 對到錯的東西時加進來（格式：'縣市/鄉鎮 景點名'）
const DENY_OSM = new Set([]);
for (const s of spots.filter((x) => !x.coord)) {
  if (!towns[s.key] || DENY_OSM.has(s.key + ' ' + s.name)) continue;
  const [so, no, we, ea] = towns[s.key].bb;
  const list = await api(nomi(s.key) + `&limit=5&bounded=1&viewbox=${we - PAD},${no + PAD},${ea + PAD},${so - PAD}&q=` + encodeURIComponent(s.name));
  const full = norm(s.name);
  // 名稱要幾乎一樣（互相包含），避免對到名字只像一半的店家
  const hit = list.find((x) => { const n = norm(x.name); return n && (n.includes(full) || (n.length >= 3 && full.includes(n))); });
  if (hit) { s.coord = [Number(hit.lat), Number(hit.lon)]; s.viaOsm = hit.name + '（' + (hit.type || hit.category) + '）'; }
}

// ---- 3) 輸出 ----
const pins = [];
const report = { viaSearch: [], viaOsm: [], dropped: [] };
for (const s of spots) {
  if (!s.coord) { report.dropped.push(s.key + ' ' + s.name); continue; }
  if (s.viaSearch) report.viaSearch.push(`${s.key} ${s.name} → ${s.page.title}`);
  if (s.viaOsm) report.viaOsm.push(`${s.key} ${s.name} → ${s.viaOsm}`);
  // 說明文字不放進來：頁面從各國資料檔（data/<國家>.js）取，避免同一段字存兩份
  const pin = { n: s.name, town: s.key, rank: s.rank, lng: +s.coord[1].toFixed(5), lat: +s.coord[0].toFixed(5) };
  if (s.page) {
    pin.wiki = s.page.title;
    if (s.page.thumb) pin.img = s.page.thumb.replace(/\?utm_[^?]*$/, '');   // 去掉維基附的追蹤參數
    // 靠搜尋對到的條目主題可能和景點不完全相同，摘要就不放進卡片
    if (s.page.extract && !s.viaSearch) pin.x = s.page.extract;
  }
  if (!pin.img && s.img) pin.img = s.img.replace(/\?utm_[^?]*$/, '');
  pins.push(pin);
}

// 美食圖釘：每個有美食的鄉鎮一個，放在鄉鎮中心；名稱太短或太通用時前面加上地名
const BIG_CITY_DISTRICT = /^(中正|萬華|大同|信義|大安|松山|中山|仁愛|北|東|西|中|南|中西|新興|鹽埕|苓雅|三民|前鎮|鼓山)$/;
const shortName = (s) => s.replace(/[縣県都府市區区鄉鎮町村]$/, '');
const NO_PREFIX = new Set(['福隆便當']);   // 名稱本身已帶地名的不用再加
const foodPins = [];
const firstPin = {};
for (const p of pins) if (!firstPin[p.town]) firstPin[p.town] = p;
for (const [key, v] of Object.entries(CURATED)) {
  if (!v.foods.length || !towns[key]) continue;
  const [county, town] = key.split('/');
  let place = v.q ? town : norm(shortName(town));
  if (BIG_CITY_DISTRICT.test(place) || county === '東京都') place = norm(shortName(county));
  const first = v.foods[0][0];
  const label = first.length <= 4 && !NO_PREFIX.has(first) && !norm(first).includes(norm(place)) ? place + first : first;
  let [lat, lng] = towns[key].c;
  // 範圍是整個府／道時，中心點常在山裡：改放在第一個景點旁邊
  if (v.q && /Province|-do$/.test(v.q) && firstPin[key]) { lat = firstPin[key].lat + 0.012; lng = firstPin[key].lng + 0.012; }
  foodPins.push({ n: CC[key] === 'jp' ? label.replace(/臺/g, '台') : label, town: key, lng: +lng.toFixed(5), lat: +lat.toFixed(5) });
}

apiCache.save();

// ---- 4) 各國詳細檔 data/pins/<cc>.js ----
// 不縮排、一個圖釘一行：檔案小，git 比對時也只會看到有變動的那幾行
const rows = (a) => '[\n' + a.map((x) => JSON.stringify(x)).join(',\n') + '\n]';
const compact = (d) => '{\n"pins": ' + rows(d.pins) + ',\n"foods": ' + rows(d.foods) + ',\n"towns": ' + JSON.stringify(d.towns) + '\n}';
mkdirSync(path.join(root, 'data/pins'), { recursive: true });
for (const cc of RUN_CC) {
  const mine = (x) => CC[x.town] === cc;
  const data = {
    pins: pins.filter(mine),
    foods: foodPins.filter(mine),
    // 以城市為單位的國家：頁面用 OpenStreetMap 編號與範圍判斷「點到的地方屬於哪個城市」
    towns: Object.fromEntries(Object.entries(towns).filter(([k]) => CC[k] === cc && CURATED[k].q).map(([k, t]) => [k, { osm: t.osm, bb: t.bb }])),
  };
  writeFileSync(path.join(root, 'data/pins', cc + '.js'),
    '/* 由 tools/build-pins.mjs 自動產生，請勿手動編輯；要增減圖釘請改 data/ 內各國資料檔後重跑腳本 */\n'
    + '(window.TT_PINS = window.TT_PINS || {}).' + cc + ' = ' + compact(data) + ';\n', 'utf8');
}

// ---- 5) 索引：讀回所有國家的詳細檔來組（沒重跑的國家沿用原本的檔） ----
//   data/index.js          總索引：各國屬於哪一區、範圍、圖釘數
//   data/index/<分區>.js   分區索引：城市清單、圖釘與美食圖釘的名稱與座標
window.TT_PINS = {};
for (const cc of ALL_CC) {
  const f = path.join(root, 'data/pins', cc + '.js');
  if (existsSync(f)) await import('file://' + f.replace(/\\/g, '/') + '?t=' + Date.now());
  else console.warn('還沒有 data/pins/' + cc + '.js，請先跑一次：node tools/build-pins.mjs ' + cc);
}
// v：版本號，頁面載入其他檔案時帶在網址後面，重跑後瀏覽器就不會用到舊的快取
const index = { v: Date.now().toString(36), regions: {}, countries: {} };
const total = { pins: 0, foods: 0 };
const sizes = [];
mkdirSync(path.join(root, 'data/index'), { recursive: true });
for (const [id, label, ccs] of REGIONS) {
  const townKeys = Object.keys(ALL_CURATED).filter((k) => ccs.includes(CC[k]));
  const townNo = Object.fromEntries(townKeys.map((k, i) => [k, i]));
  // 圖釘依 countries 的順序排：頁面靠「這一國從第幾個開始、共幾個」對回各國的詳細檔
  const region = { countries: {}, towns: {}, pins: [], foods: [] };
  for (const k of townKeys) {
    const cc = CC[k], info = ((window.TT_PINS[cc] || {}).towns || {})[k];
    const t = region.towns[k] = { c: cc };
    if (ALL_CURATED[k].q) t.q = ALL_CURATED[k].q;
    if (info) { t.osm = info.osm; t.bb = info.bb; }
    if (ALL_CURATED[k].foods.length) t.f = ALL_CURATED[k].foods.map((x) => x[0]);
  }
  for (const cc of ccs) {
    const d = window.TT_PINS[cc] || { pins: [], foods: [], towns: {} };
    region.countries[cc] = { n: d.pins.length, fn: d.foods.length };
    for (const p of d.pins) region.pins.push([p.n, townNo[p.town], p.rank, p.lng, p.lat]);
    for (const p of d.foods) region.foods.push([p.n, townNo[p.town], p.lng, p.lat]);
    // 這一國的範圍 [南, 北, 西, 東]：頁面用來判斷「畫面移到哪裡要載入哪一區」
    const bb = [90, -90, 180, -180];
    const grow = (lat, lng) => { bb[0] = Math.min(bb[0], lat); bb[1] = Math.max(bb[1], lat); bb[2] = Math.min(bb[2], lng); bb[3] = Math.max(bb[3], lng); };
    for (const p of [...d.pins, ...d.foods]) grow(p.lat, p.lng);
    for (const t of Object.values(d.towns || {})) { grow(t.bb[0], t.bb[2]); grow(t.bb[1], t.bb[3]); }
    // 同一個資料檔可能放好幾個國家（香港、澳門、新加坡）；頁面依這裡的檔名載入
    index.countries[cc] = { r: id, file: DATASETS.find((x) => x[2] === cc)[0].replace('data/', ''), n: d.pins.length, fn: d.foods.length,
      bb: bb[0] > bb[1] ? null : bb.map((x) => +x.toFixed(2)) };
  }
  index.regions[id] = { name: label, cc: ccs };
  total.pins += region.pins.length; total.foods += region.foods.length;
  const text = '/* 由 tools/build-pins.mjs 自動產生，請勿手動編輯 */\n(window.TT_REGION = window.TT_REGION || {}).' + id + ' = ' + JSON.stringify(region) + ';\n';
  writeFileSync(path.join(root, 'data/index', id + '.js'), text, 'utf8');
  sizes.push(label + ' ' + Math.round(Buffer.byteLength(text) / 1024) + 'KB');
}
{
  const text = '/* 由 tools/build-pins.mjs 自動產生，請勿手動編輯 */\nwindow.TT_INDEX = ' + JSON.stringify(index) + ';\n';
  writeFileSync(path.join(root, 'data/index.js'), text, 'utf8');
  sizes.unshift('總索引 ' + Math.round(Buffer.byteLength(text) / 1024) + 'KB');
}
// index.html 裡索引檔的版本號也一起換掉
const htmlFile = path.join(root, 'index.html');
writeFileSync(htmlFile, readFileSync(htmlFile, 'utf8').replace(/data\/index\.js\?v=\w+/, 'data/index.js?v=' + index.v), 'utf8');

// ---- 6) 檢查用報告：只更新這次有跑的國家 ----
const reportFile = path.join(root, 'tools', 'build-pins.report.json');
let all = {};
try { const old = JSON.parse(readFileSync(reportFile, 'utf8')); if (old.byCountry) all = old.byCountry; } catch (e) { /* 沒有舊報告 */ }
for (const cc of RUN_CC) {
  const of = (list) => list.filter((x) => CC[x.split(' ')[0]] === cc);
  all[cc] = { viaSearch: of(report.viaSearch), viaOsm: of(report.viaOsm), dropped: of(report.dropped), far: of(far),
    towns: Object.fromEntries(Object.entries(towns).filter(([k]) => CC[k] === cc && CURATED[k].q).map(([k, t]) => [k, t.found])),
    bb: Object.fromEntries(Object.entries(towns).filter(([k]) => CC[k] === cc).map(([k, t]) => [k, t.bb])) };
}
writeFileSync(reportFile, JSON.stringify({ byCountry: all }, null, 1), 'utf8');
console.log(`景點 ${spots.length} 個 → 圖釘 ${pins.length} 個（搜尋對到 ${report.viaSearch.length}、OSM 對到 ${report.viaOsm.length}）；對不到 ${report.dropped.length} 個；美食圖釘 ${foodPins.length} 個`);
if (far.length) console.log('座標離所屬城市很遠（請檢查）：' + far.join('、'));
console.log(`索引：共 ${total.pins} 個景點圖釘、${total.foods} 個美食圖釘、${ALL_CC.length} 個國家／城市`);
console.log('檔案大小：' + sizes.join('、'));
