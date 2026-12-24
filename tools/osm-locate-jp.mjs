// 用法：node tools/osm-locate-jp.mjs [筆數上限]
// 日本還沒定位的景點：把中文名稱轉成日文寫法，到 OpenStreetMap（Nominatim）查位置。
// 結果寫到 tools/osm-jp.json（「縣/市 景點名」→ { lat, lon, name, type, qid } 或 null），可中斷後接續。
import fs from 'node:fs';
const UA = { 'User-Agent': 'TravelTheWorldPrototype/0.1 (static pin builder)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = 'tools/osm-jp.json';
const done = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};

// 繁體字 → 日本漢字（成對排列）
const PAIRS = '國国會会學学縣県區区澤沢濱浜瀧滝寶宝寬寛廣広德徳惠恵榮栄櫻桜氣気灣湾圓円圖図團団壽寿寫写將将專専對対嶽岳彌弥戀恋應応戶戸數数樓楼樂楽權権歐欧歷歴殘残澀渋溫温滿満潛潜燈灯爐炉獨独獵猟獸獣畫画當当發発盡尽禪禅禮礼稱称穩穏經経絲糸綠緑總総繩縄繪絵續続藏蔵藝芸藥薬蘆芦蟲虫蠶蚕觀観覺覚譯訳讀読變変豐豊鐵鉄鑛鉱關関險険隨随雜雑靈霊靜静顯顕驛駅驗験髮髪鷄鶏鹽塩麥麦黃黄黑黒點点黨党齋斎龜亀處処號号萬万與与兩両佛仏傳伝價価兒児內内劍剣勞労勳勲參参嚴厳單単壯壮奧奥姬姫實実屆届帶帯廳庁彈弾從従惡悪懷懐戰戦擴拡攝摂舊旧晝昼曉暁條条棧桟樣様橫横歸帰步歩齒歯淨浄濟済瀨瀬燒焼營営獻献產産疊畳祕秘穗穂纖繊聲声聽聴臟臓臺台莊荘螢蛍衞衛裝装覽覧證証譽誉賣売贊賛轉転輕軽辨弁辯弁邊辺醫医釋釈錄録鎭鎮鑄鋳閱閲陷陥隱隠雙双飮飲餘余驅駆體体麵麺齊斉淺浅淸清濕湿來来壘塁亂乱亞亜假仮僞偽勸勧卷巻圍囲壞壊壤壌孃嬢寢寝屬属峽峡巢巣廢廃徵徴恆恒悅悦惱悩愼慎拂払拔抜搖揺擊撃擧挙曆暦查査樞枢檢検殼殻沒没涉渉淚涙渴渇溪渓滯滞爭争狀状狹狭獎奨瓣弁硏研祿禄稻稲窗窓竝並粹粋絕絶緖緒縱縦繫繋缺欠脫脱腦脳舖舗艷艶莖茎薰薫藪薮虛虚蠟蝋蠻蛮謠謡豫予踐践遞逓遲遅鄕郷醉酔釀醸銳鋭錢銭鍊錬隸隷霸覇顏顔飜翻驒騨鷗鴎麴麹鎮鎮衛衛眞真歲歳氷氷冰氷鄉郷畝畝贈贈祐祐館館龍龍';
const MAP = {}; for (let i = 0; i + 1 < PAIRS.length; i += 2) MAP[PAIRS[i]] = PAIRS[i + 1];
const kanji = (s) => [...s].map((c) => MAP[c] || c).join('');
// 詞彙替換（中文說法 → 日文說法），由長到短
const WORDS = [['滑雪場', 'スキー場'], ['度假村', 'リゾート'], ['空中纜車', 'ロープウェイ'], ['纜車', 'ロープウェイ'], ['紀念', '記念'], ['梯田', '棚田'], ['海灘', 'ビーチ'],
  ['機場', '空港'], ['水庫', 'ダム'], ['燈塔', '灯台'], ['車站', '駅'], ['教堂', '教会'], ['暢貨中心', 'アウトレット'], ['購物中心', 'ショッピングセンター'], ['中心', 'センター'],
  ['樂園', 'ランド'], ['酒莊', 'ワイナリー'], ['蒸餾所', '蒸溜所'], ['老街', ''], ['街道', '街並み'], ['花園', 'ガーデン'], ['塔', 'タワー'], ['濕原', '湿原'], ['溫泉', '温泉']];
