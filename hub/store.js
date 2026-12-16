import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {mkdirSync,readFileSync,existsSync,writeFileSync,linkSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {ENGINE,releaseOf} from '../sdk/engine.js';
import {SDK,validate,mesh,bundle,starter} from '../sdk/package.js';
import {writeStory} from '../sdk/story.js';
import {checkKey,address} from '../sdk/registry.js';
import {digest,discover} from '../src/federation.js';

export const LIMIT=1024*1024;
export function ensure(ok,message){if(!ok)throw new Error(message);}
const field=(s,n)=>typeof s==='string'&&s.trim().length&&s.length<=n;
const token=()=>randomBytes(16).toString('hex');
const reserved=['voice','fogharbor','skypier','echowell','starport','tidehall','aurora'];
export function inspect(pkg){
  if(pkg?.format===ENGINE){
    const sha256=releaseOf(pkg);
    return {engine:pkg.engine,id:pkg.id,title:pkg.title,version:pkg.version,author:pkg.author,sha256,
      entry:pkg.entrances.map(a=>a.label).join('、'),outbound:pkg.exits.map(e=>e.world+'/'+e.entrance).join('、')};
  }
  ensure(pkg?.format===SDK && pkg.data && pkg.sha256===digest(pkg.data),'世界包版本或校验值不匹配，请重新打包。');
  ensure(!Object.hasOwn(pkg,'peer'),'请分开提交世界包和节点描述。');
  ensure(pkg.data.manifest?.id!=='echowell','请选择创作者世界包。');
  try{validate(pkg.data);}catch(e){throw Error('SDK 校验未通过 · '+e.message.slice(0,120));}
  const {world,experience,manifest,obj}=pkg.data;
  const shape=mesh(obj);
  return {id:manifest.id,title:experience.title,version:manifest.version,
    author:world.credits[0].name,entry:manifest.entryLabel,sha256:pkg.sha256,
    faces:shape.indices.length/3,phases:Object.keys(experience.screens).length,
    endings:Object.values(experience.screens).filter(s=>!s.auto&&!s.actions.length).length,
    npcs:experience.npcs?.length??1,events:Object.keys(world.rules.actions).length-1,
    aiCount:experience.npcs?.filter(n=>n.mode==='ai').length??0,
    talkCount:experience.npcs?.filter(n=>n.mode!=='silent').length??1,
    guide:world.entries.find(e=>e.kind==='character'&&e.id!=='traveler'&&
      (!experience.npcs||experience.npcs.some(n=>n.ref===e.id+'@'+e.version&&n.mode!=='silent')))?.name,
    dialogue:experience.dialogue,publicPlay:world.usage.allowed.includes('public-playtest')};
}
export function customize(input){
  const pkg=input.pkg??bundle(starter);
  ensure(!inspect(pkg).engine,'引擎项目请在本地修改。');
  const data=input.story?writeStory(pkg.data,input.story):structuredClone(pkg.data);
  const {id,title,entry,intro,hint,author}=input;
  ensure([id,title,entry,author,...(data.experience.dialogue?[intro,hint]:[])].every(v=>field(v,300)),'请补全世界、署名与对话信息。');
  ensure(!reserved.includes(id),'此世界 ID 已保留，请换一个。');
  data.world.world=data.manifest.id=id;
  data.manifest.entryLabel=entry;
  data.experience.title=title;
  data.world.entries.find(e=>e.kind==='place').name=title;
  if(!input.pkg)data.experience.subtitle=id.toUpperCase();
  if(data.experience.dialogue){
    Object.assign(data.experience.dialogue,{intro,hint});
    if(data.experience.npcs){
      Object.assign(data.experience.npcs.find(n=>n.mode!=='silent'),{intro,hint});
      data.world.capabilities[0].fallback.line=hint;
    }
  }
  if(!input.pkg)data.world.credits[0].name=author;
  const output={format:SDK,sha256:digest(data),data};
  inspect(output);
  return output;
}
function peerInfo(peer,summary){
  ensure(peer?.node===summary.id&&peer.release===summary.sha256,'节点与世界 ID 或包摘要不一致。');
  try{address(peer.url);checkKey(peer.publicKey);}catch{throw Error('节点地址或 Ed25519 公钥格式不正确。');}
  ensure(peer.url.length<=250 && peer.publicKey.length<=100,'节点描述过长。');
  return {node:peer.node,url:peer.url,publicKey:peer.publicKey,release:peer.release};
}
export function openStore(dir,registryDir){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(join(dir,'hub.sqlite'));
  db.exec("PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL");
  db.exec("CREATE TABLE IF NOT EXISTS submissions (ref TEXT PRIMARY KEY, world TEXT, created INTEGER, updated INTEGER, status TEXT, details TEXT, pkg TEXT, reason TEXT, peer TEXT)");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS unique_open ON submissions(world) WHERE status!='returned'");
  const get=ref=>db.prepare('SELECT * FROM submissions WHERE ref=?').get(ref);
  const summary=(r,admin=false)=>({ref:r.ref,created:r.created,updated:r.updated,status:r.status,
    reason:r.reason,...JSON.parse(r.details),...(admin&&r.peer?{peer:JSON.parse(r.peer)}:{})});
  const registry=join(registryDir,'registry');
  const publishPath=(id,engine)=>join(registry,id+(engine?'.engine.json':'.oasis'));
  const publishing=new Set();
  return {
    close:()=>db.close(),
    submit(input){
      const {pkg,creator,description,host,model,agree}=input;
      const meta=inspect(pkg);
      ensure(!reserved.includes(meta.id)&&!existsSync(publishPath(meta.id))&&!existsSync(publishPath(meta.id,true)),'此世界 ID 已接入或保留，请更换 ID。');
      ensure(agree===true && (meta.engine||meta.publicPlay),'请确认公开试玩授权，世界包须包含 public-playtest。');
      ensure(field(creator,40)&&field(description,360),'请填写公开署名与世界简介。');
      ensure(meta.engine?host==='remote'&&model==='engine':host==='shared'?model==='scripted':host==='remote'&&['scripted','adapter'].includes(model),'对话模型与托管方式不匹配。');
      const peer=host==='remote'?peerInfo(input.peer,meta):null;
      ensure(!db.prepare("SELECT 1 FROM submissions WHERE world=? AND status!='returned'").get(meta.id),'此世界 ID 已有申请，请查看原回执。');
      const quota=db.prepare('SELECT COUNT(*) n, TOTAL(length(CAST(pkg AS BLOB))) bytes FROM submissions').get();
      ensure(quota.n<1000 && quota.bytes<128*LIMIT,'本轮投稿名额已满，请联系运营者。');
      const ref=token(),now=Date.now();
      const clean=meta.engine?pkg:{format:SDK,sha256:pkg.sha256,data:pkg.data};
      db.prepare('INSERT INTO submissions VALUES (?,?,?,?,?,?,?,?,?)').run(ref,meta.id,now,now,'pending',
        JSON.stringify({...meta,creator,description,model:meta.aiCount?'npc':model,host}),JSON.stringify(clean),'',peer?JSON.stringify(peer):null);
      return summary(get(ref));
    },
    lookup(refs){
      ensure(Array.isArray(refs)&&refs.length<=100&&refs.every(x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)),'回执编号应为 32 位小写十六进制字符。');
      return refs.map(get).filter(Boolean).map(r=>summary(r));
    },
    queue(){
      return db.prepare('SELECT ref,created,updated,status,details,reason,peer FROM submissions ORDER BY created DESC').all().map(r=>summary(r,true));
    },
    package(ref){
      const row=get(ref);ensure(row,'申请不存在。');return JSON.parse(row.pkg);
    },
    review({ref,status,reason=''}){
      ensure(['approved','returned'].includes(status) && typeof reason==='string' && reason.length<=300,'审核信息无效。');
      ensure(status!=='returned'||reason.trim(),'请写明退回原因。');
      const result=db.prepare("UPDATE submissions SET status=?,reason=?,updated=? WHERE ref=? AND status='pending'").run(status,reason,Date.now(),ref);
      ensure(result.changes===1,'该申请已处理，请刷新。');
      return summary(get(ref),true);
    },
    async publish(ref){
      const row=get(ref);
      ensure(row?.status==='approved'&&!publishing.has(ref),'仅可发布已审核且尚未注册的世界。');
      publishing.add(ref);
      try{
        let pkg=JSON.parse(row.pkg);
        const meta=inspect(pkg);
        ensure(meta.id===row.world && meta.sha256===JSON.parse(row.details).sha256 && !reserved.includes(meta.id),'发布校验失败。');
        if(row.peer){
          const peer=peerInfo(JSON.parse(row.peer),meta);
          const trusted=join(dir,'trusted',row.world+'.json');
          ensure(existsSync(trusted),'运营者须先在 trusted 目录核准此节点。');
          const pin=peerInfo(JSON.parse(readFileSync(trusted,'utf8')),meta);
          ensure(digest(peer)===digest(pin),'节点与运营者核准记录不一致。');
          const info=await discover(pin,AbortSignal.timeout(4000));
          if(meta.engine){
            ensure(info.profile===ENGINE&&info.services.includes('admit'),'引擎节点未开放准入服务。');
            pkg={manifest:pkg,peer:pin};
          }else pkg.peer=pin;
        }
        mkdirSync(registry,{recursive:true,mode:0o755});
        ensure(!existsSync(publishPath(row.world,!meta.engine)),'已有同名世界。');
        const file=publishPath(row.world,meta.engine),staging=join(registry,'.stage-'+token());
        if(existsSync(file)){
          ensure(digest(JSON.parse(readFileSync(file,'utf8')))===digest(pkg),'已有其他同名世界，未覆盖。');
        }else{
          writeFileSync(staging,JSON.stringify(pkg),{flag:'wx',mode:0o644});
          try{linkSync(staging,file);}finally{unlinkSync(staging);}
        }
        db.prepare("UPDATE submissions SET status='registered',updated=? WHERE ref=?").run(Date.now(),ref);
        return summary(get(ref),true);
      }finally{publishing.delete(ref);}
    }
  };
}
