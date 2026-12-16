// Original piano miniature. The answering phrase occupies seconds 32 through 36.
export const duration=44;
const melody=[76,74,72,67,69,72,74,71,72,76,79,81,79,76,74,72];
const roots=[48,45,41,43,48,45,41,43,45,41,48,43,41,43,45,43,48,41,43,48];
export const response=[72,76,79,76];
export function score(answer){
  const events=[];
  const note=(at,key,level=1,tail=1.8)=>events.push({at,key,level,tail});
  for(let i=0;i<20;i++){
    const t=i*2;
    if(t>=32&&t<36||t===18)continue;
    const n=roots[i],soft=t>=20?.65:.8;
    note(t,n,soft*.7,2.7);note(t+.52,n+7,.34);note(t+1,n+12,.4);note(t+1.52,n+7,.25);
    if(t<16||t>=24&&t<32){
      note(t+.035,melody[(i*2)%16],soft);
      note(t+1.04,melody[(i*2+1)%16],soft*.75);
    }
  }
  if(answer)response.forEach((k,i)=>note(32+i,k,.98,2.55));
  [48,55,60,64,72].forEach((k,i)=>note(40+.073*i,k,.46,3.7));
  return events.sort((a,b)=>a.at-b.at);
}
export function strike(samples,rate,at,key,level,tail){
  const start=Math.round(at*rate),f=440*Math.pow(2,(key-69)/12),n=Math.min(samples.length-start,Math.floor(rate*tail));
  for(let i=0;i<n;i++){
    const t=i/rate,w=t*f*2*Math.PI,g=(1-Math.exp(-330*t))*Math.exp(-t*3.9/tail)*Math.min(1,(n-i)/(.09*rate));
    const v=Math.sin(w)+.43*Math.sin(w*1.002)+.33*Math.sin(2.002*w)*Math.exp(-t*2.3)+.17*Math.sin(w*3.008)*Math.exp(-t*4)+.12*Math.sin(w*5.02)*Math.exp(-t*12);
    samples[start+i]+=g*v*level*.19;
  }
}
export function audioTrack(answer,rate=44100){
  const samples=new Float32Array(duration*rate);
  for(const e of score(answer))strike(samples,rate,e.at,e.key,e.level,e.tail);
  let a=0,b=0,seed=19;
  for(let i=0;i<samples.length;i++){
    const t=i/rate;
    seed=seed*16807%2147483647;
    const noise=seed/1073741824-1;
    a=.985*a+.015*noise;b=.96*b+.04*noise;
    samples[i]+=(.012*noise*(t>=20&&t<40?1:0)+(a-b)*(.05+.025*Math.sin(t*1.24)))*Math.min(1,(duration-t)/2);
  }
  return samples;
}
export function player(){
  let context,gain,sources=[],offset=0,started=false;
  function open(){
    if(!context){
      context=new AudioContext();gain=context.createGain();gain.gain.value=.8;gain.connect(context.destination);
    }
    if(context.state!=='running')context.resume().catch(()=>{});
  }
  function sound(samples,rate,delay=0,skip=0){
    const buffer=context.createBuffer(1,samples.length,rate);
    buffer.copyToChannel(samples,0);
    const s=context.createBufferSource();s.buffer=buffer;s.connect(gain);
    s.start(context.currentTime+delay,skip);sources.push(s);
    s.onended=()=>{sources=sources.filter(v=>v!==s);};
  }
  function playNotes(notes,t){
    for(const e of notes){
      const len=e.tail||1.2;
      if(e.at+len<=t)continue;
      const sample=new Float32Array(Math.ceil(24000*len));
      strike(sample,24000,0,e.key,e.level??.65,len);
      sound(sample,24000,Math.max(0,e.at-t),Math.max(0,t-e.at));
    }
  }
  function stop(){for(const s of sources)s.stop();sources=[];started=false;}
  return {open,stop,playNotes,
    start(t,answer){stop();open();offset=context.currentTime-t;started=true;playNotes(score(answer),t);},
    get time(){return started?context.currentTime-offset:0;},
    volume(v){if(gain)gain.gain.value=v;},
    pause(){return context?.suspend();},
    close(){stop();context?.close().catch(()=>{});}
  };
}
