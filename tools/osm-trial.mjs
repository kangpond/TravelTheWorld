// 試跑：日本還沒定位的景點，用 OpenStreetMap 查位置，並看有多少帶 Wikidata 編號
import fs from 'node:fs';
const UA={'User-Agent':'TravelTheWorldPrototype/0.1 (static pin builder)'};
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const {C}=JSON.parse(fs.readFileSync(process.env.TEMP+'/jp-unlocated.json','utf8'));
const N=+process.argv[2]||50;const step=Math.floor(C.length/N);const sample=Array.from({length:N},(_,i)=>C[i*step]);
let hit=0,wd=0,limited=0;const t0=Date.now();
for(const [k,n] of sample){const [pref,town]=k.split('/');
  const url='https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&extratags=1&accept-language=ja&countrycodes=jp&q='+encodeURIComponent(n+' '+town);
  let j=null;for(let a=0;a<3;a++){const r=await fetch(url,{headers:UA}).catch(()=>null);if(r&&r.ok){j=await r.json();break;}limited++;console.log('  HTTP',r&&r.status);await sleep(10000);}
  await sleep(1100);
  const x=(j||[]).find(x=>x.display_name.includes(pref.replace(/[都府県]$/,''))&&!['administrative'].includes(x.type));
  if(x){hit++;const q=x.extratags&&x.extratags.wikidata;if(q)wd++;console.log(k,n,'→',x.name,'('+x.type+')',q||'');}else console.log(k,n,'→ 無');}
console.log({試跑:N,找到位置:hit,帶Wikidata編號:wd,被限速次數:limited,秒:Math.round((Date.now()-t0)/1000)});
