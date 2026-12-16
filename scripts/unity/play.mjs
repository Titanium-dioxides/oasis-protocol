// SPDX-License-Identifier: MIT
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {host} from '../../examples/native-worlds/server.mjs';
import {gallery} from '../../examples/unified/gallery.mjs';
import {serveUnified} from '../../sdk/unified-host.js';
import {UNIFIED} from '../../sdk/unified.js';
import {eventHost} from '../../examples/native-worlds/events.mjs';
import {VERSION as EVENTS} from '../../sdk/events.js';

if(!process.argv[2])throw Error('Use unity:play -- <built project>');
const player=resolve(process.argv[2],'Build/OasisRamps.exe');
if(!existsSync(player))throw Error('Build the Windows player with unity:check first.');
const owned=[];
const publicHybrid=process.argv.includes('--public-hybrid');
const remote='http://39.107.55.140:4173/hybrid/';
async function ready(port,create,expected){
  const url='http://127.0.0.1:'+port;
  try{
    owned.push(await create());
  }catch(error){
    if(error.code!=='EADDRINUSE')throw error;
  }
  const events=expected==='beacon';
  const response=await fetch(url+(events?'/events':'/.well-known/oasis-unified.json'),{redirect:'error',signal:AbortSignal.timeout(3000)});
  const info=await response.json();
  if(!response.ok || (events?info.version!==EVENTS||info.world!=='ramps'||info.profile!==expected:
      info.version!==UNIFIED||info.worlds?.[0]?.settings?.world!==expected))
    throw Error('Unexpected world on '+url);
  console.log(expected,url);
}
try{
  const check=process.argv.includes('--check-only');
  if(publicHybrid){
    const info=await (await fetch(remote+'.well-known/oasis-unified.json',
      {redirect:'error',signal:AbortSignal.timeout(6000)})).json();
    if(info.version!==UNIFIED||info.worlds?.[0]?.settings?.world!=='native/ramps')throw Error('Hybrid unavailable');
    console.log('Public F9 Hybrid',remote);
  }
  const skipMaps=process.argv.includes('--skip-maps');
  for(const [port,start,world] of [
    [4337,()=>eventHost({port:4337}),'beacon'],
    [4336,()=>host({port:4336}),'native/ramps'],
    [4322,()=>serveUnified({port:4322,series:gallery,backend:'auto'}),'museum/lobby']
  ]){
    if(skipMaps && world==='native/ramps')continue;
    try{await ready(port,start,world);}
    catch(error){
      if(check||error.message.startsWith('Unexpected world'))throw error;
      console.warn(world,'unavailable:',error.message);
    }
  }
  console.log('F8 Native events / E Light or pass / F7 Gallery'+(skipMaps?'':' / F6 Shared maps / F9 Hybrid'));
  if(!process.argv.includes('--check-only')){
    const app=spawn(player,['-screen-fullscreen','0','-screen-width','1280','-screen-height','720',
      ...(publicHybrid?['-oasisHybridServer',remote]:[])],{stdio:'ignore'});
    const [code]=await once(app,'exit');
    process.exitCode=code??1;
  }
}finally{
  await Promise.all(owned.map(server=>server.close()));
}
