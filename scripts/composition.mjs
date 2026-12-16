import {chromium} from 'playwright';
import {startHub} from '../hub/server.js';
import {serveUnified} from '../sdk/index.js';
import {gallery} from '../examples/unified/gallery.mjs';
import {UNIFIED} from '../sdk/unified.js';
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'oasis-plan-')),out='target/component-studio';
mkdirSync(out,{recursive:true});
let hub,browser,p,game;
try{
  hub=await startHub({dir:join(dir,'hub'),registryDir:dir,port:0,adminPort:0});
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--no-proxy-server']});
  p=await browser.newPage({viewport:{width:1420,height:960}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(6000);
  await p.goto(hub.url+'/creator/');
  await p.getByRole('link',{name:'世界组件',exact:true}).click();
  const select=(name,value)=>p.getByRole('combobox',{name,exact:true}).selectOption(value);
  const focus=id=>p.locator('[data-focus="'+id+'"]').click();
  const button=name=>p.getByRole('button',{name,exact:true}).click();
  const shot=async name=>{
    await p.screenshot({path:out+'/'+name+'.png'});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await p.locator('#plan-preset').waitFor();
  await select('冲刺','required');
  await select('跳跃','required');
  await shot('desktop');
  await focus('world');
  await p.getByLabel('房间人数上限').fill('1');await p.keyboard.press('Tab');
  const [file]=await Promise.all([p.waitForEvent('download'),button('下载清单')]);
  const path=out+'/gallery.json';await file.saveAs(path);
  const composition=JSON.parse(readFileSync(path,'utf8'));
  assert.equal(composition.objects[0].config['net.room'].capacity,1);
  await select('程序化空间','required');
  await p.getByText(/同一对象存在互斥组件/).waitFor();
  assert(await p.locator('[data-plan=export]').isDisabled());
  await button('撤销');
  await select('世界模板','2');
  await p.getByText(/空间宿主需适配/).waitFor();
  assert.equal(await p.locator('[data-focus="player"]').count(),0);
  await p.setViewportSize({width:390,height:844});
  await shot('film-mobile');
  await p.locator('#plan-file').setInputFiles(path);
  await p.getByText('空间宿主支持所选组件').waitFor();
  await focus('player');
  assert.equal(await p.getByRole('combobox',{name:'跳跃',exact:true}).inputValue(),'required');
  await p.getByText('＋ 添加对象').click();
  await p.locator('#plan-add [name=scope]').selectOption('entity');
  await p.locator('#plan-add [name=id]').fill('train');
  await button('添加');await select('载具操控','required');
  await p.getByText(/空间宿主需适配/).waitFor();
  await shot('vehicle-mobile');
  assert.deepEqual(errors,[]);
  const series={...gallery,levels:gallery.levels.map(s=>({...s,composition}))};
  game=await serveUnified({series,backend:'js'});
  const send=async cmd=>{
    const r=await fetch(game.url+'/v2/spatial',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({...cmd,version:UNIFIED})});
    return r.json();
  };
  const first=await send({op:'enter',level:0});
  assert(first.settings.capabilities.includes('action.jump'));
  const second=await send({op:'enter',level:0});
  assert.equal(second.error,'SPACE_FULL');
  const jumped=await send({op:'step',session:first.session,seq:1,frame:first.frame,actions:{x:0,z:0,yaw:0,jump:true}});
  assert(jumped.self.motion.air);
  console.log('PASS browser editor, import, export, modal-free mobile, host room capacity and jump');
}catch(e){
  console.error((await p?.locator('body').innerText())?.slice(0,390));
  await p?.screenshot({path:out+'/failure.png'});throw e;
}finally{
  await game?.close();await browser?.close();await hub?.close();rmSync(dir,{recursive:true,force:true});
}
