import {chromium} from 'playwright';
import {startHub} from '../hub/server.js';
import {launch,bundle,readStory} from '../sdk/index.js';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';

const dir=mkdtempSync(join(tmpdir(),'oasis-story-'));
const ai=process.argv.includes('--ai');
const out=ai?'target/story-ai':'target/story-local';
mkdirSync(out,{recursive:true});
let browser,hub,game,p,mock;
const queries=[];
const persona='夜班邮差，喜欢用潮汐打比方，只用短句。';
try{
  hub=await startHub({dir:join(dir,'hub'),registryDir:dir,port:0,adminPort:0});
  browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,args:['--no-proxy-server']});
  p=await browser.newPage({viewport:{width:1360,height:925}});
  p.setDefaultTimeout(12000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const click=name=>p.getByRole('button',{name,exact:true}).first().click();
  const fill=(name,value)=>p.getByRole('textbox',{name,exact:true}).fill(value);
  const see=text=>p.getByText(text,{exact:true}).first().waitFor();
  const shot=async name=>{
    await p.screenshot({path:out+'/'+name+'.png'});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+1)));
  };
  await p.goto(hub.url+'/creator/');
  await click('用模板创作');
  for(const [k,v] of Object.entries({id:'sea_post',creator:'潮汐工作室',title:'海上邮局',entry:'乘纸船去寄信'}))
    await p.locator('[name='+k+']').fill(v);
  await click('编排角色与剧情');
  await click('角色 NPC');
  await click('添加角色');
  await fill('姓名','小满');
  await fill('身份','海上邮差');
  if(ai){
    await p.getByRole('combobox',{name:'对话方式'}).selectOption('ai');
    await fill('角色设定与说话风格（可选）',persona);
  }
  await fill('自我介绍','我是小满，负责这里的夜班。');
  await fill('默认提示','看看信封上的邮戳。');
  await shot('cast');
  await click('场景与事件');
  await p.getByLabel('触发方式').selectOption('time');
  await fill('等待秒数','2');
  await click('编辑下一幕 →');
  await click('新建分支与结局');
  await fill('场景名称','最后一封信');
  await fill('进入场景时的台词','这封信终于等到了你。');
  await p.getByLabel('说话角色').selectOption('npc_1@1');
  await p.getByText('专属回答与镜头').click();
  await fill('本幕专属回答（选填）','信里藏着一枚日出。');
  await fill('导出分镜时的镜头描述','信封打开，天亮了。');
  await p.getByLabel('当前场景').selectOption('ready');
  await p.getByLabel('选项文字').last().fill('领取信件');
  await shot('events');
  await click('试演剧情');
  await click('快进 2 秒 · 把车票折成帆');
  await click('领取信件');
  await click('给我提示');
  await see('信里藏着一枚日出。');
  await click('退回上一幕');await click('追赶黎明');
  await see('已抵达结局');
  await p.setViewportSize({width:390,height:844});
  await click('退回上一幕');await shot('mobile');
  await click('修改这一幕');await shot('mobile-events');
  await click('完成编辑');
  await click('预览作品');
  await see('2 名角色 · 5 幕 · 4 个事件');
  const [file]=await Promise.all([p.waitForEvent('download'),click('下载世界包')]);
  const path=out+'/sea_post.oasis';
  await file.saveAs(path);
  const story=readStory(bundle(path).data);
  assert.equal(story.scenes[0].events[0].delay,2);
  assert.equal(story.scenes.at(-1).speaker,'npc_1@1');
  await p.keyboard.press('Escape');
  await click('导入世界包');
  await p.locator('#file').setInputFiles(path);
  await click('编排角色与剧情');
  await p.getByLabel('当前场景').selectOption('scene_1');
  assert.equal(await p.getByLabel('场景名称').inputValue(),'最后一封信');
  await click('角色 NPC');
  await p.getByLabel('角色名单').selectOption('npc_1@1');
  assert.equal(await p.getByLabel('姓名').inputValue(),'小满');
  if(ai)assert.equal(await p.getByRole('textbox',{name:'角色设定与说话风格（可选）'}).inputValue(),persona);
  await click('场景与事件');
  await p.getByLabel('当前场景').selectOption('waiting');
  await click('插入一幕');
  await fill('场景名称','过渡');
  await click('试演剧情');
  await click('快进 2 秒 · 把车票折成帆');
  await click('继续');
  await p.getByRole('button',{name:'领取信件'}).waitFor();
  await click('修改这一幕');
  await click('新建场景');
  await click('完成编辑');
  await p.getByText(/从开场到不了/).waitFor();
  await click('删除场景');
  await click('完成编辑');
  await see('2 名角色 · 6 幕 · 3 个结局');
  if(ai){
    await click('预览作品');
    await p.locator('details.apply summary').click();
    await p.locator('[name=description]').fill('测试角色与剧情的导入和提交');
    await p.locator('#agree').check();
    await click('提交申请');
    await see('申请已提交');
  }
  await p.setViewportSize({width:1360,height:925});
  if(ai){
    mock=createServer(async(req,res)=>{
      let body='';for await(const chunk of req)body+=chunk;
      queries.push(JSON.parse(body));
      if(queries.length>2){res.writeHead(503);res.end();return;}
      res.end(JSON.stringify({choices:[{message:{content:queries.length===1?'潮水刚送到一封信。':'是从灯塔寄出的。'}}]}));
    });
    await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));
    delete process.env.OASIS_CHAT_API_KEY;
    process.env.OASIS_CHAT_MODEL_sea_post='test-chat';
    process.env.OASIS_CHAT_URL='http://127.0.0.1:'+mock.address().port+'/v1/chat/completions';
  }
  game=await launch(join(dir,'game'),0,undefined,path);
  await p.goto(game.url+'/journey');
  await click('交还铜钥匙');await click('登车去云汀站 →');await click('乘纸船去寄信');
  await see('无风港 · 等待启航 · 等待「把车票折成帆」');
  await click('领取信件');
  await see('这封信终于等到了你。');
  await click('与角色交谈');
  assert.equal(await p.locator('#npc').inputValue(),'npc_1@1');
  if(ai){
    assert(await p.locator('#chatNotice').isVisible());
    await p.fill('#question','有信吗？');await click('发送');await see('潮水刚送到一封信。');
    await p.getByText(/AI 对话 · main@/).waitFor();
    await shot('answer');
    await click('与角色交谈');
    await p.fill('#question','哪里寄的？');await click('发送');await see('是从灯塔寄出的。');
    assert.equal(queries[0].model,'test-chat');
    assert(queries[0].messages[0].content.includes(persona));
    assert(queries[0].messages[0].content.includes('最后一封信'));
    assert(!queries[0].messages[0].content.includes(story.actors[0].intro));
    assert.deepEqual(queries[1].messages.slice(1).map(m=>m.content),['有信吗？','潮水刚送到一封信。','哪里寄的？']);
    await click('与角色交谈');
  }
  await p.fill('#question','提示');await click('发送');await see('信里藏着一枚日出。');
  if(ai)await see('AI 暂不可用 · 预设台词');
  await click('与角色交谈');
  await p.locator('#npc').selectOption('sailor@1');
  assert(await p.locator('#chatNotice').isHidden());
  await p.fill('#question','你是谁？');await click('发送');await see(story.actors[0].intro);
  if(ai)assert.equal(queries.length,3);
  await p.reload();await see('这封信终于等到了你。');
  await shot('journey');
  assert.deepEqual(errors,[]);
  if(ai)console.log('PASS: Chat Completions fixture, persona, follow-up, offline fallback, scripted bypass');
  console.log('PASS: multi-NPC authoring, rehearsal, timer, branches, round trip, journey and reload');
}catch(err){
  console.error((await p?.locator('body').innerText())?.slice(-540));
  await p?.screenshot({path:out+'/failure.png'});
  throw err;
}finally{
  await browser?.close();await hub?.close();await game?.close();mock?.close();rmSync(dir,{recursive:true,force:true});
}
