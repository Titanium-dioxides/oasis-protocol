import {launch} from '../series/backrooms/server.js';
import {replica} from '../sdk/unified.js';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cpus} from 'node:os';

const binary=fileURLToPath(new URL('../target/release/oasis-runtime'+(process.platform==='win32'?'.exe':''),import.meta.url));
const cores=cpus();
console.log(JSON.stringify({cpu:cores[0].model,threads:cores.length,node:process.version,platform:process.platform}));
console.log(execFileSync(binary,['--bench'],{encoding:'utf8'}).trim());
async function test(backend,delta){
  const app=await launch(0,{backend});
  const samples=[];
  let bytes=0;
  async function post(body,measure=false){
    const start=performance.now();
    const r=await fetch(app.url+'/v2/spatial',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const text=await r.text();
    if(!r.ok)throw Error(text);
    if(measure){samples.push(performance.now()-start);bytes+=Buffer.byteLength(text);}
    return JSON.parse(text);
  }
  try{
    const users=await Promise.all(Array.from({length:16},async()=>{
      const stream=replica(),initial=stream.apply(await post(stream.command('enter',{level:4})));
      return {session:initial.session,stream};
    }));
    let start;
    for(let seq=1;seq<=110;seq++){
      if(seq===11)start=performance.now();
      await Promise.all(users.map(async({session,stream},i)=>{
        const actions={x:0,z:i%2===0?-1:0,yaw:0,crouch:i%3===0&&seq%20<10,jump:i%5===0&&seq%30===2};
        const cmd=stream.command('step',{session,seq,actions});
        if(!delta)delete cmd.ack;
        stream.apply(await post(cmd,seq>10));
      }));
    }
    const elapsed=performance.now()-start;
    const {runtime}=await (await fetch(app.url+'/stats')).json();
    samples.sort((a,b)=>a-b);
    const percentile=x=>+samples[Math.floor(x*samples.length)].toFixed(2);
    console.log(JSON.stringify({backend,delta,clients:users.length,requests:samples.length,p50_ms:percentile(.5),
      p95_ms:percentile(.95),rps:Math.round(samples.length*1000/elapsed),bytesPerResponse:Math.round(bytes/samples.length),runtime}));
  }finally{await app.close();}
}
for(const backend of ['js','rust'])for(const delta of [false,true])await test(backend,delta);
