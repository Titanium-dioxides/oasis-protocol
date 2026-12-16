import {chromium} from 'playwright';
import {startHub} from '../hub/server.js';
import {launch,bundle} from '../sdk/index.js';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dir=mkdtempSync(join(tmpdir(),'oasis-components-')),out='target/component-examples';
mkdirSync(out,{recursive:true});
let browser,hub;
try{
  hub=await startHub({dir:join(dir,'hub'),registryDir:dir,port:0,adminPort:0});
  browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,args:['--no-proxy-server']});
  for(const silent of [false,true]){
    const id=silent?'watchman':'empty_port',title=silent?'守门人':'空港';
    const p=await browser.newPage({viewport:silent?{width:1360,height:960}:{width:390,height:844}});
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(12000);
    const click=name=>p.getByRole('button',{name,exact:true}).first().click();
    const shot=name=>p.screenshot({path:out+'/'+id+'-'+name+'.png'});
    let game;
    try{
      await p.goto(hub.url+'/creator/');
      await click('用模板创作');
      for(const [k,v] of Object.entries({id,creator:'绿洲示例',title,entry:'前往'+title}))await p.locator('[name='+k+']').fill(v);
      await click('编排角色与剧情');await click('角色 NPC');
      if(!silent)await click('移除角色');
      else{
        await p.getByLabel('姓名').fill('守门人');
        await p.getByRole('combobox',{name:'对话方式'}).selectOption('silent');
      }
      await shot('cast');
      await click('场景与事件');
      await p.getByRole('textbox',{name:'场景描述'}).fill('风穿过长廊，铁门正在缓缓打开。');
      if(silent){
        await p.getByLabel('触发方式').selectOption('time');
        await p.getByLabel('执行者').selectOption('sailor@1');
        await p.getByLabel('事件名称').fill('打开铁门');
        await p.getByLabel('等待秒数').fill('2');
      }
      await click('试演剧情');
      assert.equal(await p.locator('[data-change=talk]').count(),0);
      if(silent)await click('快进 2 秒 · 守门人 · 打开铁门');
      await click('完成编辑');
      assert.equal(await p.locator('[name=intro]').count(),0);
      await click('预览作品');
      const [file]=await Promise.all([p.waitForEvent('download'),click('下载世界包')]);
      const path=out+'/'+id+'.oasis';
      await file.saveAs(path);
      const {world,experience}=bundle(path).data;
      assert.equal(world.capabilities.length,0);
      assert.equal(experience.npcs.length,Number(silent));
      await p.keyboard.press('Escape');await click('导入世界包');
      await p.locator('#file').setInputFiles(path);await click('编排角色与剧情');await click('角色 NPC');
      if(silent)assert.equal(await p.getByRole('combobox',{name:'对话方式'}).inputValue(),'silent');
      else await p.getByText('无 NPC 世界').waitFor();
      game=await launch(join(dir,id),0,undefined,path);
      await p.goto(game.url+'/journey');
      await click('交还铜钥匙');await click('登车去云汀站 →');await click('前往'+title);
      await p.getByText('风穿过长廊，铁门正在缓缓打开。').waitFor();
      assert(!await p.getByRole('button',{name:/交谈|询问/}).count());
      const post=(op,extra)=>p.evaluate(async({op,extra})=>{
        const r=await fetch('/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,run:localStorage.getItem('oasis-v1'),...extra})});
        return {ok:r.ok,data:await r.json()};
      },{op,extra});
      assert(!(await post('talk',{character:'sailor@1',text:'你好'})).ok);
      if(!silent)await click('把车票折成帆');
      else await p.getByText(/等待守门人/).waitFor();
      await p.getByText('追赶黎明',{exact:true}).first().waitFor();
      const {data}=await post('export',{stop:id});
      assert.equal(data.pkg.branches[0].events.at(-1).actor,silent?'sailor':'traveler');
      assert.deepEqual(errors,[]);
      console.log('PASS',id,'editor, import, runtime, blocked talk and replay actor');
    }catch(err){
      await shot('failure');console.error((await p.locator('body').innerText()).slice(-330));throw err;
    }finally{await p.close();await game?.close();}
  }
}finally{
  await browser?.close();await hub?.close();rmSync(dir,{recursive:true,force:true});
}
