import {advance} from './movement.js';
import * as T from './three.module.min.js';

export function scene(canvas,select,openGates){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
  renderer.xr.enabled=true;
  const world=new T.Scene();
  const camera=new T.PerspectiveCamera(51,1,0.05,260);
  const rig=new T.Group();
  world.add(rig);rig.add(camera);
  const harbor=new T.Group(),island=new T.Group();
  world.add(harbor,island);island.visible=false;
  const skyCanvas=document.createElement('canvas');skyCanvas.width=16;skyCanvas.height=512;
  const ctx=skyCanvas.getContext('2d');
  const skyMap=new T.CanvasTexture(skyCanvas);
  skyMap.colorSpace=T.SRGBColorSpace;
  const dome=new T.Mesh(new T.SphereGeometry(185,48,40),new T.MeshBasicMaterial({map:skyMap,side:T.BackSide,fog:false}));
  dome.scale.y=0.72;world.add(dome);
  world.fog=new T.FogExp2(0x62809a,0.018);
  const geo=new T.BoxGeometry(1,1,1);
  const paints=new Map();
  function paint(color,lit=false){
    if(typeof color==='object') return color;
    const k=color+'-'+lit;
    if(!paints.has(k)) paints.set(k,lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:0.75}));
    return paints.get(k);
  }
  function mesh(parent,shape,c,x,y,z){
    const o=new T.Mesh(shape,paint(c));o.position.set(x,y,z);parent.add(o);return o;
  }
  function box(g,c,x,y,z,w,h,d){
    const o=mesh(g,geo,c,x,y,z);o.scale.set(w,h,d);return o;
  }
  function col(g,c,x,y,z,r,h,top=r){
    return mesh(g,new T.CylinderGeometry(top,r,h,12),c,x,y,z);
  }
  function orb(g,c,x,y,z,r){return mesh(g,new T.SphereGeometry(r,24,18),c,x,y,z);}
  const radial=document.createElement('canvas');radial.width=radial.height=128;
  const rc=radial.getContext('2d'),grad=rc.createRadialGradient(64,64,0,64,64,64);
  for(const [p,a] of [[0,1],[0.1,.68],[.33,.22],[1,0]])grad.addColorStop(p,'rgba(255,255,255,'+a+')');
  rc.fillStyle=grad;rc.fillRect(0,0,128,128);
  const glowMap=new T.CanvasTexture(radial);
  function glow(g,x,y,z,color,size,opacity=0.7){
    const sprite=new T.Sprite(new T.SpriteMaterial({map:glowMap,color,opacity,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending,fog:false}));
    sprite.position.set(x,y,z);sprite.scale.setScalar(size);g.add(sprite);return sprite;
  }
  function sign(g,x,y,z,w,h,text,small=''){
    const tex=document.createElement('canvas');tex.width=768;tex.height=192;
    const c=tex.getContext('2d'), m=new T.CanvasTexture(tex);
    m.colorSpace=T.SRGBColorSpace;
    const o=mesh(g,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:m}),x,y,z);
    o.write=(big,sub)=>{
      c.fillStyle='#10262f';c.fillRect(0,0,768,192);
      c.strokeStyle='#d5b478';c.lineWidth=4;c.strokeRect(7,7,754,178);
      c.fillStyle='#ffe7b9';c.textAlign='center';c.font='bold 78px Microsoft YaHei,sans-serif';
      c.fillText(big,384,sub?103:124,710);
      if(sub){c.font='28px monospace';c.fillText(sub,384,155);}
      m.needsUpdate=true;
    };
    o.write(text,small);return o;
  }

  const night=0x112935,rail=0x91a8af,pine=0x24505a,wood=0x945a40;
  const lamp=paint(0xffdf99,true),lit=paint(0xffb960,true);
  const fill=new T.HemisphereLight(0xe0faff,0x41394f,1.72);world.add(fill);
  const sun=new T.DirectionalLight(0xffdbad,2.25);sun.position.set(-5,11,5);world.add(sun);
  const moon=orb(world,new T.MeshBasicMaterial({color:0xffebbb,fog:false}),-15,17,-84,6);
  const halo=glow(world,-15,17,-83,0xffca86,42,.42);
  let seed=717;
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  const stars=[];
  for(let i=0;i<1100;i++)stars.push((rnd()-.5)*200,6+rnd()*72,(rnd()-.65)*165);
  const sparkle=new T.BufferGeometry();
  sparkle.setAttribute('position',new T.Float32BufferAttribute(stars,3));
  world.add(new T.Points(sparkle,new T.PointsMaterial({size:.10,color:0xffedce,fog:false})));
  for(let i=0;i<52;i++){
    const a=i*.79,d=35+rnd()*45,h=5+rnd()*21;
    const x=Math.sin(a)*d,z=Math.cos(a)*d;
    const high=Math.abs(x)<16&&z<0?6:h;
    const m=mesh(world,new T.ConeGeometry(8+rnd()*13,high,7),i%2?0x264258:0x36536b,x,high/2-4,z);
    m.scale.z=.75;m.rotation.z=rnd()*.35-.18;
  }
  const sea=box(world,0x255163,0,-1.55,0,240,.04,220);
  const waves=new T.InstancedMesh(geo,new T.MeshBasicMaterial({color:0x7da5b2,transparent:true,opacity:.45}),580);
  const marker=new T.Object3D();
  for(let i=0;i<waves.count;i++){
    marker.position.set((rnd()-.5)*72,-1.51,(rnd()-.6)*72);
    marker.scale.set(.1+rnd()*1.75,.008,.012+rnd()*.032);marker.updateMatrix();waves.setMatrixAt(i,marker.matrix);
  }
  world.add(waves);
  const planks=new T.InstancedMesh(geo,paint(0xffffff),112);
  for(let i=0;i<planks.count;i++){
    marker.position.set(2.55,-.095,16.52-i*.44);marker.scale.set(7.1,.19,.427);marker.updateMatrix();
    planks.setMatrixAt(i,marker.matrix);planks.setColorAt(i,new T.Color(i%3===0?0x77625b:0x685951));
  }
  world.add(planks);
  for(const x of [-.95,6]) box(world,night,x,-.35,-9.7,.25,.48,46);
  box(world,0xf2c77f,-.54,.015,-9.65,.105,.02,45.5);
  for(let i=0;i<58;i++){
    const z=12-i*.79;
    box(harbor,0x523d36,-2.76,-.48,z,3.52,.19,.27);
    box(world,0xc5a96a,-.77,.012,z,.17,.022,.39);
  }
  for(const x of [-3.55,-2]){
    box(harbor,rail,x,-.285,-10,.125,.18,46);
    box(harbor,night,x,-.93,-10,.38,.7,46);
  }
  for(const x of [-.7,5.8]){
    for(let i=0;i<11;i++)col(world,night,x,-1,12-i*4,.22,1.7);
  }
  for(let i=0;i<18;i++){
    box(world,pine,5.92,.55,12-i*2.5,.13,1.12,.13);
    if(i<17)box(world,wood,5.92,1.05,10.75-i*2.5,.17,.11,2.5);
  }
  function streetLight(x,z){
    col(world,night,x,2,z,.09,4,.058);
    col(world,night,x,.25,z,.18,.5,.15);
    box(world,night,x-.35,3.9,z,.9,.08,.08);
    box(world,lamp,x-.68,3.55,z,.27,.48,.27);
    col(world,night,x-.68,3.87,z,.28,.18,.08);
    col(world,night,x-.68,3.28,z,.22,.1);
    glow(world,x-.68,3.53,z,0xffa045,3,.65);
  }
  for(const z of [3,-6,-15,-24])streetLight(5.48,z);
  for(const z of [-8,-18,-28])streetLight(.24,z);

  // A timber station house and ticket window.
  const house=new T.Group();harbor.add(house);house.position.set(3.55,0,-3.8);
  box(house,pine,0,1.49,0,4,2.98,3.4);
  box(house,0x133744,0,3.06,0,5,.22,4.7);
  box(house,wood,0,3.2,0,4.76,.12,4.5);
  for(const s of [-1,1]){
    const roof=box(house,0x173948,1.23*s,3.66,0,2.72,.18,4.6);
    roof.rotation.z=-s*.37;
    for(let j=0;j<9;j++){
      const rib=box(house,0x29515a,s*(j*.29+.03),4.23-j*.112,0,.07,.09,4.55);
      rib.rotation.z=-s*.37;
    }
  }
  box(house,0x2c5361,0,4.25,0,.21,.15,4.8);
  for(const s of [-1,1]){
    box(house,wood,1.94*s,1.53,1.74,.19,3,.17);
    box(house,wood,-2,1.48,1.48*s,.18,3.08,.18);
  }
  for(let i=0;i<8;i++)box(house,wood,0,.07+i*.116,1.74,3.88,.09,.075);
  box(house,lit,0,1.88,1.738,3.32,1.45,.05);
  for(let i=-2;i<=2;i++)box(house,night,i*.77,1.88,1.79,.065,1.55,.125);
  for(const y of [1.12,2.19,2.62]) box(house,night,0,y,1.8,3.46,.066,.13);
  box(house,wood,0,1.03,1.95,3.92,.13,.65);
  box(house,lit,-2.01,1.82,0,.04,1.35,2.37);
  for(const z of [-1,0,1])box(house,night,-2.06,1.83,z,.08,1.5,.07);
  sign(house,0,3.06,2.4,3.3,.825,'雾  港  站','01    FOG HARBOR    04:17');
  glow(house,.4,1.65,2,0xffaa45,4,.31);
  const orange=new T.PointLight(0xff973e,11,6);
  orange.position.set(3,2,0);harbor.add(orange);
  // Clerk silhouette, cap and white cuff.
  col(house,0x163345,-.32,1.37,1.84,.32,.58,.24);
  orb(house,0x43302d,-.32,1.84,1.83,.224);
  orb(house,0xefaf88,-.32,1.81,1.94,.167);
  col(house,0x123448,-.32,2,1.9,.25,.15,.28);
  box(house,night,-.32,1.952,2.11,.42,.052,.18);
  for(const x of [-.53,-.12]){
    box(house,0x24475a,x,1.21,2.05,.14,.16,.45);
    orb(house,0xffc09e,x,1.22,2.29,.075);
  }
  box(house,0xefe1be,-.12,1.22,2.19,.15,.165,.09);

  const signal=new T.MeshBasicMaterial({color:0x3a4c51});
  col(harbor,night,-.95,1.5,-.15,.09,3);
  box(harbor,night,-.95,3.24,-.15,.69,1.04,.3);
  orb(harbor,signal,-.95,3.33,.03,.25);
  const blue=glow(harbor,-.95,3.33,.33,0x66dfff,3);
  const train=new T.Group();harbor.add(train);
  box(train,0x204857,-2.76,1.2,-6,2.98,2.77,12);
  box(train,0xceb795,-2.76,1.8,-6,3,1.2,12.02);
  box(train,0x293a42,-2.76,2.68,-6,3.14,.26,12.18);
  for(const x of [-3.41,-2.11]){
    box(train,0x182933,x,1.78,.05,1.1,.85,.12);
    orb(train,lamp,x,.71,.13,.152);
    glow(train,x,.71,.23,0xffdc94,2.1);
  }
  for(let i=0;i<7;i++)box(train,lamp,-1.25,1.76,-1-i*1.53,.05,.85,1.24);
  sign(train,-2.76,2.43,.121,1.42,.38,'云 汀');
  for(const z of [-29,-18,-10]){
    col(harbor,night,-5.4,2.6,z,.095,6);
    box(harbor,night,-3.9,5.48,z,3.4,.075,.08);
  }
  box(harbor,night,-2.67,5.5,-20,.032,.04,20);

  // The second world has a separate skyline, monumental rings and a beacon.
  const beacon=paint(0x364056,true);
  col(island,0xefe5cf,2,3,-12,2.35,6,1.5);
  for(const y of [2,4,6])col(island,0xc0583c,2,y,-12,2.45-y*.1417,.75,2.345-y*.1417);
  box(island,night,2,1.2,-9.78,1.3,2.4,.18);
  box(island,wood,2,1.12,-9.65,1.05,2.2,.12);
  orb(island,lamp,2.32,1,-9.5,.075);
  col(island,night,2,6.54,-12,2,.36);
  col(island,beacon,2,7.52,-12,1.24,1.75);
  col(island,night,2,8.79,-12,1.8,.95,.29);
  const flare=glow(island,2,7.44,-10.5,0xffb65e,14,1);
  for(const x of [3.12,5.76]){
    col(island,wood,x,1.12,-2,.08,2.24);
  }
  sign(island,4.44,1.9,-1.9,3.05,.79,'云  汀  站','02   /   SKY PIER');
  for(let i=0;i<6;i++){
    const ring=mesh(island,new T.TorusGeometry(6+i*.6,.08,8,80),lamp,2,3,-15-i*4);
    ring.scale.y=1.28;
  }
  for(let i=0;i<55;i++){
    const o=orb(island,0xffdbc4,(rnd()-.5)*74,rnd()*2-2,(rnd()-.7)*49,1.8+rnd()*3);
    o.scale.set(2,.56,1.4);
    if(Math.abs(o.position.x-2)<13)o.position.x+=o.position.x<2?-18:18;
  }
  const vrSign=sign(world,1.9,1.8,2,2.8,.7,'雾港站','OASIS');vrSign.visible=false;
  // The host owns rendering. No scripts are loaded from a creator's package.
  function echoWell(){
    const room=new T.Scene();
    room.background=new T.Color(0x041425);
    room.fog=new T.FogExp2(0x073048,.035);
    room.add(new T.HemisphereLight(0xb4faff,0x16344d,1.6));
    const key=new T.DirectionalLight(0xffd193,3.7);
    key.position.set(-5,10,5);room.add(key);
    const rim=new T.PointLight(0x20fff1,180,19);
    rim.position.set(4.6,4,-7);room.add(rim);
    const aqua=paint(0x6bfdf4,true),amber=paint(0xffcf7b,true);
    const brass=new T.MeshStandardMaterial({color:0xc1874d,metalness:.54,roughness:.32});
    const stone=0x113543,slate=0x081923;
    const ring=(group,x,y,z,r,width,color,horizontal=false)=>{
      const obj=mesh(group,new T.TorusGeometry(r,width,8,80),color,x,y,z);
      if(horizontal)obj.rotation.x=Math.PI/2;
      return obj;
    };
    // A flooded amphitheatre. Concentric depth planes frame the suspension cable.
    for(let i=0;i<4;i++){
      const z=-10-i*6,r=5.4+i*1.05;
      ring(room,2,2,z,r,.43,stone);
      ring(room,2,2,z+.38,r-.14,.033,i?0x68a99c:brass);
      ring(room,2,2,z+.4,r+.15,.019,aqua);
    }
    for(let i=0;i<40;i++){
      const a=i*Math.PI/20;
      const x=2+Math.cos(a)*5.34,y=2+Math.sin(a)*5.34;
      box(room,i%5?aqua:amber,x,y,-9.53,.052,i%5?.17:.48,.05).rotation.z=a-Math.PI/2;
      if(i%5===0)glow(room,x,y,-9.45,0x49ecca,1.5,.45);
    }
    for(const side of [-1,1]){
      for(let i=0;i<9;i++){
        const x=2+side*(5.6+i*.8),z=2-i*4.4;
        col(room,stone,x,6,z,.67,18,.54);
        for(const y of [.45,5.8,6.15])col(room,brass,x,y,z,.75,.105);
        box(room,slate,x,3,z+.66,.27,4.55,.14);
        box(room,aqua,x,3,z+.75,.04,4.2,.04);
        const h=2+rnd()*4.5,xx=x-side*1.28;
        col(room,brass,xx,h+4,z,.015,8);
        const light=mesh(room,new T.OctahedronGeometry(.27),amber,xx,h,z);
        light.scale.y=1.8;
        glow(room,xx,h,z,0xff9b46,2.8,.85);
      }
    }
    const water=new T.MeshStandardMaterial({color:0x086072,roughness:.3,metalness:.44});
    box(room,water,2,-.26,0,140,.12,140);
    for(let i=0;i<7;i++)ring(room,2,-.17,-5,1.1+i*.86,.021,i%2?0x227a88:aqua,true);
    for(let i=0;i<10;i++){
      const z=2+i*1.25;
      box(room,stone,2,0,z,4,.3,1.16);
      for(const x of [.23,3.77])box(room,brass,x,.16,z,.08,.025,1.16);
    }
    const bell=new T.Group();room.add(bell);
    bell.position.set(2,1.65,-5);
    const profile=[[1.9,0],[1.92,.12],[1.7,.34],[1.48,.85],[1.38,1.52],[1.28,2.22],[1.06,2.63],[.68,2.84],[.35,2.91],[0,2.91]];
    mesh(bell,new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),64),
      new T.MeshStandardMaterial({color:0x207778,roughness:.42,metalness:.36,side:T.DoubleSide}),0,0,0);
    for(const [y,r] of [[.05,1.91],[.28,1.77],[.89,1.49],[1.96,1.34],[2.22,1.29],[2.71,.96]]){
      ring(bell,0,y,0,r,.065,brass,true);
    }
    for(let i=0;i<28;i++){
      const a=i*Math.PI/14;
      const ornament=mesh(bell,new T.OctahedronGeometry(.119),i%2?brass:amber,1.415*Math.cos(a),1.43,1.415*Math.sin(a));
      ornament.scale.y=i%2?1.5:3.1;
    }
    ring(bell,0,3.22,0,.39,.12,brass);
    col(bell,brass,0,9,0,.055,11);
    col(bell,brass,0,.45,0,.06,1.64);
    orb(bell,amber,0,-.36,0,.21);
    const shine=glow(bell,0,-.3,.35,0xffc454,3);
    const marks=[-1,0,1].map(i=>{
      const x=2+i*1.14;
      ring(room,x,.73,-1.3,.28,.035,brass);
      const core=mesh(room,new T.OctahedronGeometry(.175),slate,x,.73,-1.3);
      return {core,halo:glow(room,x,.73,-1,0x3effe9,1.4)};
    });
    const points=[];
    for(let i=0;i<900;i++)points.push(2+(rnd()-.5)*38,rnd()*20-6,-rnd()*28+6);
    const motes=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(points,3)),
      new T.PointsMaterial({size:.055,color:0x69ffee,transparent:true,opacity:.8}));
    room.add(motes);
    let lift=0,hit=0;
    return {room,update(phase){
      const n=({still:0,one:1,two:2,miss:0})[phase]??3;
      const gold=phase==='harbor';
      hit=performance.now();lift=n===3?1.25:0;
      marks.forEach(({core,halo},i)=>{
        core.material=phase==='miss'?paint(0xff584a,true):i<n?(gold?amber:aqua):paint(slate);
        halo.visible=i<n;
        halo.material.color.set(gold?0xff9f43:0x3effe9);
      });
      motes.material.color.set(gold?0xffb557:0x65edff);
      rim.color.set(gold?0xff9944:phase==='sea'?0x367aff:0x20fff1);
      shine.material.color.set(phase==='sea'?0x18afff:0xffb741);
    },animate(t){
      const s=(t-hit)/1000;
      bell.rotation.z=.053*Math.sin(s*7)*Math.exp(-s*1.7);
      bell.position.y=1.65+lift*(1-Math.exp(-s*3))+.04*Math.sin(t*.0015);
      shine.material.opacity=.53+.24*Math.cos(s*3);
      for(const {core} of marks)core.rotation.y=t*.0017;
      motes.position.y=2.4*Math.sin(t*.00023);
      motes.rotation.y=.08*Math.sin(t*.00017);
    }};
  }
  // Creator geometry is parsed at installation. The browser receives bounded vertex buffers.
  function gallery({vertices,indices,palette}){
    const [sky,ice,gold]=palette.map(v=>new T.Color(v));
    const room=new T.Scene();
    room.background=sky;
    room.fog=new T.FogExp2(sky,.019);
    room.add(new T.HemisphereLight(0xffe6da,0x668aff,1.9));
    const sunlight=new T.DirectionalLight(gold,3.5);
    sunlight.position.set(-4,6,3);room.add(sunlight);
    const side=new T.DirectionalLight(ice,2.2);
    side.position.set(4,1,-3);room.add(side);
    const anchor=new T.Group();room.add(anchor);anchor.position.set(1.95,2.35,-5);
    const source=new T.BufferGeometry();
    source.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    source.setIndex(indices);source.center();source.computeBoundingSphere();
    const geometry=source.toNonIndexed();geometry.computeVertexNormals();
    const colors=[];
    for(let i=0;i<indices.length;i+=3){
      const tint=[new T.Color('#ffedcd'),gold,ice,new T.Color('#d7c3ff')][i/3%4];
      for(let j=0;j<3;j++)colors.push(tint.r,tint.g,tint.b);
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    const model=mesh(anchor,geometry,new T.MeshStandardMaterial({
      vertexColors:true,roughness:.46,metalness:.20,side:T.DoubleSide,flatShading:true}),0,0,0);
    model.scale.setScalar(3.18/Math.max(source.boundingSphere.radius,.0001));
    model.add(new T.LineSegments(new T.EdgesGeometry(geometry),new T.LineBasicMaterial({color:0xffecc0})));
    source.dispose();
    const orbit=new T.Group();room.add(orbit);orbit.position.set(2,2.5,-11);
    const luminous=color=>new T.MeshBasicMaterial({color});
    const light=luminous(gold),silver=luminous(ice);
    for(let i=0;i<4;i++){
      const ring=mesh(orbit,new T.TorusGeometry(5.7+i*.5,i===0?.038:.017,8,144),i%2?silver:light,0,0,0);
      if(i>=2)ring.rotation.set(.91+i*.22,.17,-.34*i);
      else ring.rotation.y=.25;
    }
    for(let i=0;i<72;i++){
      const a=i*Math.PI/36;
      box(orbit,i%6?silver:light,Math.cos(a)*6,Math.sin(a)*6,0,.032,i%6?.135:.44,.04).rotation.z=a-Math.PI/2;
    }
    for(let i=0;i<7;i++){
      const a=i*2.4;
      const x=Math.sin(a)*6.6,y=Math.cos(a)*6.6;
      orb(orbit,i%2?silver:light,x,y,0,.07+i*.038);
      glow(orbit,x,y,.2,i%2?ice:gold,2.7,.75);
    }
    glow(room,2,2,-13,ice,21,.42);
    glow(room,2,-2,-14,gold,27,.48);
    const stars=[];
    for(let i=0;i<2900;i++)stars.push((rnd()-.5)*100,rnd()*52-17,-rnd()*48);
    const dust=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(stars,3)),
      new T.PointsMaterial({color:0xffedd8,size:.059}));
    room.add(dust);
    for(let i=0;i<12;i++){
      const r=2.6+i*.54;
      const halo=mesh(room,new T.TorusGeometry(r,.021,6,128),i%4?0x48375f:light,2,-.6,-5);
      halo.rotation.x=Math.PI/2;
    }
    let stage=1;
    return {room,update(d){
      stage=d.events.length;
      light.color.copy(d.scene?.choices.length?gold:ice);
    },animate(t){
      anchor.rotation.y=.32*Math.sin(t*.00052)+.12;
      anchor.position.y=2.5+.14*Math.sin(t*.0014)+.22*Math.min(stage-1,3);
      anchor.rotation.z=.055*Math.sin(t*.001);
      orbit.rotation.z=t*.000035*stage;
      dust.rotation.y=.09*Math.sin(t*.00012);
    }};
  }
  let exhibit,exhibitId,showing=false;
  function showMesh(id,data,d){
    if(id!==exhibitId){exhibit=gallery(data);exhibitId=id;reset();}
    exhibit.room.add(rig,vrSign);
    exhibit.update(d);
    showing=true;
    canvas.dataset.mesh=id;
  }
  const gate=new T.Group();harbor.add(gate);gate.position.set(.35,1.68,-1.52);
  const arch=mesh(gate,new T.TorusGeometry(1.02,.045,12,64),paint(0x76ffeb,true),0,0,0);
  arch.scale.y=1.46;
  const veil=mesh(gate,new T.CircleGeometry(1,64),new T.MeshBasicMaterial({
    color:0x4ce7dc,transparent:true,opacity:.19,depthWrite:false,side:T.DoubleSide}),0,0,0);
  veil.scale.y=1.46;
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    orb(gate,lamp,1.12*Math.cos(a),1.59*Math.sin(a),0,i%3===0?.053:.022);
  }
  sign(gate,0,1.87,0,1.52,.38,'星 潮 殿','TIDE HALL   /   E');
  const ray=new T.Raycaster();
  let dock=false,paused=false,start,room,spawn=true,previous=0,axis=[0,0];
  let well,inWell=false;
  let inCloud=null,trainState,arrival,angle=0,tilt=0,zoom=51,drag;
  function update(d,action){
    gate.visible=!!d.portals?.length&&d.world==='fogharbor';
    const arrived=d.entrance==='dock';
    const space=d.render==='well'||d.render==='mesh'?d.render:d.world;
    if(arrived!==dock||space!==room){dock=arrived;room=space;reset();}
    if(d.render==='mesh'){vrSign.write(action,'OASIS   /   '+d.at);return;}
    showing=false;
    inWell=d.render==='well';
    if(inWell){
      if(!well){well=echoWell();reset();}
      well.update(d.facts.phase);
      well.room.add(rig,vrSign);
    }else if(well)world.add(rig,vrSign);
    const cloud=d.world==='skypier';
    if(cloud!==inCloud){
      inCloud=cloud;island.visible=cloud;harbor.visible=!cloud;
      const tones=cloud?['#423672','#b37790','#ffb47b','#ffe8b9','#f8b690']:['#0e1739','#203b64','#526a8f','#f79a79','#7b5863'];
      const g=ctx.createLinearGradient(0,0,0,512);
      [0,.31,.432,.515,1].forEach((t,i)=>g.addColorStop(t,tones[i]));
      ctx.fillStyle=g;ctx.fillRect(0,0,16,512);skyMap.needsUpdate=true;
      world.fog.color.set(cloud?0xfac89d:0x596d8a);
      moon.position.x=halo.position.x=cloud?-33:-26;
      moon.position.y=halo.position.y=cloud?17:23;
      sea.material=paint(cloud?0xe9ad8e:0x255163);
      fill.intensity=cloud?2.35:1.72;
      angle=tilt=0;
    }
    if(trainState!==d.facts.train){trainState=d.facts.train;arrival=performance.now();}
    blue.visible=d.facts.signal==='blue';signal.color.set(blue.visible?0x67f3ff:0x31414c);
    flare.visible=d.facts.beacon==='amber';beacon.color.set(flare.visible?0xffd47f:0x364056);
    vrSign.write(action,'OASIS   /   '+d.at);
  }

  canvas.onpointerdown=e=>{start=drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if(!drag)return;
    angle-=(e.clientX-drag[0])*.004;
    tilt=T.MathUtils.clamp(tilt+(e.clientY-drag[1])*.003,-.36,.36);
    drag=[e.clientX,e.clientY];
  };
  canvas.onpointercancel=()=>drag=start=null;
  canvas.onpointerup=e=>{
    drag=null;
    if(start&&gate.visible&&Math.hypot(e.clientX-start[0],e.clientY-start[1])<7){
      ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera);
      if(ray.intersectObject(gate,true).length)openGates();
    }
    start=null;
  };
  canvas.onwheel=e=>{zoom=T.MathUtils.clamp(zoom+e.deltaY*.03,35,75);};
  function reset(){angle=tilt=0;zoom=51;spawn=true;axis=[0,0];}
  function size(){
    renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
  }
  size();addEventListener('resize',size);
  renderer.xr.addEventListener('sessionstart',()=>{
    rig.position.set(1.9,0,5.4);camera.position.set(0,0,0);camera.rotation.set(0,0,0);vrSign.visible=true;
  });
  renderer.xr.addEventListener('sessionend',()=>{rig.position.set(0,0,0);vrSign.visible=false;reset();size();});
  for(let i=0;i<2;i++){
    const hand=renderer.xr.getController(i);rig.add(hand);hand.addEventListener('select',select);
  }
  renderer.setAnimationLoop(()=>{
    if(paused)return;
    const t=performance.now();
    const dt=previous?(t-previous)/1000:0;previous=t;
    veil.material.opacity=.18+Math.sin(t*.002)*.08;
    if(!renderer.xr.isPresenting){
      camera.fov=zoom;camera.updateProjectionMatrix();
      const mobile=camera.aspect<.85;
      if(spawn){
        camera.position.set(dock?5.1:mobile?1.45:1.95,2.45,mobile?12.3:dock?9.8:7.4);
        spawn=false;
      }
      const yaw=angle+(dock?.35:mobile?0:.045);
      advance(camera.position,axis,yaw,dt,room);
      camera.rotation.order='YXZ';camera.rotation.set(-.035+tilt,yaw,0);
      const position=camera.position.x.toFixed(3)+','+camera.position.z.toFixed(3);
      if(canvas.dataset.position!==position)canvas.dataset.position=position;
    }
    train.visible=['approaching','docked'].includes(trainState);
    const a=trainState==='docked'?1:Math.min(1,(t-arrival)/3200);
    train.position.z=-2-34*(1-a)**2;
    waves.position.x=Math.sin(t*.0004)*.42;
    if(showing){exhibit.animate(t);renderer.render(exhibit.room,camera);return;}
    if(inWell)well.animate(t);
    renderer.render(inWell?well.room:world,camera);
  });
  return {update,reset,showMesh,move:(x,z)=>{axis=[x,z];},pause:value=>{if(paused!==value){paused=value;previous=0;axis=[0,0];}},enter:async()=>{
    const session=await navigator.xr.requestSession('immersive-vr',{requiredFeatures:['local-floor']});
    await renderer.xr.setSession(session);
  }};
}
