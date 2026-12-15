import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify, randomUUID, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { loadWorld } from './world.js';
import timetables from '../examples/timetables.json' with {type:'json'};

export const VERSION = 'oasis-link/1.0.0';
export function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}

export function identity(seed) {
  const key = seed ? createPrivateKey(seed) : generateKeyPairSync('ed25519').privateKey;
  const publicKey = createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64url');
  return {
    publicKey,
    pem: () => key.export({ format: 'pem', type: 'pkcs8' }),
    pack(payload) {
      const data = Buffer.from(JSON.stringify({ version: VERSION, ...payload }));
      return { data: data.toString('base64url'), signature: sign(null, data, key).toString('base64url') };
    }
  };
}

export function unpack(envelope, publicKey) {
  const key = createPublicKey({ format:'der',type:'spki',key:Buffer.from(publicKey,'base64url') });
  const body = Buffer.from(envelope.data, 'base64url');
  requireThat(key.asymmetricKeyType === 'ed25519' && verify(null, body, key, Buffer.from(envelope.signature,'base64url')), 'INVALID_SIGNATURE');
  const value = JSON.parse(body);
  requireThat(value.version === VERSION, 'LINK_VERSION');
  return value;
}

export async function discover(peer, signal) {
  const response = await fetch(peer.url + '/.well-known/oasis.json', { signal, redirect:'error' });
  requireThat(response.ok, 'DISCOVERY_FAILED');
  const info = unpack(await response.json(), peer.publicKey);
  requireThat(info.kind === 'manifest' && info.node === peer.node && info.url === peer.url &&
    info.expires > Date.now() && (!peer.release || info.release===peer.release), 'MANIFEST_MISMATCH');
  return info;
}

export async function call(me, peer, op, input, signal = AbortSignal.timeout(3000)) {
  requireThat(peer, 'NO_PEER');
  const info = await discover(peer, signal);
  return callDiscovered(me,peer,info,op,input,signal);
}

// A short-lived discovery result can be reused for high-frequency spatial input.
export async function callDiscovered(me,peer,info,op,input,signal=AbortSignal.timeout(3000)){
  requireThat(info.node===peer.node&&info.url===peer.url&&info.expires>Date.now()&&
    (!peer.release||info.release===peer.release),'MANIFEST_MISMATCH');
  requireThat(info.services.includes(op), 'UNSUPPORTED_SERVICE');
  const id = randomUUID();
  const req = me.keys.pack({kind:'request',from:me.node,to:peer.node,op,input,id,expires:Date.now()+10000});
  const res = await fetch(info.url + '/rpc', {method:'POST',headers:{'content-type':'application/json'},
    redirect:'error',body:JSON.stringify({from:me.node,envelope:req}),signal});
  requireThat(res.ok, 'PEER_REJECTED');
  const reply = unpack(await res.json(), peer.publicKey);
  requireThat(reply.kind==='reply' && reply.from===peer.node && reply.to===me.node && reply.id===id && reply.op===op,
    'REPLY_MISMATCH');
  return reply.output;
}

export function authorize(me, message) {
  const peer = me.peers.find(p=>p.node === message.from);
  requireThat(peer, 'UNTRUSTED_PEER');
  const request = unpack(message.envelope, peer.publicKey);
  requireThat(request.kind==='request' && request.from===peer.node && request.to===me.node &&
    request.expires>=Date.now() && request.expires<=Date.now()+30000 && peer.allow.includes(request.op), 'DENIED');
  return request;
}

export function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function head(pkg) {
  const runtime = loadWorld(pkg);
  const at = runtime.heads.find(v=>v.startsWith('main@'));
  requireThat(at, 'NO_MAIN');
  return { at, facts:runtime.stateAt(at), world:pkg.world };
}

// Admission and departure actions are never accepted through the general player interface.
function append(doc, action, id) {
  const pkg=doc.pkg;
  const branch=pkg.branches.find(b=>b.id==='main');
  const rule=pkg.rules.actions[action];
  requireThat(rule && pkg.editors.length, 'UNKNOWN_ACTION');
  const previous=head(pkg);
  const event={id, base:Number(previous.at.split('@')[1]),actor:rule.actor,
    action, rule:pkg.rules.id, status:'accepted',accepted_by:pkg.editors[0]};
  branch.events.push(event);
  const next=head(pkg);
  requireThat(next.at==='main@'+(event.base+1),'BAD_APPEND');
  return next;
}

export function validRun(run) {
  requireThat(typeof run==='string' && /^[0-9a-f]{32}$/.test(run),'BAD_RUN');
}

