import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {launchFleet} from '../sdk/world-runtime.js';

const dir=mkdtempSync(join(tmpdir(),'oasis-runtime-'));
const editor=process.env.GODOT??(process.platform==='win32'?
  resolve('target/godot/Godot_v4.5.1-stable_win64_console.exe'):'godot');
let app,browser,child;
try{
  if(!process.env.RUNTIME_TEST_URL)app=await launchFleet({dir});
  const url=app?.url??process.env.RUNTIME_TEST_URL;
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
    args:['--no-proxy-server','--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']});
  const page=await browser.newPage({viewport:{width:920,height:640}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,150));});
  page.setDefaultTimeout(18000);
  await page.goto(url);
  await page.waitForSelector('#space[data-world="oasis/afterglow"]');
  const withIdentity=process.argv.includes('--identity');
  if(withIdentity){
    await page.keyboard.press('Escape');await page.click('#identity-button');
    await page.fill('#nickname','远汐');
    await page.getByLabel('深海蓝').click();
    const archive=page.locator('fieldset').filter({hasText:'余晖档案馆'});
    await archive.getByLabel('昵称与外观').check();
    await archive.getByLabel('指南针').check();
    await page.click('#save-identity');
    await page.waitForFunction(()=>document.querySelector('#identity-button').textContent==='远汐');
  }
  async function approach(){
    await page.keyboard.down('w');
    try{await page.waitForSelector('#action:visible');}
    finally{await page.keyboard.up('w');}
    await page.waitForTimeout(400);
  }
  await approach();
  await page.keyboard.press('e');
  await page.waitForSelector('#space[data-world="oasis/stillwater"]');
  await page.locator('#action').waitFor({state:'hidden'});
  await approach();
  await page.keyboard.press('Escape');await page.click('#menu');
  await page.click('#handover');
  const code=await page.getByLabel('一次性交接码').inputValue();
  assert.equal(code.length,32);
  child=spawn(editor,['--headless','--path',resolve('engine/native'),'--','--server='+url,'--claim-test'],
    {windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:16000});
  let log='';
  child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
  const done=once(child,'close');
  child.stdin.end(code+'\n');
  const [status]=await done;
  assert.equal(status,0,log);
  assert.match(log,/OASIS_HANDOVER_OK/);
  if(withIdentity)assert.match(log,/OASIS_PLAYER_OK/);
  await page.getByText('已进入 Godot 原生客户端。',{exact:false}).waitFor();
  await page.goto(url+'/atlas');
  await page.waitForFunction(()=>document.querySelectorAll('article').length===3);
  await page.waitForFunction(()=>/[1-9]\d* 次跨客户端交接/.test(document.querySelector('#summary').textContent));
  if(process.env.RUNTIME_SHOT)await page.screenshot({path:process.env.RUNTIME_SHOT,fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('PASS Three.js → Godot, ownership switched, movement and leave confirmed. ATLAS reports 3 instances.');
}finally{
  if(child&&child.exitCode===null)child.kill();
  await browser?.close();await app?.close();
  rmSync(dir,{recursive:true,force:true});
}
