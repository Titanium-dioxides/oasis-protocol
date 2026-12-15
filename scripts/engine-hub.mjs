import {chromium} from 'playwright';
import {startHub} from '../hub/server.js';
import {engineIdentity,serveEngine,launch,readBuild} from '../sdk/index.js';
import {save} from '../sdk/package.js';
import {mkdtempSync,mkdirSync,rmSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';

const dir=mkdtempSync(join(tmpdir(),'oasis-hub-engine-'));
let hub,peer,game,browser,page;
try{
  const root=join(dir,'hub'),build=join(dir,'build');
  mkdirSync(build);
  const {manifest,pck}=readBuild('engine/demo');
  save(join(build,'manifest.json'),{...manifest,id:'orchard',title:'春日庭院'});
  copyFileSync(pck,join(build,'world.pck'));
  save(join(dir,'host.json'),engineIdentity(dir));
  peer=await serveEngine(build,{dir:join(dir,'node'),host:join(dir,'host.json')});
  save(join(dir,'peer.json'),peer.descriptor);
  mkdirSync(join(root,'trusted'),{recursive:true});
  save(join(root,'trusted/orchard.json'),peer.descriptor);
  hub=await startHub({dir:root,registryDir:dir,game:'http://127.0.0.1:1',port:0,adminPort:0});
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--no-proxy-server']});
  page=await browser.newPage({viewport:{width:1366,height:880}});
  page.setDefaultTimeout(8000);
  const click=name=>page.getByRole('button',{name,exact:true}).first().click();
  await page.goto(hub.url+'/creator/');
  await click('接入 Godot');
  await page.locator('#manifest').setInputFiles(join(build,'manifest.json'));
  await page.locator('#enginePeer').setInputFiles(join(dir,'peer.json'));
  await page.fill('#engineAuthor','Test Author');
  await page.fill('#engineDescription','Garden for tests');
  await page.check('#engineAgree');
  await click('提交引擎申请');
  await page.getByText('申请详情',{exact:true}).waitFor();
  await page.goto(hub.operator+'/creator/#review');
  await page.getByText('春日庭院').click();
  await click('通过审核');await click('发布到注册表');await click('确认写入');
  await page.getByText('已登记。',{exact:false}).waitFor();
  game=await launch(dir);
  const r=await fetch(game.url+'/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({run:'e'.repeat(32),op:'view'})});
  assert((await r.json()).portals.some(p=>p.world==='orchard'));
  console.log('OK: public manifest submission, operator review + publish, host discovery');
}catch(err){
  await page?.screenshot({path:'target/engine-hub-error.png'}).catch(()=>{});
  console.error(await page?.locator('#error').textContent({timeout:500}).catch(()=>''));throw err;
}finally{
  await browser?.close();await hub?.close();await game?.close();await peer?.close();
  rmSync(dir,{recursive:true,force:true});
}