export class Station {
  constructor(file, template, clock=Date.now, policy=timetables[template.world]) {
    loadWorld(template);
    requireThat(template.protocol==='oasis/1.0.0', 'WORLD_VERSION');
    this.policy=structuredClone(policy??{choices:[],after:{}});
    const reserved=new Set([...template.portals.exits,...template.portals.arrivals].map(r=>r.action));
    const known=name=>typeof name==='string' && Object.hasOwn(template.rules.actions,name);
    for(const action of this.policy.choices)requireThat(known(action)&&!reserved.has(action),'RESERVED_ACTION');
    for(const name of Object.keys(this.policy.after)){
      let action=name;
      const seen=new Set();
      while(Object.hasOwn(this.policy.after,action)){
        requireThat(known(action)&&!seen.has(action),'BAD_SCHEDULE');
        seen.add(action);
        const step=this.policy.after[action];
        requireThat(Number.isSafeInteger(step.delay_ms)&&step.delay_ms>=1&&step.delay_ms<=86400000&&
          known(step.action)&&!reserved.has(step.action),'BAD_SCHEDULE');
        action=step.action;
      }
    }
    this.template=structuredClone(template);
    this.now=clock;
    this.db=new DatabaseSync(file);
    this.db.exec('PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS journeys (run TEXT PRIMARY KEY, value TEXT NOT NULL)');
    this.db.exec("CREATE INDEX IF NOT EXISTS pending ON journeys(json_extract(value,'$.timer.due'))");
    this.read=this.db.prepare('SELECT value FROM journeys WHERE run=?');
    this.put=this.db.prepare('INSERT OR REPLACE INTO journeys VALUES (?,?)');
  }
  close(){this.db.close();}
  schedule(doc,trigger,time){
    const step=this.policy.after[trigger];
    if(Object.hasOwn(this.policy.after,trigger)) doc.timer={action:step.action,due:time+step.delay_ms,trigger};
    else delete doc.timer;
  }
  transaction(run, mutate) {
    validRun(run);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row=this.read.get(run);
      const doc=row ? JSON.parse(row.value) : {pkg:structuredClone(this.template)};
      requireThat(doc.pkg.world===this.template.world,'STORE_MISMATCH');
      const result=mutate(doc);
      const value=JSON.stringify(doc);
      if (row?.value!==value) this.put.run(run,value);
      this.db.exec('COMMIT');
      return result;
    } catch(e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  snapshot(run) {
    validRun(run);
    const row=this.read.get(run);
    return row ? JSON.parse(row.value) : {pkg:structuredClone(this.template)};
  }
  choose(run,action,at) {
    requireThat(this.policy.choices.includes(action),'PLAYER_ACTION');
    return this.transaction(run,doc=>{
      requireThat(head(doc.pkg).at===at,'STALE');
      const updated=append(doc,action,'choice-'+at.split('@')[1]);
      this.schedule(doc,action,this.now());
      return updated;
    });
  }
  tick(run) {
    return this.transaction(run,doc=>{
      while(doc.timer && doc.timer.due<=this.now()) {
        const {action,due,trigger}=doc.timer;
        requireThat(this.policy.after[trigger]?.action===action,'SCHEDULE');
        append(doc,action,'clock-'+head(doc.pkg).at.split('@')[1]);
        this.schedule(doc,action,due);
      }
      return head(doc.pkg);
    });
  }
  due() {
    return this.db.prepare("SELECT run FROM journeys WHERE json_extract(value,'$.timer.due')<=?").all(this.now());
  }
  depart(run,at,onward) {
    return this.transaction(run,doc=>{
      if(doc.ticket) return doc.ticket;
      const pkg=doc.pkg;
      // Extend a saved terminal world only when the player actually departs.
      // Any failed precondition rolls back the extension with the departure.
      if (onward && !pkg.portals.exits.length) {
        const {route,rule}=onward;
        requireThat(!Object.hasOwn(pkg.rules.actions,route.action),'ACTION_CONFLICT');
        pkg.rules.actions[route.action]=structuredClone(rule);
        pkg.portals.exits.push(structuredClone(route));
      }
      const route=pkg.portals.exits.find(x=>x.branch==='main');
      requireThat(route && pkg.usage.allowed.includes('local-travel'), 'NO_EXIT');
      requireThat(head(pkg).at===at,'STALE');
      const next=append(doc,route.action,'departure');
      const ticket={run,from:pkg.world,to:route.remote,subject:route.subject,
        souvenir:route.souvenir,at:next.at,source:digest(pkg)};
      doc.ticket={...ticket,transfer:digest(ticket)};
      return doc.ticket;
    });
  }
  arrive(from,ticket) {
    const {transfer,...payload}=ticket;
    requireThat(from===ticket.from && ticket.to===this.template.world &&
      digest(payload)===transfer && /^main@[1-9][0-9]*$/.test(ticket.at),'BAD_TICKET');
    return this.transaction(ticket.run,doc=>{
      if(doc.arrival) {
        requireThat(doc.arrival.transfer===transfer,'TRAVEL_CONFLICT');
        return doc.arrival;
      }
      const route=doc.pkg.portals.arrivals.find(r=>r.branch==='main' && r.remote===from &&
        r.subject===ticket.subject && r.souvenir===ticket.souvenir);
      requireThat(route && doc.pkg.usage.allowed.includes('local-travel'),'ADMISSION_DENIED');
      const next=append(doc,route.action,'arrival');
      doc.arrival={transfer,world:next.world,at:next.at,source:ticket.source,from};
      this.schedule(doc,route.action,this.now());
      return doc.arrival;
    });
  }
  confirm(run,receipt) {
    return this.transaction(run,doc=>{
      requireThat(doc.ticket && receipt.transfer===doc.ticket.transfer &&
        receipt.world===doc.ticket.to && receipt.source===doc.ticket.source,'BAD_RECEIPT');
      doc.receipt=receipt;
      return receipt;
    });
  }
}
