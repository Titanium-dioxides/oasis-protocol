import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {requireThat as check} from '../src/federation.js';

const hour=3600000;
const clean=(value,size)=>{
  check(typeof value==='string'&&value.trim().length>0&&value.trim().length<=size&&
    !/[\x00-\x09\x0b-\x1f\x7f]/.test(value),'BAD_TEXT');
  return value.trim();
};

// Keep operational records separate from player accounts. No session or player IDs.
export function openOperations(dir,now=Date.now){
  const db=new DatabaseSync(dir?join(dir,'operations.sqlite'):':memory:');
  db.exec(`CREATE TABLE IF NOT EXISTS hourly (
      bucket INTEGER PRIMARY KEY, entries INTEGER DEFAULT 0, crossings INTEGER DEFAULT 0,
      handovers INTEGER DEFAULT 0, blocked INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, kind TEXT, target TEXT, message TEXT, until_ms INTEGER);
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, node TEXT, category TEXT, message TEXT, resolved INTEGER DEFAULT 0);`);
  const recent=db.prepare('SELECT id,at,kind,target,message,until_ms AS untilMs FROM actions ORDER BY id DESC LIMIT 60');
  const latest=db.prepare('SELECT id,at,kind,target,message,until_ms AS untilMs FROM actions WHERE target=? ORDER BY id DESC LIMIT 1');
  const log=db.prepare('INSERT INTO actions(at,kind,target,message,until_ms) VALUES(?,?,?,?,?)');
  const add=db.prepare('INSERT INTO feedback(at,node,category,message) VALUES(?,?,?,?)');
  const resolve=db.prepare('UPDATE feedback SET resolved=? WHERE id=? AND resolved=0');
  const inbox=db.prepare('SELECT * FROM feedback WHERE (resolved>0)=? ORDER BY id DESC LIMIT 100');
  const open=db.prepare('SELECT count(*) AS n FROM feedback WHERE resolved=0');
  const trend=db.prepare('SELECT * FROM hourly WHERE bucket BETWEEN ? AND ? ORDER BY bucket');
  const series=new Map(['entries','crossings','handovers','blocked'].map(k=>[k,
    db.prepare(`INSERT INTO hourly(bucket,${k}) VALUES(?,1) ON CONFLICT(bucket) DO UPDATE SET ${k}=${k}+1`)]));
  const live=new Map();
  const bucket=()=>Math.floor(now()/hour)*hour;
  let lastCleanup=-1;
  function sweep(){
    const t=bucket();
    if(lastCleanup===t)return;
    lastCleanup=t;
    db.prepare('DELETE FROM hourly WHERE bucket<?').run(t-30*24*hour);
    db.prepare('DELETE FROM feedback WHERE resolved>0 AND resolved<?').run(t-30*24*hour);
    db.prepare('DELETE FROM actions WHERE at<?').run(t-90*24*hour);
  }
  sweep();
  function status(target){
    if(!live.has(target))live.set(target,latest.get(target)??{id:0});
    const row=live.get(target);
    return {revision:row.id,until:row.untilMs>now()?row.untilMs:0,message:row.untilMs>now()?row.message:''};
  }
  function bulletin(){
    const {revision,until,message}=status('@notice');
    return until?{id:revision,until,message}:null;
  }
  function feedback(session,q){
    check(session.feedbackAt===undefined||now()-session.feedbackAt>=60000,'FEEDBACK_LIMIT');
    check(['movement','portal','appearance','idea','other'].includes(q.category),'BAD_CATEGORY');
    const message=clean(q.message,300);
    const result=add.run(now(),session.instance.peer.node,q.category,message);
    session.feedbackAt=now();
    return {ticket:result.lastInsertRowid};
  }
  function command(q,instances){
    let target,until=0,message='';
    const at=now();
    if(q.op==='resolve'){
      check(Number.isSafeInteger(q.id)&&q.id>0,'UNKNOWN_TICKET');
      db.exec('BEGIN IMMEDIATE');
      try{
        check(resolve.run(Math.max(1,at),q.id).changes===1,'STALE_ACTION');
        log.run(at,'resolve','#'+q.id,'',0);db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e;}
      return;
    }
    if(q.op==='post'||q.op==='withdraw'){
      target='@notice';
      if(q.op==='post'){
        check([15,60,240,1440].includes(q.minutes),'BAD_DURATION');
        message=clean(q.message,96);until=at+q.minutes*60000;
      }else check(status(target).until,'STALE_ACTION');
    }else{
      check(q.op==='pause'||q.op==='resume','BAD_COMMAND');
      const row=instances.find(p=>p.node===q.node);
      check(row,'NO_INSTANCE');
      target=row.node;
      if(q.op==='pause'){
        check(row.online&&!status(target).until,'STALE_ACTION');
        check([15,30,60].includes(q.minutes),'BAD_DURATION');
        check(instances.some(p=>p.world===row.world&&p.node!==target&&p.online&&
          !status(p.node).until&&p.active+p.pending<p.slots),'LAST_ROUTE');
        until=at+q.minutes*60000;
      }else check(status(target).until,'STALE_ACTION');
    }
    check(q.revision===status(target).revision,'STALE_ACTION');
    log.run(at,q.op,target,message,until);live.delete(target);
  }
  function view(){
    const end=bucket(),start=end-23*hour;
    const rows=new Map(trend.all(start,end).map(r=>[r.bucket,r]));
    return {at:now(),notice:status('@notice'),inbox:[...inbox.all(0),...inbox.all(1)],unresolved:open.get().n,
      actions:recent.all(),history:Array.from({length:24},(_,i)=>rows.get(start+i*hour)??
        {bucket:start+i*hour,entries:0,crossings:0,handovers:0,blocked:0})};
  }
  return {command,status,bulletin,feedback,view,sweep,count:kind=>series.get(kind).run(bucket()),close:()=>db.close()};
}
