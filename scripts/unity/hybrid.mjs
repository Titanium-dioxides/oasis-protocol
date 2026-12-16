// SPDX-License-Identifier: MIT
import {execFile} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {host} from '../../examples/native-worlds/server.mjs';
import {negotiate} from '../../sdk/execution.js';
import manifest from '../../examples/native-worlds/ramps.hybrid.json' with {type:'json'};

if(!process.argv[2])throw Error('Use unity:hybrid -- <built project>');
const dir=resolve(process.argv[2]);
const logs=mkdtempSync(join(dir,'OasisHybrid-'));
console.log('Unity hybrid logs:',logs);
const selection=negotiate(manifest,{device:['unity.character','unity.prediction'],server:['unified.v2'],
  online:true,allowRemote:true,requireServer:true,request:'hybrid'});
const native=await host({port:0});
const oneWayMs=30,stallMs=650;
async function player(role){
  let joins=0,stalls=0,drops=0,requests=0,leaves=0;
  const proxy=createServer(async(req,res)=>{
    try{
      assert.equal(req.url,'/v2/spatial');
      assert.equal(req.method,'POST');
      let body='';
      for await(const chunk of req)body+=chunk;
      const message=JSON.parse(body);
      assert.ok(['enter','step','use','leave'].includes(message.op));
      if(message.op==='enter')joins++;
      if(message.op==='leave')leaves++;
      if(message.op==='step' && joins===2){
        drops++;
        res.writeHead(503).end('{"error":"TEST_OFFLINE"}');
        return;
      }
      if(message.actions){
        assert.ok(Math.hypot(message.actions.x,message.actions.z)<=1.0001);
        assert.ok(!('pose' in message || 'self' in message || 'position' in message.actions));
      }
      requests++;
      await sleep(oneWayMs);
      const response=await fetch(native.url+req.url,{method:'POST',headers:{'content-type':'application/json'},body});
      const data=await response.text();
      if(message.actions?.stop && !stalls){stalls++;await sleep(stallMs);}
      await sleep(oneWayMs);
      res.writeHead(response.status,{'content-type':'application/json'}).end(data);
    }catch(error){
      console.error(error.message);
      res.writeHead(500).end();
    }
  });
  proxy.listen(0,'127.0.0.1');
  await once(proxy,'listening');
  const file=join(logs,role+'.log');
  try{
    const child=promisify(execFile)(join(dir,'Build/OasisRamps.exe'),['-batchmode','-force-d3d11',
      '-screen-width','960','-screen-height','540','-logFile',file,
      '-oasisSmoke',String(proxy.address().port),'-oasisPair',role,new URL(native.url).port,'-oasisHybrid'],
      {cwd:dir,windowsHide:true,timeout:60000});
    await child;
    const log=readFileSync(file,'utf8');
    assert.ok(log.includes('OASIS_PAIR_OK '+role));
    assert.doesNotMatch(log,/OASIS_FAIL|\w+Exception:|ERROR: Shader/);
    assert.equal(joins,2);
    assert.equal(leaves,2);
    assert.equal(drops,1);
    assert.equal(stalls,role==='A'?1:0);
    const checks=[...log.matchAll(/^OASIS_CHECK (\S+)/gm)].map(m=>m[1]);
    const events=[...log.matchAll(/^OASIS_EVENT (.+)$/gm)].map(m=>m[1]);
    assert.deepEqual(events,role==='A'?['blue-light triggered','amber-light observed']:['blue-light observed','amber-light triggered']);
    let timing;
    if(role==='A'){
      const samples=[...log.matchAll(/^HYBRID_MS ([\d.]+) ([\d.]+) ([\d.]+)/gm)]
        .map(m=>m.slice(1).map(Number));
      assert.equal(samples.length,7);
      for(const [first,ack,drift] of samples)assert.ok(first<ack&&drift<.035);
      const median=i=>samples.map(row=>row[i]).sort((a,b)=>a-b)[3];
      timing={count:samples.length,medianLocalMs:median(0),medianConfirmedMs:median(1),
        maxSettledErrorMetres:Math.max(...samples.map(row=>row[2])),samples};
    }
    return {role,pid:child.child.pid,requests,stalls,drops,checks,events,timing};
  }finally{
    proxy.close();
  }
}
try{
  const results=await Promise.allSettled(['A','B'].map(player));
  for(const result of results)if(result.status==='rejected')throw result.reason;
  const players=results.map(result=>result.value);
  assert.notEqual(players[0].pid,players[1].pid);
  const stats=await (await fetch(native.url+'/stats')).json();
  assert.equal(stats.active,0);
  const report={profile:selection.profile.id,backend:native.backend,oneWayMs,stallMs,players,remaining:stats.active};
  writeFileSync(join(logs,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.dir(report,{depth:5});
}finally{await native.close();}
