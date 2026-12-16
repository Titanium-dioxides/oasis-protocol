import { godotAsset } from '../src/runtime.js';
import { resolve } from 'node:path';
import http from 'node:http';
import { isIPv4 } from 'node:net';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const { OASIS_BIND: bind, OASIS_PUBLIC_IP: ip } = process.env;
if (!isIPv4(bind) || !isIPv4(ip) || bind === '0.0.0.0') throw Error('Expected explicit IPv4 addresses');
const preview=process.env.OASIS_PLAY_PREVIEW==='1';
if(preview&&(bind!=='127.0.0.1'||ip!==bind))throw Error('Preview requires loopback');
const port=preview?4297:4173;
const authority = ip + ':'+port;
const local = 'http://127.0.0.1:4173';
const hubEnabled=process.env.OASIS_HUB==='1';
const hub='http://127.0.0.1:4188';
const project=process.env.OASIS_ENGINE_PROJECT?resolve(process.env.OASIS_ENGINE_PROJECT,'world.pck'):undefined;
const assets = new Map();
let framePolicy="frame-src 'self'";
for (const name of ['/', '/journey', '/genesis.js','/genesis.css','/architecture.js','/spatial.js', '/app.js', '/movement.js', '/scene.js', '/style.css', '/three.module.min.js', '/three.core.min.js']) {
  const response = await fetch(local + name, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Error('Missing asset ' + name);
  if(name==='/')framePolicy=response.headers.get('content-security-policy')?.split(';').map(s=>s.trim()).find(s=>s.startsWith('frame-src '))??framePolicy;
  let data = Buffer.from(await response.arrayBuffer());
  if(hubEnabled && name==='/journey')data=Buffer.from(data.toString().replace('<nav>','<nav><a href="/creator/" class="creator-link">创作中心</a>'));
  if(hubEnabled && name==='/style.css')data=Buffer.concat([data,Buffer.from(
    '.creator-link{display:inline-flex;align-items:center;color:#8ff4da;text-decoration:none;padding:5px 8px;font-size:13px}.creator-link:hover{text-decoration:underline}@media(max-width:600px){.creator-link{position:fixed;top:62px;right:20px;background:#0c1a26a8;border-radius:6px;font-size:12px}}')]);
  assets.set(name, { data, gzip: gzipSync(data), type: response.headers.get('content-type') });
}

const play=process.env.OASIS_PLAY==='1'?await (await import('./play-gateway.mjs')).preparePlay(assets,hubEnabled):null;
const unified=play&&process.env.OASIS_UNIFIED==='1'?
  (await import('./unified-gateway.mjs')).prepareUnified(assets):null;
const hybrid=play&&process.env.OASIS_HYBRID==='1'?
  (await import('./hybrid-gateway.mjs')).prepareHybrid(assets):null;
const clients = new Map();
function allowed(address, cost) {
  const now = Date.now();
  const user = clients.get(address) ?? { time: now, tokens: 100 };
  if (clients.size >= 10000 && !clients.has(address)) return false;
  user.tokens = Math.min(100, user.tokens + (now - user.time) / 50);
  user.time = now;
  clients.set(address, user);
  if (user.tokens < cost) return false;
  user.tokens -= cost;
  return true;
}
setInterval(() => {
  for (const [ip, item] of clients) if (Date.now() - item.time > 60000) clients.delete(ip);
}, 30000).unref();

const operations = new Set(['view','choose','travel','discover','talk','export','art','portal','history']);
const server = http.createServer({ requestTimeout: 15000, headersTimeout: 8000 }, async (req, res) => {
  const reply = (status, data) => {
    res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify(data));
  };
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; "+framePolicy);
  if (req.headers.host !== authority) return reply(403, 'HOST');
  const route=unified&&req.url.startsWith('/backrooms/?')?'/backrooms/':req.url;
  const asset = assets.get(route);
  if (!allowed(req.socket.remoteAddress, asset?.data.length > 200000 || req.url.endsWith('.wasm') ? 12 : 1)) return reply(429, 'BUSY');
  if(hybrid&&req.url==='/hybrid'&&req.method==='GET'){
    res.writeHead(302,{location:'/hybrid/'});return res.end();
  }
  if(hybrid&&!asset&&req.url.startsWith('/hybrid/'))return hybrid(req,reply,allowed,authority);
  if(unified&&req.url==='/backrooms'&&req.method==='GET'){
    res.writeHead(302,{location:'/backrooms/'});return res.end();
  }
  if(unified&&(req.url==='/v2/spatial'||req.url==='/.well-known/oasis-unified.json'))
    return unified(req,reply,allowed,authority);
  if(play&&req.url.startsWith('/play/')&&!asset)return play(req,reply,allowed,authority);
  if(godotAsset(req,res,project))return;
  if(hubEnabled && (req.url==='/creator'||req.url.startsWith('/creator/'))){
    if(req.url==='/creator'){res.writeHead(302,{location:'/creator/'});return res.end();}
    const post=req.method==='POST' && req.url==='/creator/api';
    const get=req.method==='GET'&&['/creator/','/creator/hub.css','/creator/hub.js','/creator/art.js','/creator/story.js','/creator/editor.js','/creator/components.js',
      '/creator/composition.js','/creator/component-catalog.json','/creator/component-presets.json','/creator/planner.js'].includes(req.url);
    if(!post&&!get)return reply(404,'NOT_FOUND');
    try{
      const options={redirect:'error',signal:AbortSignal.timeout(9000)};
      if(post){
        if(req.headers.origin!=='http://'+authority||req.headers['content-type']!=='application/json')
          return reply(403,{error:'请在当前页面操作。'});
        if(!(Number(req.headers['content-length'])<=1056768))return reply(413,{error:'世界包过大。'});
        const chunks=[];for await(const part of req)chunks.push(part);
        const body=Buffer.concat(chunks);
        const op=JSON.parse(body)?.op;
        if(!['status','template','inspect','customize','preview','submit','lookup'].includes(op))
          return reply(403,{error:'该功能仅在运营端开放。'});
        if(!allowed(req.socket.remoteAddress,op==='submit'?45:body.length>50000?14:2))
          return reply(429,{error:'请求较多，请稍后再试。'});
        Object.assign(options,{method:'POST',body,headers:{'content-type':'application/json',origin:hub}});
      }
      const upstream=await fetch(hub+req.url,options);
      res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')||'application/json','cache-control':'no-store'});
      return res.end(Buffer.from(await upstream.arrayBuffer()));
    }catch{return reply(503,{error:'创作者中心暂时不可用。'});}
  }
  if (asset && ['GET','HEAD'].includes(req.method)) {
    const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const bytes = gzip ? asset.gzip : asset.data;
    if (gzip) res.setHeader('Content-Encoding','gzip');
    res.writeHead(200, {'Content-Type':asset.type, 'Content-Length':bytes.length,
      'Vary':'Accept-Encoding', 'Cache-Control':req.url.startsWith('/three.') ? 'public, max-age=3600' : 'no-cache'});
    return res.end(bytes);
  }
  const spatial=req.url==='/spatial';
  if ((!spatial && req.url !== '/api') || req.method !== 'POST') return reply(404, 'NOT_FOUND');
  if (req.headers.origin !== 'http://' + authority || req.headers['content-type'] !== 'application/json')
    return reply(403, 'ORIGIN');
  if (!(Number(req.headers['content-length']) <= 8192)) return reply(413, 'BODY_LIMIT');
  let input;
  try {
    const parts = [];
    for await (const part of req) parts.push(part);
    input = JSON.parse(Buffer.concat(parts).toString());
  } catch { return reply(400, 'JSON'); }
  if(spatial){
    if(!['enter','step','use','assist','leave'].includes(input?.op))return reply(400,'REQUEST');
    if(input.op==='enter'&&!allowed(req.socket.remoteAddress,12))return reply(429,'BUSY');
  }else{
    if (!operations.has(input?.op) || typeof input.run !== 'string' || !/^[a-f0-9]{32}$/.test(input.run))
      return reply(400, 'REQUEST');
    if (input.op !== 'view' && !allowed(req.socket.remoteAddress, 4)) return reply(429, 'BUSY');
    input.run = createHash('sha256').update('public/' + input.run).digest('hex').slice(0,32);
  }
  try {
    const response = await fetch(local + req.url, { method:'POST', redirect:'error',
      headers:{'content-type':'application/json', origin:local}, body:JSON.stringify(input),
      signal:AbortSignal.timeout(input.op==='talk'?12000:6000) });
    let data = await response.json();
    if (response.ok && input.op === 'discover')
      data = data.map(({node, profile, offline}) => ({node, profile, offline}));
    reply(response.status, data);
  } catch { reply(503, 'OFFLINE'); }
});
server.maxConnections = 300;
server.listen(port, bind);
