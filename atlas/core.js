import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {identity,requireThat as check} from '../src/federation.js';
import {intent,targets,routeText,healthText,impact} from './tools.js';

export function atlasIdentity(dir){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const file=join(dir,'atlas.pem');
  if(!existsSync(file))writeFileSync(file,identity().pem(),{flag:'wx',mode:0o600});
  return identity(readFileSync(file));
}
export function connector(game,keys){
  const u=new URL(game);
  check(u.origin===game&&u.hostname==='127.0.0.1'&&u.protocol==='http:','Expected local game origin');
  return async(op,params={})=>{
    const envelope=keys.pack({kind:'atlas/1',to:'fogharbor',expires:Date.now()+10000,op,...params});
    const r=await fetch(game+'/atlas',{method:'POST',headers:{'content-type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(4500),body:JSON.stringify(envelope)});
    const data=await r.json();
    check(r.ok,data.error||'HOST_UNAVAILABLE');
    return data;
  };
}
const format=ms=>new Date(ms).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const kindLabel={pause:'暂停入场',resume:'恢复入场'};
const blank={worlds:[],edges:[],voice:{online:false},at:0,stale:true};
export function openAtlas({dir,game='http://127.0.0.1:4173',adapter,interval=15000,now=Date.now,connect}){
  const request=connect??connector(game,atlasIdentity(dir));
  mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(dir,'atlas.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS memory(id INTEGER PRIMARY KEY,at INTEGER,kind TEXT,world TEXT,message TEXT);
    CREATE INDEX IF NOT EXISTS memory_lookup ON memory(kind,world,id);
    CREATE TABLE IF NOT EXISTS probes(world TEXT PRIMARY KEY,online INTEGER,misses INTEGER,hits INTEGER,incident INTEGER,until_ms INTEGER);
    CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,created INTEGER,expires INTEGER,world TEXT,op TEXT,revision INTEGER,fingerprint TEXT,status TEXT);
    CREATE TABLE IF NOT EXISTS latest(id INTEGER PRIMARY KEY,value TEXT);
    CREATE TABLE IF NOT EXISTS samples(id INTEGER PRIMARY KEY,at INTEGER,up INTEGER,total INTEGER);`);
  let state={...JSON.parse(db.prepare('SELECT value FROM latest WHERE id=1').get()?.value??'null')||blank,stale:true};
  let active=null,timer,closed=false;
  const log=(kind,message,world='')=>db.prepare('INSERT INTO memory(at,kind,world,message) VALUES(?,?,?,?)').run(now(),kind,world,message);
  function search({kind='',world='',query='',before=Number.MAX_SAFE_INTEGER,limit=60}={}){
    check([kind,world,query].every(x=>typeof x==='string'&&x.length<=300)&&Number.isSafeInteger(before),'查询参数无效');
    return db.prepare(`SELECT * FROM memory WHERE (?='' OR kind=?) AND (?='' OR world=?) AND id<?
      AND instr(lower(message),lower(?))>0 ORDER BY id DESC LIMIT ?`).all(kind,kind,world,world,before,query,limit);
  }
  function observe(id,name,online,until=0,snapshot=state){
    const old=db.prepare('SELECT * FROM probes WHERE world=?').get(id);
    const misses=online?0:(old?.misses??0)+1,hits=online?(old?.hits??0)+1:0;
    let incident=old?.incident??0;
    if(!incident&&misses>=2){
      incident=now();
      log('event',name+' 连续两次未响应，已开始跟踪。'+impact(snapshot,id),id);
    }else if(incident&&hits>=2){
      log('event',name+' 已连续两次恢复响应，事件持续 '+Math.round((now()-incident)/1000)+' 秒。',id);
      incident=0;
    }
    if(old&&old.until_ms!==until)log('event',name+(until?' 暂停入场至 '+format(until):' 已恢复入场。'),id);
    db.prepare('INSERT OR REPLACE INTO probes VALUES (?,?,?,?,?,?)').run(id,Number(online),misses,hits,incident,until);
  }
  function report(){
    return {...state,interval,mode:adapter?'适配器 + 本地回退':'本地意图识别',
      incidents:db.prepare('SELECT world,incident AS since FROM probes WHERE incident>0 ORDER BY incident DESC').all(),
      samples:db.prepare('SELECT at,up,total FROM samples ORDER BY id DESC LIMIT 36').all().reverse(),
      recent:search({limit:12}),notes:search({kind:'note',limit:8})};
  }
  async function poll(){
    let next;
    try{
      next=await request('snapshot');
      check(Array.isArray(next.worlds)&&Array.isArray(next.edges)&&next.worlds.length&&next.voice,'INVALID_SNAPSHOT');
    }catch{next=null;}
    if(closed)return;
    db.exec('BEGIN IMMEDIATE');
    try{
      observe('host','游戏宿主',!!next);
      if(next){
        for(const w of [...next.worlds,{...next.voice,id:'voice',title:'角色服务'}])observe(w.id,w.title,w.online,w.until,next);
        for(const row of db.prepare('SELECT world FROM probes').all()){
          if(!['voice','host'].includes(row.world)&&!next.worlds.some(w=>w.id===row.world)){
            log('event',row.world+' 已从宿主目录移除。',row.world);
            db.prepare('DELETE FROM probes WHERE world=?').run(row.world);
          }
        }
        if(state.fingerprint!==next.fingerprint)log('event','同步世界目录 · '+next.worlds.length+' 个世界，'+next.edges.length+' 条路线。');
        db.prepare('INSERT OR REPLACE INTO latest VALUES(1,?)').run(JSON.stringify(next));
      }
      db.prepare('INSERT INTO samples(at,up,total) VALUES(?,?,?)').run(now(),next?next.worlds.filter(w=>w.online).length:null,next?.worlds.length??0);
      db.prepare('DELETE FROM samples WHERE id <= (SELECT MAX(id)-2880 FROM samples)').run();
      db.prepare("UPDATE plans SET status='expired' WHERE status='pending' AND expires<=?").run(now());
      db.exec('COMMIT');
      state={...(next??state),stale:!next,checked:now()};
    }catch(e){db.exec('ROLLBACK');throw e;}
    if(next){
      for(const row of db.prepare("SELECT * FROM plans WHERE status='unknown' OR (status='executing' AND expires<?) LIMIT 4").all(now())){
        try{
          const ok=await request('receipt',{id:row.id});
          if(ok||now()>row.expires+15000)finish(row,ok?'done':'failed');
        }catch{break;}
      }
    }
  }
  async function scan(){
    if(!active)active=poll().finally(()=>{active=null;});
    await active;
    return report();
  }
  function plan(action,world){
    const w=state.worlds.find(w=>w.id===world);
    check(!state.stale&&w?.manageable&&Object.hasOwn(kindLabel,action),'只能管理已连接宿主中的 Godot 星门。');
    check(action==='pause'?!w.until:(w.until&&w.online),'当前状态不支持此操作，请刷新后重试。');
    const id=randomUUID(),expires=now()+90000;
    db.prepare("INSERT INTO plans VALUES(?,?,?,?,?,?,?,'pending')").run(id,now(),expires,w.id,action,w.revision,state.fingerprint);
    log('audit','拟对'+w.title+kindLabel[action]+'，等待确认。',world);
    return {id,expires,title:w.title,world,action,label:kindLabel[action],
      effect:action==='pause'?'15 分钟内暂停所有通往该世界的新穿越。已在场的玩家可以继续体验和返程。':'立即重新开放该世界的入场路线。'};
  }
  function finish(row,status){
    const updated=db.prepare("UPDATE plans SET status=? WHERE id=? AND status IN ('executing','unknown')").run(status,row.id);
    if(updated.changes)log('audit',kindLabel[row.op]+' · '+row.world+' · '+({done:'已执行',unknown:'等待回执核实',failed:'未执行'})[status]+' · '+row.id.slice(0,8),row.world);
  }
  async function decide(id,approve){
    const row=db.prepare('SELECT * FROM plans WHERE id=?').get(id);
    check(row?.status==='pending'&&row.expires>now(),'操作已处理或过期。');
    db.prepare('UPDATE plans SET status=? WHERE id=?').run(approve?'executing':'cancelled',id);
    log('audit',(approve?'确认':'取消')+kindLabel[row.op]+' · '+row.world+' · '+id.slice(0,8),row.world);
    if(!approve)return {message:'已取消，世界状态未变。'};
    let receipt;
    try{
      receipt=await request(row.op,{id,world:row.world,revision:row.revision,fingerprint:row.fingerprint});
    }catch(e){
      if(['STALE_TOPOLOGY','STALE_ACTION','DENIED','NO_SERVICE','ACTION_CONFLICT'].includes(e.message)){
        finish(row,'failed');throw Error('世界状态已变化或操作被拒绝，请重新巡检。');
      }
      finish(row,'unknown');throw Error('暂未收到回执，ATLAS 将自动核实。');
    }
    check(receipt?.id===id&&receipt.world===row.world&&receipt.action===row.op,'无效回执');
    finish(row,'done');
    if(active)await active;
    await scan();
    return {message:kindLabel[row.op]+'已执行。',receipt};
  }
  async function ask(text){
    check(typeof text==='string'&&text.trim()&&text.length<=300,'请输入 1 至 300 个字符。');
    text=text.trim();
    const note=text.match(/^(?:记住|记录笔记|添加笔记)[：:\s]*(.+)$/s);
    if(note){
      const [w]=targets(note[1],state.worlds);
      log('note',note[1],w?.id);log('audit','已保存运维笔记。',w?.id);
      return {message:'已写入长期记忆。',tools:['memory.write']};
    }
    const focus=targets(text,state.worlds).sort((a,b)=>{
      const rank=w=>text.includes(w.title)?text.indexOf(w.title):text.toLowerCase().indexOf(w.id);
      return rank(a)-rank(b);
    });
    const action=text.match(/^(?:请|帮我)?(暂停|关闭|恢复|开放|重新开放)(.{1,80})$/);
    if(action){
      check(focus.length===1&&!/[？?]|不要|取消/.test(text),'请明确指定一个目标世界。');
      await scan();
      return {plan:plan(['暂停','关闭'].includes(action[1])?'pause':'resume',focus[0].id),
        tools:['world.inspect','portal.plan'],message:'需要管理员确认后才会执行。'};
    }
    const {tool,source}=await intent(text,state.worlds,adapter);
    const tools=[];
    let message;
    if(['health','routes','impact','brief'].includes(tool)){
      await scan();tools.push('world.health');
      const selected=focus.map(x=>state.worlds.find(w=>w.id===x.id)).filter(Boolean);
      if(tool==='brief'){
        tools.push('incident.lookup','memory.search','audit.query');
        const since=now()-86400000;
        const stat=db.prepare('SELECT COUNT(*) n, COUNT(up) reached, MIN(at) start FROM samples WHERE at>=?').get(since);
        const changes=db.prepare("SELECT COUNT(*) n FROM memory WHERE kind='event' AND at>=?").get(since).n;
        const audits=db.prepare("SELECT COUNT(*) n FROM plans WHERE status='done' AND created>=?").get(since).n;
        const last=search({kind:'note',limit:1})[0];
        const tracked=report().incidents.length;
        message='近 24 小时值班简报 · '+format(now())+'\n'+healthText(state,[])+
          '\n保留采样自 '+format(stat.start)+' 起，宿主响应 '+stat.reached+' / '+stat.n+' 次。'+
          '\n状态事件 '+changes+' 条，已确认执行 '+audits+' 项，正在跟踪 '+tracked+' 项。'+
          (last?'\n最近笔记 · '+last.message:'');
      }else if(tool==='impact'){
        tools.push('portal.impact');
        message=selected.length===1?impact(state,selected[0].id):'请指定一个世界，例如「云汀站离线会影响哪些世界」。';
      }else if(tool==='health'){
        message=healthText(state,selected);
        if(state.stale||state.worlds.some(w=>!w.online)||!state.voice.online){
          tools.push('incident.lookup');
          const incident=search({kind:'event',world:state.stale?'host':selected[0]?.id,limit:1})[0];
          if(incident)message+='\n最近事件 · '+incident.message;
          const failed=state.stale?[]:(selected.length?selected:state.worlds).filter(w=>!w.online);
          for(const w of failed.slice(0,3)){
            const note=search({kind:'note',world:w.id,limit:1})[0];
            if(note){
              if(!tools.includes('memory.search'))tools.push('memory.search');
              message+='\n历史笔记（仅供参考） · '+note.message;
            }
          }
        }
      }else{
        tools.push('portal.list');
        message=(state.stale?'上次观测的路线，当前连通性未知。\n':'')+routeText(state.worlds,state.edges,selected);
      }
    }else if(['memory','audit','incidents'].includes(tool)){
      tools.push('memory.search');
      const kind={memory:'note',audit:'audit',incidents:'event'}[tool];
      const rows=search({kind,world:focus[0]?.id,limit:6});
      message=rows.map(r=>format(r.at)+'  '+r.message).join('\n')||'还没有相关记录。';
    }else message='我可以巡检世界、查路线和历史、保存笔记，或拟定星门操作。试试「检查全部世界」或「从雾港站怎么去星帆台」。';
    log('audit','查询 · '+tool+' · '+source,focus[0]?.id);
    return {message,tools,source};
  }
  log('audit','ATLAS 1.5.0 管理服务启动。');
  if(interval)timer=setInterval(()=>scan().catch(()=>console.error('ATLAS scan failed')),interval).unref();
  return {scan,report,search,ask,plan,decide,async close(){closed=true;clearInterval(timer);await active;db.close();}};
}
