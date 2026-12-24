// 試跑：日本還沒定位的景點，用 Wikidata 名稱搜尋看命中率與限速
import fs from 'node:fs';
const UA={'User-Agent':'TravelTheWorldPrototype/0.1 (static pin builder)'};
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const w={};new Function('window',fs.readFileSync('data/japan.js','utf8'))(w);const d=w.CURATED_JP;
const wc=JSON.parse(fs.readFileSync('tools/wiki.cache.json','utf8'));const W=wc.data||wc;
const A=[],B=[],C=[];
for(const k in d)for(const s of d[k].spots){const p=W[s[2]||s[0]];const hasPage=p&&p.coords&&p.coords.length;
  if(hasPage||(p&&s[3]))A.push([k,s[0]]);else if(s[3])B.push([k,s[0]]);else C.push([k,s[0]]);}
console.log('有中文條目',A.length,'只有座標',B.length,'未定位',C.length);
fs.writeFileSync(process.env.TEMP+'/jp-unlocated.json',JSON.stringify({B,C}));
const N=+process.argv[2]||50;const step=Math.floor(C.length/N);const sample=Array.from({length:N},(_,i)=>C[i*step]);
let limited=0,hit=0,zh=0,img=0,coord=0;const t0=Date.now();const rows=[];
async function get(url){for(let a=0;a<5;a++){const r=await fetch(url,{headers:UA}).catch(()=>null);if(r&&r.ok)return r.json();limited++;const wt=r?(Number(r.headers.get('retry-after'))||10):10;console.log('  HTTP',r&&r.status,'等',wt);await sleep(wt*1000);}return null;}
const ids={};
for(const [k,n] of sample){
  let res=null;
  for(const lang of ['zh-tw','ja']){const j=await get('https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=3&uselang=zh-tw&language='+lang+'&search='+encodeURIComponent(n));await sleep(300);
    if(j&&j.search&&j.search.length){res=j.search;break;}}
  if(res){ids[k+' '+n]=res.map(x=>x.id);} else rows.push(k+' '+n+' → 無');
}
const all=[...new Set(Object.values(ids).flat())];const E={};
for(let i=0;i<all.length;i+=50){const j=await get('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims%7Csitelinks%7Clabels%7Cdescriptions&languages=zh-tw%7Czh%7Cja&sitefilter=zhwiki%7Cjawiki&ids='+all.slice(i,i+50).join('%7C'));if(j)Object.assign(E,j.entities);await sleep(300);}
for(const key in ids){let best=null;for(const id of ids[key]){const e=E[id];if(!e)continue;const c=e.claims&&e.claims.P625&&e.claims.P625[0].mainsnak.datavalue;if(!c)continue;const {latitude:la,longitude:lo}=c.value;if(la<24||la>46||lo<122||lo>154)continue;best={id,la,lo,img:!!(e.claims.P18),zh:e.sitelinks&&e.sitelinks.zhwiki&&e.sitelinks.zhwiki.title,ja:e.sitelinks&&e.sitelinks.jawiki&&e.sitelinks.jawiki.title,lab:(e.labels.ja||e.labels['zh-tw']||e.labels.zh||{}).value};break;}
  if(best){hit++;coord++;if(best.zh)zh++;if(best.img)img++;rows.push(key+' → '+best.id+' '+best.lab+' ['+best.la.toFixed(3)+','+best.lo.toFixed(3)+']'+(best.zh?' zh:'+best.zh:'')+(best.ja?' ja:'+best.ja:'')+(best.img?' 圖':''));}
  else rows.push(key+' → 有候選但無日本座標');}
console.log(rows.join('\n'));
console.log({試跑:N,命中有座標:hit,有中文條目:zh,有照片:img,被限速次數:limited,秒:Math.round((Date.now()-t0)/1000)});
