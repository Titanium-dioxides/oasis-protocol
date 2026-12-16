import {chromium} from 'playwright';
import {startHub} from '../hub/server.js';
import {launch} from '../src/launch.js';
import {install} from '../sdk/registry.js';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const root=mkdtempSync(join(tmpdir(),'hub-test-')),live=process.argv[2];
const out=live?'target/hub-live':'target/hub-local';
mkdirSync(out,{recursive:true});
let hub,game,browser,page;
try{
  if(!live){
    await install('layers/starport',root);
    game=await launch(root);
    hub=await startHub({dir:join(root,'hub'),registryDir:root,game:game.url,port:0,adminPort:0});
  }
  browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,args:['--no-proxy-server']});
  const errors=[];
  page=await browser.newPage({viewport:{width:1440,height:960}});
  page.on('pageerror',e=>errors.push(String(e)));
  page.setDefaultTimeout(8000);
  const click=label=>page.getByRole('button',{name:label,exact:true}).first().click();
  const see=label=>page.getByText(label,{exact:true}).first().waitFor();
  const shot=name=>page.screenshot({path:out+'/'+name+'.png',fullPage:true});
  await page.goto(live??hub.url+'/creator/');
  await see('星帆台');
  await shot('overview');
  await page.setViewportSize({width:390,height:844});
  await shot('mobile');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1360,height:880});
  const direct=await page.getByRole('button',{name:'用模板创作',exact:true}).count();
  if(!live)assert(direct,'Template must be available directly on the home page');
  if(direct){
    await click('用模板创作');
    await page.locator('[name=intro]').waitFor({state:'visible'});
    assert.equal(await page.locator('#config select').count(),0);
  }else{
    await click('提交世界');
    await page.getByText('使用星帆台模板').click();
  }
  await page.locator('[name=id]').fill('seaglass');
  await page.locator('[name=title]').fill('海玻璃岛');
  await page.locator('[name=entry]').fill('前往海玻璃岛');
  await page.locator('[name=creator]').fill('浪花工作室');
  if(direct)await page.locator('[name=intro]').fill('我是迟星，欢迎来到海玻璃岛。');
  else await page.locator('[name=description]').fill('拾起一枚漂流的海玻璃。');
  await shot('edit');
  await click(direct?'预览作品':'校验下一步');
  await see(direct?'预览与保存':'确认入口申请');
  await shot('confirm');
  if(!live){
    await see('我是迟星，欢迎来到海玻璃岛。');
    assert(await page.locator('#agree').isHidden());
    const [download]=await Promise.all([page.waitForEvent('download'),click('下载世界包')]);
    assert.equal(download.suggestedFilename(),'seaglass.oasis');
    const {bundle}=await import('../sdk/package.js');
    const pkg=bundle(await download.path());
    assert.equal(pkg.data.experience.dialogue.intro,'我是迟星，欢迎来到海玻璃岛。');
    assert.equal(pkg.data.world.credits[0].name,'浪花工作室');
    assert.equal(await page.evaluate(()=>localStorage.getItem('oasis-receipts')),null);
    await click('返回编辑');
    assert.equal(await page.locator('[name=title]').inputValue(),'海玻璃岛');
    await click('预览作品');
    await page.locator('details.apply summary').click();
    await page.locator('[name=description]').fill('拾起一枚漂流的海玻璃。');
    await page.locator('#agree').check();await click('提交申请');
    await see('申请已提交');
    await click('查看我的申请');await see('海玻璃岛');
    await page.reload();await see('待审核');
    const admin=await browser.newPage();
    admin.setDefaultTimeout(8000);
    await admin.goto(hub.operator+'/creator/#review');
    await admin.getByText('海玻璃岛').click();
    await admin.getByText('通过审核',{exact:true}).click();
    await admin.getByText('发布到注册表').click();
    await admin.getByText('确认写入').click();
    await admin.getByText('已登记。',{exact:false}).waitFor();
    await admin.screenshot({path:out+'/operator.png'});
    await page.reload();await see('已注册');
    await page.goto(hub.url+'/creator/#home');
    await click('导入世界包');
    await shot('upload');
    await page.locator('#file').setInputFiles({name:'seaglass.oasis',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg))});
    assert.equal(await page.locator('[name=intro]').inputValue(),'我是迟星，欢迎来到海玻璃岛。');
    await click('重新选择');
    await page.locator('#file').setInputFiles({name:'example.oasis',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle('layers/starport')))});
    await page.locator('[name=id]').waitFor();
    assert.equal(await page.locator('[name=id]').inputValue(),'starport');
    await page.locator('[name=host]').selectOption('remote');
    assert.equal(await page.locator('#peer').isVisible(),true);
    await game.close();game=await launch(root);
    const r=await fetch(game.url+'/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op:'view',run:'9'.repeat(32)})});
    assert.ok((await r.json()).catalog.some(w=>w.node==='seaglass'));
  }
  assert.deepEqual(errors,[]);
  console.log(live?'Public preview without submission passed':'Hub browser submission, approval, registration, host restart passed');
} catch(err){
  console.log(await page?.locator('body').innerText().catch(()=>null));
  await page?.screenshot({path:out+'/failure.png'}).catch(()=>{});
  throw err;
}finally{
  await browser?.close();await hub?.close();await game?.close();rmSync(root,{recursive:true,force:true});
}
