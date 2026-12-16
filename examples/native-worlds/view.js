import * as T from './three.module.js';
import {body,drive,simulate} from './motion.js';
import {walk} from './spatial.js';
const $=q=>document.querySelector(q);
const renderer=new T.WebGLRenderer({antialias:true}),scene=new T.Scene(),camera=new T.PerspectiveCamera(72,1,.04,115);
const panel=$('section'),play=$('#play'),hint=$('#action'),status=$('output'),canvas=renderer.domElement;
document.body.prepend(canvas);
renderer.setPixelRatio(Math.min(1.65,devicePixelRatio));
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
resize();window.addEventListener('resize',resize);
const sun=new T.DirectionalLight(0xffdfb0,2.65);
sun.position.set(-13,16,7);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
Object.assign(sun.shadow.camera,{left:-24,right:24,top:24,bottom:-24,near:.1,far:66});
sun.shadow.normalBias=.024;
scene.add(new T.HemisphereLight(0xfff9ee,0x507698,1.85),sun);
const sky=new T.Mesh(new T.SphereGeometry(89,36,25),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:{top:{value:new T.Color()},base:{value:new T.Color()}},
  vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform vec3 base,top; varying vec3 dir;
    void main(){
      vec3 d=normalize(dir);
      float glow=pow(max(dot(d,normalize(vec3(.62,.27,-1.))),0.),80.);
      vec3 c=mix(base,top,smoothstep(-.08,.85,d.y))+glow*vec3(.58,.39,.16);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
}));
scene.add(sky);
const root=new T.Group(),people=new T.Group();
scene.add(root,people);
const cube=new T.BoxGeometry(),orb=new T.SphereGeometry(.31,32,24),lens=new T.TorusGeometry(.42,.025,8,48);
const mats=new Map();
function put(parent,x,y,z,w,h,d,color,geo=cube){
  if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.76}));
  const obj=new T.Mesh(geo,mats.get(color));
  obj.castShadow=h>.05;obj.receiveShadow=true;
  obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj;
}
let guide,ring,gate,halo,session,frame,known,seq=0,yaw=0,pitch=0,focus='',jump=false,use='',closed=false,running=false;
const keys=new Set(),goal=new T.Vector3();
let map,motor=body(),received=0;
const predicted={x:0,z:0};
function input(){
  const d=k=>Number(keys.has(k)),right=d('KeyD')-d('KeyA'),front=d('KeyW')-d('KeyS');
  const norm=Math.max(1,Math.hypot(right,front));
  return {x:(right*Math.cos(yaw)-front*Math.sin(yaw))/norm,z:(-front*Math.cos(yaw)-right*Math.sin(yaw))/norm,
    yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),pitch,jump,stop:!running};
}
function build(tile,world){
  map={width:tile.w/2,depth:tile.d/2,height:tile.h,bounded:tile.bounded,blocks:tile.blocks};
  root.clear();people.clear();
  const day=world.engine==='unity';
  scene.background=new T.Color(day?0xabcdd7:0xe8bca0);
  sky.material.uniforms.base.value.setHex(day?0xffecd2:0xffdcac);
  sky.material.uniforms.top.value.setHex(day?0x31749a:0x493965);
  scene.fog=new T.FogExp2(scene.background,.028);
  for(const b of tile.blocks){
    if(b.type==='void')continue;
    const floor=b.type==='deck';
    put(root,b.x,b.base+b.h/2,b.z,b.w,b.h,b.d,floor?(day?0x738c97:0xb78d79):b.type==='rounded'?0x485269:0xe4dcc8);
    if(floor){
      for(let i=1;i<b.w;i++)put(root,b.x-b.w/2+i,.002,b.z,.009,.003,b.d,day?0x587684:0x99786d);
      for(let i=1;i<b.d;i++)put(root,b.x,.002,b.z-b.d/2+i,b.w,.003,.009,day?0x587684:0x99786d);
    }
  }
  const d=tile.doors[0];
  function bar(x,y,w,h,c){return put(root,d.x+x,y,d.z,w,h,.36,c);}
  for(const sign of [-1,1]){
    bar(sign*1.13,1.57,.23,3.14,0x26394e);
    bar(sign*1.35,.45,.26,.9,0xc29860);
    bar(sign*1.13,.09,.82,.18,0x24364c);
  }
  bar(0,3.12,2.52,.21,0x24364c);bar(0,3.3,2.85,.15,0xc29860);
  bar(0,1.53,2.02,3.05,0x132635);
  gate=put(root,d.x,1.53,d.z+.2,1.81,2.91,.035,0x2e4956);
  halo=put(root,d.x,1.57,d.z+.25,1.52,1.52,1.52,0xffe7aa,lens);
  put(root,d.x,1.57,d.z+.23,.84,.84,.05,0x193848).rotation.z=Math.PI/4;
  put(root,d.x,1.57,d.z+.27,.37,.37,.05,0xffdc8b).rotation.z=Math.PI/4;
  for(const sign of [-1,1]){
    put(root,d.x+sign*1.13,1.56,d.z+.2,.045,2.85,.04,0xffd28c);
    for(let i=0;i<4;i++)put(root,d.x+sign*(1.8+i*.55),.16,d.z-.3-i*.65,.32,.32,.32,0x355364);
  }
  for(let i=0;i<5;i++)put(root,d.x,.014,d.z+1+i*.82,.2,.027,.31,0xf2c589);
  guide=new T.Group();root.add(guide);guide.position.set(world.guide.x,1.5,world.guide.z);
  put(guide,0,0,0,1,1,1,0x213043,orb);
  put(guide,0,0,.25,.5,.5,.3,0xd6a66c,orb);
  put(guide,0,0,.32,.27,.27,.15,0x6fffe1,orb);
  ring=put(guide,0,0,0,1,1,1,0xffd894,lens);
  for(const s of [-1,1])put(guide,s*.37,0,0,.085,.27,.2,0xdcab61);
  put(root,guide.position.x,.04,guide.position.z,.9,.08,.88,0x304659);
}
function menu(active){
  running=!active;panel.hidden=!active;$('#pad').hidden=active;keys.clear();jump=false;use='';hint.hidden=true;
  if(active)document.exitPointerLock?.();
}
play.onclick=()=>{if(closed)return location.reload();menu(false);if(matchMedia('(pointer:fine)').matches)canvas.requestPointerLock?.()?.catch(()=>{});};
$('#menu').onclick=()=>menu(true);
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)menu(true);});
function look(dx,dy){yaw-=dx*.0024;pitch=T.MathUtils.clamp(pitch-dy*.0024,-1.32,1.32);}
document.addEventListener('mousemove',e=>{if(running&&document.pointerLockElement)look(e.movementX,e.movementY);});
canvas.onpointerdown=e=>{if(running)canvas.setPointerCapture(e.pointerId);};
canvas.onpointermove=e=>{if(running&&!document.pointerLockElement&&canvas.hasPointerCapture(e.pointerId))look(e.movementX,e.movementY);};
hint.onclick=()=>{use=focus;};
function press(key){if(!running)return;keys.add(key);if(key==='KeyE')use=focus;if(key==='Space')jump=true;if(key==='Escape')menu(true);}
window.onkeydown=e=>{if(!e.repeat)press(e.code);};
window.onkeyup=e=>keys.delete(e.code);
window.onblur=()=>{keys.clear();jump=false;use='';};
for(const b of document.querySelectorAll('[data-key]')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);press(b.dataset.key);};
  b.onlostpointercapture=()=>keys.delete(b.dataset.key);
}
function apply(s){
  const w=s.native;
  if(known!==s.sceneId)build(s.regions[0],w);
  const a=s.self;
  received=performance.now();
  goal.set(a.x,1.63+(a.motion?.y||0),a.z);
  if(frame!==s.frame||camera.position.distanceToSquared(goal)>1.25**2){
    motor=body();camera.position.copy(goal);
  }
  motor.y=a.motion?.y??0;motor.air=a.motion?.air??false;
  if(frame!==s.frame){camera.position.copy(goal);yaw=a.yaw;pitch=0;keys.clear();jump=false;use='';}
  frame=s.frame;known=s.sceneId;focus=s.near;
  const color=w.open?0x34e6bc:0x41516a;
  gate.material.color.setHex(color);gate.material.emissive.setHex(w.open?0x185658:0);
  halo.material.emissive.setHex(w.open?0xf4c378:0);
  people.clear();
  for(const p of s.peers){
    const y=p.motion?.y||0;
    put(people,p.x,.72+y,p.z,.46,1.35,.35,0xb05142);
    put(people,p.x,1.62+y,p.z,.78,.85,.78,0x203247,orb);
  }
  const name=w.engine==='unity'?'Unity · 折面平台':'Unreal · 方庭';
  status.textContent=name+'　/　'+(s.peers.length+1)+' 人　/　'+(w.open?'入口已点亮':'等待交谈');
  hint.hidden=!running||!focus;hint.textContent='E　'+s.hint;
  document.body.dataset.world=w.id;document.body.dataset.peers=s.peers.length;
  document.body.dataset.event=w.event;document.body.dataset.near=focus;
  document.body.dataset.peerMoved=String(s.peers.some(p=>p.z<-.25));
  play.disabled=false;
}
function post(fields,keepalive=false){
  return fetch('./v2/spatial',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({version:'oasis-unified/2.0.0',...fields}),keepalive,signal:AbortSignal.timeout(4000)});
}
async function update(){
  if(closed)return;
  try{
    const actions=input(),started=performance.now();
    const cmd=!session?{op:'enter',level:0}:{session,frame,known,seq:++seq,actions,...(use&&use===focus?{op:'use',door:use}:{op:'step'})};
    jump=false;use='';
    const r=await post(cmd),s=await r.json();
    if(!r.ok)throw Error(s.error);
    if(s.session)session=s.session;
    if(closed){leave();return;}
    apply(s);
    setTimeout(update,running?Math.max(0,115-(performance.now()-started)):175);
  }catch(e){leave();menu(true);status.textContent='连接中断 · '+e.message;play.disabled=false;play.textContent='重新进入';}
}
function leave(){closed=true;if(session)post({op:'leave',session},true).catch(()=>{});session=null;}
window.addEventListener('pagehide',leave);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
let last=0;
function draw(t){
  camera.rotation.set(pitch,yaw,0,'YXZ');
  const dt=Math.min(.05,(t-last)/1000);last=t;
  if(map&&running&&!closed&&t-received<200){
    const {x,z}=input();
    drive(motor,map,x,z,yaw);
    predicted.x=camera.position.x;predicted.z=camera.position.z;
    simulate(motor,predicted,map,dt,walk);
    // Smooth lateral error immediately. Allow a short lead along held input.
    const lead=Math.min(.84,Math.max(0,(predicted.x-goal.x)*x+(predicted.z-goal.z)*z));
    const blend=1-Math.exp(-18*dt);
    const cx=(goal.x+x*lead-predicted.x)*blend,cz=(goal.z+z*lead-predicted.z)*blend;
    const length=Math.hypot(cx,cz);
    if(length>0)walk(map,predicted,cx/length,cz/length,length/4.2,b=>b.base+b.h>motor.y&&b.base<motor.y+1.8);
    camera.position.set(predicted.x,T.MathUtils.lerp(camera.position.y,goal.y,blend),predicted.z);
  }else{
    motor.vx=motor.vz=0;
    camera.position.lerp(goal,1-Math.exp(-24*dt));
  }
  sky.position.copy(camera.position);
  if(guide){guide.position.y=1.5+Math.sin(t*.002)*.08;guide.lookAt(camera.position);ring.rotation.y=t*.001;
    halo.scale.setScalar(1.6+.065*Math.sin(t*.002));}
  renderer.render(scene,camera);requestAnimationFrame(draw);
}
update();requestAnimationFrame(draw);
