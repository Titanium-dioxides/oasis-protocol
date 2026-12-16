import {studio} from '../examples/works/server.mjs';
import {chromium} from 'playwright';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import Ajv from 'ajv/dist/2020.js';
import schema from '../schema/execution.schema.json' with {type:'json'};
import doc from '../examples/works/sail.execution.json' with {type:'json'};

const conforms=new Ajv().compile(schema);
assert.ok(conforms(doc));assert.ok(!conforms({...doc,authority:'server'}));
const dir='target/execution/';
await mkdir(dir,{recursive:true});
const server=studio().listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/';
let browser;
try{
  browser=await chromium.launch({channel:process.env.WORKS_BROWSER||(process.platform==='win32'?'msedge':undefined),
    args:['--no-proxy-server']});
  const page=await browser.newPage({viewport:{width:1280,height:940},hasTouch:true});
  const messages=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{
    if(req.url()===base+'execution')messages.push(req.postData()?JSON.parse(req.postData()):{op:'offer'});
  });
  page.setDefaultTimeout(6500);
  const mode=name=>page.locator('.execution a').filter({hasText:name});
  const status=text=>page.locator('output').filter({hasText:text}).waitFor();
  const aim=async()=>{
    const box=await page.locator('canvas').boundingBox();
    const x=box.x+box.width*191/960,y=box.y+box.height*151/540;
    await page.touchscreen.tap(x,y);
    await page.mouse.click(x,y);
  };
  await page.goto(base+'#sail');
  await mode('本机').waitFor();
  await aim();await status('1/3');
  assert.equal(messages.length,0);
  await mode('服务器').click();
  await page.getByText(/服务器模拟.*ms/).waitFor();
  await status('0/3');
  await aim();await status('1/3');
  await page.locator('summary').click();
  await page.waitForFunction(()=>document.querySelectorAll('.list .on').length===18);
  assert.equal(await page.locator('.list span').filter({hasText:'服务器'}).count(),14);
  assert.equal(await page.locator('.list span').filter({hasText:'本机'}).count(),4);
  await page.screenshot({path:dir+'sail-server.png',fullPage:true});
  assert.deepEqual(messages.slice(0,2).map(m=>m.op),['offer','open']);
  const input=messages.filter(m=>m.op==='input');
  assert.ok(input.some(m=>m.input.target));
  input.forEach((m,i)=>{
    assert.equal(m.seq,i+1);
    assert.deepEqual(Object.keys(m.input).sort(),['axis','boost','target']);
  });
  await mode('本机').click();
  await page.getByText(/无状态上传/).waitFor();
  await status('0/3');
  await page.waitForTimeout(200);
  assert.equal(messages.at(-1).op,'leave');
  await page.setViewportSize({width:390,height:844});
  await mode('服务器').click();
  await page.getByText(/服务器模拟.*ms/).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:dir+'sail-mobile.png',fullPage:true});
  await page.route('**/execution',route=>route.abort());
  await page.getByText(/连接中断/).waitFor();
  await mode('本机').click();
  await page.getByText(/无状态上传/).waitFor();
  await aim();await status('1/3');
  assert.deepEqual(errors,[]);
  console.log('PASS local zero execution traffic, remote input/state, 14 + 4 components, leave, mobile, offline recovery');
}finally{await browser?.close();server.close();}
