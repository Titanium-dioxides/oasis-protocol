import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,copyFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {launch} from '../src/launch.js';

const editor=process.env.GODOT||(process.platform==='win32'?
  resolve('target/godot/Godot_v4.5.1-stable_win64_console.exe'):'godot');
const dir=mkdtempSync(join(tmpdir(),'oasis-interop-'));
let game,browser,peer,done;
try{
  game=await launch(dir);
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  const page=await browser.newPage({viewport:{width:840,height:540}});
  const errors=[],samples=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',async r=>{
    if(!r.url().endsWith('/spatial'))return;
    const data=await r.json().catch(()=>null);
    if(data?.peers?.length===1)samples.push(data.peers[0]);
  });
  await page.goto(game.url+'/#concourse');
  await page.waitForSelector('#space[data-level="1"][data-peers="0"]');
  writeFileSync(join(dir,'project.godot'),'config_version=5\n');
  copyFileSync('examples/interop/ConcourseProbe.gd',join(dir,'probe.gd'));
  peer=spawn(editor,['--headless','--path',dir,'--script','res://probe.gd','--',new URL(game.url).port],
    {windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:26000});
  let output='';
  peer.stdout.on('data',data=>{output+=data;});
  peer.stderr.on('data',data=>{output+=data;});
  done=new Promise(resolve=>{
    peer.once('error',e=>{output+=e.message;resolve(-1);});
    peer.once('close',resolve);
  });
  await Promise.race([page.waitForSelector('#space[data-peers="1"]',{timeout:14000}),
    done.then(code=>{throw Error('Godot exited early '+code+' '+output);})]);
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.querySelector('#space').dataset.position.split(',')[1])<7.5);
  await page.keyboard.up('w');
  assert.equal(await done,0,output);
  assert.match(output,/GODOT_SAW_BROWSER_MOVE/);
  await page.waitForSelector('#space[data-peers="0"]');
  assert(samples.length>=2&&samples.every(p=>p.id===samples[0].id));
  const dz=samples[0].z-Math.min(...samples.map(p=>p.z));
  assert(dz>.65,'Browser did not observe Godot motion');
  assert.deepEqual(errors,[]);
  console.log('PASS: Three.js ↔ Godot, Level 1. Browser observed '+dz.toFixed(2)+' m of peer motion. Godot verified browser motion. Leave confirmed.');
}finally{
  if(peer&&peer.exitCode===null)peer.kill();
  await done;
  await browser?.close();await game?.close();
  rmSync(dir,{recursive:true,force:true});
}
