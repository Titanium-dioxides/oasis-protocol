// Local locomotion is independent of server polls and story progression.
export function advance(position,axis,yaw,seconds,room){
  const [x,z]=axis;
  if((!x&&!z)||seconds<=0)return;
  const length=4.6*Math.min(seconds,.1)/Math.max(1,Math.hypot(x,z));
  const dx=(x*Math.cos(yaw)+z*Math.sin(yaw))*length;
  const dz=(z*Math.cos(yaw)-x*Math.sin(yaw))*length;
  const [left,right,front,back]=room==='well'?[.43,3.57,1.9,13.45]:
    room==='mesh'?[-3.5,7.5,-1.15,16]:[-.58,5.15,room==='skypier'?-9.1:-26,16];
  function clear(px,pz){
    if(room==='fogharbor'&&px>1.2&&pz> -6.1&&pz< -1.05)return false;
    if(room==='skypier'&&Math.abs(pz+2)<.34&&Math.abs(px-3.12)<.34)return false;
    if(room==='fogharbor'||room==='skypier'){
      for(const pole of [-8,-18])if(Math.hypot(px-.24,pz-pole)<.37)return false;
    }
    return true;
  }
  // Small substeps keep thin obstacles solid at low frame rates. Slide along edges.
  const steps=Math.ceil(length/.11);
  for(let i=0;i<steps;i++){
    const nx=Math.min(right,Math.max(left,position.x+dx/steps));
    if(clear(nx,position.z))position.x=nx;
    const nz=Math.min(back,Math.max(front,position.z+dz/steps));
    if(clear(position.x,nz))position.z=nz;
  }
}

const defaultDirections={
  KeyW:'forward',KeyA:'left',KeyS:'back',KeyD:'right',
  ArrowUp:'forward',ArrowLeft:'left',ArrowDown:'back',ArrowRight:'right'
};
export function bindMovement(pad,enabled,send,direction=code=>defaultDirections[code]){
  const keys=new Map();
  function down(action){
    for(const current of keys.values())if(current===action)return 1;
    return 0;
  }
  let pointer=null,x=0,z=0;
  function emit(){
    const h=x+down('right')-down('left');
    const v=z+down('back')-down('forward');
    const d=Math.max(1,Math.hypot(h,v));
    send(h/d,v/d);
  }
  function release(){
    pointer=null;x=z=0;pad.firstElementChild.style.transform='';emit();
  }
  function stop(){keys.clear();release();}
  function move(e){
    if(e.pointerId!==pointer)return;
    if(!enabled())return stop();
    const r=pad.getBoundingClientRect();
    const dx=e.clientX-r.left-r.width/2,dz=e.clientY-r.top-r.height/2;
    const radius=r.width*.32;
    const distance=Math.hypot(dx,dz);
    const scale=distance<4?0:1/Math.max(radius,distance);
    x=dx*scale;z=dz*scale;
    pad.firstElementChild.style.transform='translate('+x*radius+'px,'+z*radius+'px)';
    emit();
  }
  pad.onpointerdown=e=>{
    if(pointer!==null||e.button!==0||!enabled())return;
    e.preventDefault();pointer=e.pointerId;pad.setPointerCapture(pointer);move(e);
  };
  pad.onpointermove=move;
  pad.onpointercancel=pad.onpointerup=pad.onlostpointercapture=e=>{if(pointer===e.pointerId)release();};
  window.addEventListener('keydown',e=>{
    const action=direction(e.code);
    if(!action||e.altKey||e.ctrlKey||e.metaKey||e.isComposing||!enabled())return;
    e.preventDefault();
    if(!e.repeat){keys.set(e.code,action);emit();}
  });
  window.addEventListener('keyup',e=>{if(keys.delete(e.code))emit();});
  window.addEventListener('blur',stop);
  document.addEventListener('visibilitychange',stop);
  document.addEventListener('focusin',()=>{if(!enabled())stop();});
  return stop;
}
