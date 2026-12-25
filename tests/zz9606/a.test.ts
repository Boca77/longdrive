// how heavy one square is, near and far
import { it } from 'vitest';
import { readFileSync, appendFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { Lie } from '/home/user/longdrive/src/skopje/lie'; import { Shop } from '/home/user/longdrive/src/skopje/work'; import { Reader } from '/home/user/longdrive/src/skopje/read';
const D = process.env.MAP ?? '/home/user/longdrive/public/skopje'; const load=(n:string)=>new Uint8Array(gunzipSync(readFileSync(`${D}/${n}.sk`)));
it('cost',()=>{ const shop=new Shop(new Lie(load('city')));
 for(const [tx,tz] of [[13,12],[23,15],[18,16],[19,10],[9,11],[18,13]] as const){ const r=new Reader(load(`${tx>>1}-${tz>>1}`)); let b!:Uint8Array; for(let k=0;k<=(tz%2)*2+tx%2;k++) b=r.raw(r.vu()).slice();
  const say=(m:string)=>appendFileSync('/tmp/claude-0/s/687249711983/scratchpad/hang.log', m+'\n'); say(tx+' '+tz+' body'); let t=performance.now(); const body=shop.do('body',{tx,tz,bytes:b}); const t1=performance.now()-t; say('skin'); t=performance.now(); const skin=shop.do('skin',{tx,tz,bytes:b}); const t2=performance.now()-t; say('done '+Math.round(t2)); const n=(x:any)=>x?Math.round(x.index.length/3000):0;
  console.log(tx,tz,`body ${t1|0}ms panes ${n(body.panes)}k solid ${n(body.solid)}k decks ${n(body.decks)}k | skin ${t2|0}ms trim ${skin.trim.reduce((a:number,t:any)=>a+n(t),0)}k in ${skin.trim.map(n).join(",")} paved ${n(skin.paved)}k |`, body.plants.map(p=>`${p.kind} ${p.matrices.length/16}`).join(' ')); } },60000);
