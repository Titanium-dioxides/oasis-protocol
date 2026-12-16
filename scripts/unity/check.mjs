// SPDX-License-Identifier: MIT
import {existsSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {host} from '../../examples/native-worlds/server.mjs';

const [project,editor=process.env.UNITY_EDITOR]=process.argv.slice(2);
if(!project||!editor)throw Error('Use unity:check -- <unity:stage copy> <Unity.exe>');
const dir=resolve(project);
for(const path of [editor,join(dir,'Assets/Editor/OasisBuild.cs'),join(dir,'Assets/OasisSmoke.cs')])
  if(!existsSync(path))throw Error('Missing '+path);
if(existsSync(join(dir,'Temp/UnityLockfile')))throw Error('Close the staged project before building');
const logs=mkdtempSync(join(dir,'OasisCheck-'));
console.log('Unity logs:',logs);
const build=join(logs,'build.log'),play=join(logs,'player.log');
const read=path=>existsSync(path)?readFileSync(path,'utf8'):'';
const run=promisify(execFile);
const options={windowsHide:true,cwd:dir,maxBuffer:8*1024*1024};
try{
  await run(resolve(editor),['-batchmode','-nographics','-quit','-accept-apiupdate',
    '-projectPath',dir,'-buildTarget','Win64','-executeMethod','OasisBuild.Windows','-logFile',build],
    {...options,timeout:900000});
  if(!read(build).includes('OASIS_BUILD_OK'))throw Error('No confirmed Unity build');
}catch(error){
  if(/No valid Unity Editor license/i.test(read(build))){
    console.error('Unity requires license activation in Unity Hub. Activate the installed editor and retry.');
    process.exit(1);
  }
  console.error(read(build).split(/\r?\n/).filter(l=>/error|exception|no valid|failed/i.test(l)).slice(-12).join('\n'));
  throw error;
}

if(process.argv.includes('--build-only')){
  console.log('Unity build complete',join(dir,'Build/OasisRamps.exe'));
  process.exit(0);
}
const server=await host({port:0});
let closing,done=false;
const close=()=>closing??=server.close();
const player=run(join(dir,'Build/OasisRamps.exe'),['-batchmode','-nographics','-logFile',play,
  '-oasisSmoke',new URL(server.url).port],{...options,timeout:90000}).finally(()=>{done=true;});
try{
  await Promise.all([player,(async()=>{
    while(!done){
      if(read(play).includes('OASIS_CHECK disconnect')){await close();break;}
      await delay(150);
    }
  })()]);
  const log=read(play);
  if(!closing||!log.includes('OASIS_PLAYER_OK')||!log.includes('OASIS_ZERO_SESSIONS')||
      /OASIS_FAIL|\w+Exception:/.test(log))throw Error('Incomplete Unity player test');
  const result={editor:read(build).match(/OASIS_BUILD_OK (\S+)/)?.[1],backend:server.backend,
    clients:2,processes:1,headless:true,checks:[...log.matchAll(/OASIS_CHECK (\S+)/g)].map(m=>m[1]),
    cleanLeave:true,restoredAfterDisconnect:true};
  writeFileSync(join(logs,'report.json'),JSON.stringify(result,null,2)+'\n');
  console.log(result);
}catch(error){
  console.error(read(play).split(/\r?\n/).filter(l=>/OASIS|Exception|error/i.test(l)).slice(-16).join('\n'));
  throw error;
}finally{await close();}
