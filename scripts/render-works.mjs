import {studio} from '../examples/works/server.mjs';
import {audioTrack,duration} from '../examples/works/music.js';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile,unlink} from 'node:fs/promises';

const dir='target/works',fps=24,pcm=dir+'/audio-'+process.pid+'.pcm';
await mkdir(dir,{recursive:true});
const server=studio().listen(0,'127.0.0.1');
await once(server,'listening');
let browser,encoder;
try{
  browser=await chromium.launch({channel:process.env.WORKS_BROWSER||'msedge',args:['--no-proxy-server']});
  const p=await browser.newPage();
  await p.goto('http://127.0.0.1:'+server.address().port+'/program.json');
  await p.evaluate(async()=>{
    const {create,film}=await import('/engine.js'),{paint}=await import('/paint.js');
    const s=await create((await (await fetch('/program.json')).json())[0]);
    const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
    window.frame=t=>{
      film(s,t);
      if(t>=25&&!s.answer)s.call('action.choose');
      paint(canvas,s);
      return canvas.toDataURL('image/jpeg',.94).split(',')[1];
    };
  });
  await writeFile(pcm,Buffer.from(audioTrack(true).buffer));
  encoder=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-i','pipe:0',
    '-f','f32le','-ar','44100','-ac','1','-i',pcm,'-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-preset','veryfast',
    '-c:a','aac','-b:a','192k','-movflags','+faststart','-shortest',dir+'/four-beats.mp4'],{stdio:['pipe','ignore','inherit']});
  const done=once(encoder,'close');
  for(let i=0;i<duration*fps;i+=8){
    const frames=await p.evaluate(([start,fps])=>Array.from({length:8},(_,j)=>window.frame((start+j)/fps)),[i,fps]);
    for(const jpeg of frames)if(!encoder.stdin.write(Buffer.from(jpeg,'base64')))await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();
  if((await done)[0]!==0)throw Error('ffmpeg failed');
  console.log(dir+'/four-beats.mp4');
}finally{
  encoder?.stdin.destroy();server.close();await browser?.close();await unlink(pcm).catch(()=>{});
}
