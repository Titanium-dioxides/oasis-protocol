// SPDX-License-Identifier: MIT
import {execFile} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {host} from '../../examples/native-worlds/server.mjs';
import {gallery} from '../../examples/unified/gallery.mjs';
import {serveUnified} from '../../sdk/unified-host.js';

if(!process.argv[2])throw Error('Use unity:pair -- <built project>');
const dir=resolve(process.argv[2]);
const logs=mkdtempSync(join(dir,'OasisPair-'));
console.log('Unity logs and captures:',logs);
const native=await host({port:0});
let museum;
const run=promisify(execFile);
async function player(role){
  const file=join(logs,role+'.log');
  const process=run(join(dir,'Build/OasisRamps.exe'),['-batchmode','-force-d3d11',
    '-screen-width','960','-screen-height','540','-logFile',file,
    '-oasisSmoke',new URL(native.url).port,'-oasisPair',role,new URL(museum.url).port],
    {cwd:dir,windowsHide:true,timeout:75000});
  await process;
  const log=readFileSync(file,'utf8');
  assert.ok(log.includes('OASIS_PAIR_OK '+role));
  assert.doesNotMatch(log,/OASIS_FAIL|\w+Exception:|ERROR: Shader/);
  const events=[...log.matchAll(/^OASIS_EVENT (.+)$/gm)].map(m=>m[1]);
  assert.deepEqual(events,role==='A'?['blue-light triggered','amber-light observed']:['blue-light observed','amber-light triggered']);
  const maps=['ramps','crypt'];
  const captures=maps.flatMap(map=>[role+'-'+map+'.png',role+'-'+map+'-open.png']);
  if(role==='A')captures.push('A-gallery.png');
  for(const name of captures){
    const png=readFileSync(join(logs,name));
    assert.equal(png.readUInt32BE(16),960);
    assert.equal(png.readUInt32BE(20),540);
  }
  for(const map of maps)assert.ok(!readFileSync(join(logs,role+'-'+map+'.png'))
    .equals(readFileSync(join(logs,role+'-'+map+'-open.png'))),'No visible gate change in '+map);
  return {role,pid:process.child.pid,events,captures,checks:[...log.matchAll(/^OASIS_CHECK (\S+)/gm)].map(m=>m[1])};
}
try{
  museum=await serveUnified({port:0,series:gallery,backend:'auto'});
  const results=await Promise.allSettled(['A','B'].map(player));
  for(const item of results)if(item.status==='rejected')throw item.reason;
  const players=results.map(r=>r.value);
  assert.notEqual(players[0].pid,players[1].pid);
  for(const server of [native,museum]){
    const stats=await (await fetch(server.url+'/stats')).json();
    assert.equal(stats.active,0);
  }
  const report={players,backend:native.backend,galleryBackend:museum.backend,remainingSessions:0};
  writeFileSync(join(logs,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log(report);
}finally{
  await Promise.all([native.close(),museum?.close()]);
}
