// SPDX-License-Identifier: MIT
import {execFile} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {eventHost} from '../../examples/native-worlds/events.mjs';
import {gallery} from '../../examples/unified/gallery.mjs';
import {serveUnified} from '../../sdk/unified-host.js';

if(!process.argv[2])throw Error('Use unity:events -- <built project>');
const dir=resolve(process.argv[2]);
const logs=mkdtempSync(join(dir,'OasisEvents-'));
const file=join(logs,'player.log');
console.log('Unity native event logs:',logs);
const intents=[];
let closing,museum;
const events=await eventHost({onRequest:async body=>{
  intents.push(body);
  if(body.signal==='light')await sleep(2400);
  if(body.signal==='pass')closing=events.close();
}});
try{
  museum=await serveUnified({port:0,series:gallery,backend:'auto'});
  await promisify(execFile)(join(dir,'Build/OasisRamps.exe'),['-batchmode','-force-d3d11','-logFile',file,
    '-oasisEvents',new URL(events.url).port,new URL(museum.url).port],{cwd:dir,windowsHide:true,timeout:35000});
  const log=readFileSync(file,'utf8');
  assert.match(log,/OASIS_NATIVE_EVENTS_OK/);
  assert.doesNotMatch(log,/EVENT_FAILURE|\w+Exception:|ERROR: Shader/);
  assert.deepEqual(intents.map(m=>m.signal??m.op),['read','light','pass']);
  const latency={};
  for(const mode of ['native','pending','events','offline']){
    const samples=[...log.matchAll(/^EVENT_MS (\w+) ([\d.]+)$/gm)]
      .filter(m=>m[1]===mode).map(m=>Number(m[2])).sort((a,b)=>a-b);
    assert.equal(samples.length,32);
    latency[mode]={count:32,medianMs:(samples[15]+samples[16])/2,p95Ms:samples[30]};
  }
  const stats=await (await fetch(museum.url+'/stats')).json();
  assert.equal(stats.active,0);
  const report={latency,delayMs:2400,intents,restored:true,offline:true,remaining:stats.active};
  writeFileSync(join(logs,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(report);
}finally{
  await Promise.all([closing??events.close(),museum?.close()]);
}