function variants(name) {
  const v = new Set();
  const add = (s) => { s = s.trim(); if (s.length >= 2) v.add(s); };
  const k = kanji(name);
  if (/瀑布$/.test(name)) { const b = kanji(name.replace(/瀑布$/, '')); add(b + 'の滝'); add(b + '滝'); add(b + '大滝'); return [...v].slice(0, 3); }
  add(k);                                               // 只換字
  let w = name; for (const [a, b] of WORDS) if (a !== '塔' && a !== '中心') w = w.split(a).join(b);
  add(kanji(w));                                        // 換字＋換詞
  if (name.includes('之')) add(kanji(w).split('之').join('の'));
  let w2 = name; for (const [a, b] of WORDS) w2 = w2.split(a).join(b);
  add(kanji(w2));
  return [...v].slice(0, 3);
}
const strip = (s) => (s || '').replace(/[\s　の之ノヶケ・･\-－ー()（）]/g, '').toLowerCase();
const BAD = new Set(['station', 'train_station', 'platform', 'stop', 'bus_stop', 'halt', 'school', 'kindergarten', 'college', 'university', 'administrative', 'post_office', 'bank', 'parking', 'convenience', 'restaurant', 'cafe', 'hotel', 'fuel', 'traffic_signals', 'motorway_junction']);
function match(q, x) {
  if (BAD.has(x.type)) return false;
  const a = strip(q), b = strip(x.name);
  if (!b) return false;
  if (b.includes(a)) return true;
  if (b.length >= 3 && a.includes(b)) return true;
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  return p >= 3 && p >= Math.min(a.length, b.length) - 2;
}
async function search(q) {
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&extratags=1&accept-language=ja&countrycodes=jp&q=' + encodeURIComponent(q);
  for (let a = 0; a < 4; a++) {
    const r = await fetch(url, { headers: UA }).catch(() => null);
    if (r && r.ok) { const j = await r.json(); await sleep(1100); return j; }
    console.log('  HTTP ' + (r && r.status) + '，30 秒後重試'); await sleep(30000);
  }
  return [];
}

const { C } = JSON.parse(fs.readFileSync(process.env.TEMP + '/jp-unlocated.json', 'utf8'));
const LIMIT = +process.argv[2] || C.length;
let n = 0, hit = 0;
for (const [key, name] of C) {
  const id = key + ' ' + name;
  if (id in done) { if (done[id]) hit++; continue; }
  if (n >= LIMIT) break;
  n++;
  const [pref, town] = key.split('/'); const p0 = pref.replace(/[都府県]$/, '');
  let found = null;
  for (const q of variants(name)) {
    for (const scope of [town, pref]) {
      const list = await search(q + ' ' + scope);
      const inTown = list.filter((x) => x.display_name.includes(town) && match(q, x));
      const inPref = list.filter((x) => x.display_name.includes(p0) && match(q, x));
      const x = inTown[0] || (scope === pref ? inPref[0] : null);
      if (x) { found = { lat: +(+x.lat).toFixed(5), lon: +(+x.lon).toFixed(5), name: x.name, type: x.type, q, inTown: inTown.length > 0, qid: (x.extratags && x.extratags.wikidata) || '' }; break; }
    }
    if (found) break;
  }
  done[id] = found;
  if (found) hit++;
  console.log(id + ' → ' + (found ? found.name + '（' + found.type + (found.inTown ? '' : '，不在該市') + '）' + found.qid : '無'));
  if (n % 20 === 0) fs.writeFileSync(OUT, JSON.stringify(done));
}
fs.writeFileSync(OUT, JSON.stringify(done));
console.log(`本次查 ${n} 筆；累計找到 ${hit}／${Object.keys(done).length}`);
