import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';

// Public HTTP serves guests only. The operator listener is never an upstream.
const game='http://127.0.0.1:4298';
const files=['genesis.css','passport.css','explore.css','genesis.js','architecture.js','movement.js',
  'explore.js','spatial.js','three.core.min.js','three.module.min.js'];
const commands=new Set(['enter','step','use','leave','feedback']);
export async function preparePlay(assets,hubEnabled){
  const guestSessions=new Map();
  setInterval(()=>{
    const now=Date.now();
    for(const [key,time] of guestSessions)if(now-time>60000)guestSessions.delete(key);
  },30000).unref();
  function cache(name,data,type){
    assets.set(name,{data,gzip:gzipSync(data),type});
  }
  for(const file of files){
    const response=await fetch(game+'/'+file,{redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw Error('Missing play asset '+file);
    cache('/play/'+file,Buffer.from(await response.arrayBuffer()),response.headers.get('content-type'));
  }
  const html=readFileSync(new URL('../client/play.html',import.meta.url),'utf8')
    .replaceAll('href="/','href="/play/').replaceAll('src="/','src="/play/')
    .replace('data-runtime="1"','data-runtime="public"')
    .replace(/<button id="identity-button".*?<\/button>/,'<button id="identity-button" title="更多世界" aria-label="更多世界"><i></i><span>更多世界</span></button>')
    .replace('<button id="continue"',process.env.OASIS_UNIFIED==='1'?
      '<a href="/backrooms/" style="display:block;text-align:center;border:1px solid #fff4;border-radius:6px;padding:12px">后室调查 · Level 0–10 ↗</a><button id="continue"':'<button id="continue"')
    .replace('data-tab="bag">旅途收藏','data-tab="bag">更多世界')
    .replace(/<div id="bag" hidden>[\s\S]*?(?=<div id="community")/,`<div id="bag" hidden>
      <h3>访客试玩 · v1.9.1</h3>
      ${process.env.OASIS_HYBRID==='1'?'<a class="primary" href="/hybrid/">异界来客 · Hybrid 多人试玩 ↗</a>':''}
      <p>沿地图前往无潮庭院，或进入下方的旧版世界。公网 HTTP 试玩不保存旅客身份和个人收藏。</p>
      <a class="primary" href="/level0">Level 0 · 初始空间 ↗</a>
      <a class="primary" href="/journey">旧版旅程与存档 ↗</a>
      ${hubEnabled?'<a class="primary" href="/creator/">创作者中心 ↗</a>':''}
    </div>`)
    .replace(/<a class="atlas-link".*?<\/a>/,'<a class="atlas-link" href="/level0">返回 Level 0 初始空间 ↗</a>')
    .replace('旅途收藏 · 潮汐琉璃','更多世界').replace('<small>旅途收藏</small><strong>潮汐琉璃</strong><em></em>',
      '<small>访客试玩</small><strong>更多世界</strong><em>初始空间与旧版旅程</em>');
  if(!html.includes('data-runtime="public"')||html.includes('href="/play/atlas"'))throw Error('Unexpected guest template');
  assets.set('/level0',assets.get('/'));
  cache('/',Buffer.from(html),'text/html; charset=utf-8');
  return async(req,reply,allowed,authority)=>{
    const address=req.socket.remoteAddress;
    try{
      if(req.method==='GET'&&req.url==='/play/runtime'){
        const r=await fetch(game+'/runtime',{redirect:'error',signal:AbortSignal.timeout(3500)});
        if(!r.ok)throw Error('OFFLINE');
        const {notice,instances}=await r.json();
        return reply(200,{notice,instances:instances.map(({world,online,pausedUntil,active,pending,slots})=>
          ({world,online,pausedUntil,active,pending,slots}))});
      }
      if(req.method!=='POST'||req.url!=='/play/spatial')return reply(404,{error:'NOT_FOUND'});
      if(req.headers.origin!=='http://'+authority||req.headers['content-type']!=='application/json')
        return reply(403,{error:'ORIGIN'});
      if(!(Number(req.headers['content-length'])<=4096))return reply(413,{error:'BODY_LIMIT'});
      const chunks=[];for await(const part of req)chunks.push(part);
      let input;
      try{input=JSON.parse(Buffer.concat(chunks).toString());}catch{return reply(400,{error:'JSON'});}
      if(!commands.has(input?.op))return reply(400,{error:'REQUEST'});
      const {version,op,session,seq,frame,x,z,yaw,known,door,category,message}=input;
      if(op!=='enter'&&!guestSessions.has(session))return reply(409,{error:'SPACE_EXPIRED'});
      if(!allowed(address,op==='enter'?12:op==='feedback'?40:1))return reply(429,{error:'BUSY'});
      const body=JSON.stringify({version,op,engine:'three',session,seq,frame,x,z,yaw,known,door,category,message});
      const r=await fetch(game+'/spatial',{method:'POST',body,headers:{'content-type':'application/json',origin:game},
        redirect:'error',signal:AbortSignal.timeout(5000)});
      const result=await r.json();
      if(r.ok&&op==='enter')guestSessions.set(result.session,Date.now());
      else if(op==='leave'||result.error==='SPACE_EXPIRED')guestSessions.delete(session);
      else if(r.ok)guestSessions.set(session,Date.now());
      return reply(r.status,result);
    }catch{return reply(503,{error:'WORLD_OFFLINE'});}
  };
}
