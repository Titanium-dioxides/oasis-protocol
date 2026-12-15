import {span,offsets,layout} from './spatial.js';
import * as T from './three.module.min.js';

// One static batch per room. UVs are in metres, including the ceiling grid.
const vertexShader=`
attribute float kind;
attribute vec3 tint;
varying vec3 P,N,C;
varying float K;
void main(){
  K=kind; P=position; N=normal; C=tint;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const fragmentShader=`
uniform mat4 modelMatrix;
uniform float t,h,level,variant,archive;
varying vec3 P,N,C;
varying float K;
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float grid(vec2 p,float w){
  vec2 f=abs(fract(p+.5)-.5);
  vec2 e=smoothstep(vec2(w),vec2(w)+fwidth(p),f);
  return 1.-min(e.x,e.y);
}
void main(){
  vec2 uv=abs(N.y)>.5?P.xz:vec2(abs(N.x)>.5?P.z:P.x,P.y);
  vec2 a=abs(mod(P.xz+vec2(2.,0.),vec2(4.,4.))-vec2(2.,2.));
  float falloff=exp(-dot(a,a)*.25);
  float grain=hash(floor(uv*175.))-.5;
  vec3 c=C;
  float d=length(cameraPosition-(modelMatrix*vec4(P,1.)).xyz);
  bool floorTile=K<.5;
  bool wall=K>.5&&K<1.5;
  if(K<3.5){
    float ao=min(smoothstep(-.09,.65,P.y),smoothstep(-.1,.65,h-P.y));
    if(level<.5){
      if(floorTile){
        float carpet=sin(uv.x*330.)*sin(uv.y*290.);
        c*=.78+.3*falloff+.12*grain+.048*carpet+.035*sin(uv.x*19.+sin(uv.y*4.));
        c*=1.-.13*grid(uv*.75,.004);
      }else if(wall){
        float weave=sin(uv.x*45.+sin(uv.y*17.)*2.)*sin(uv.y*17.);
        c*=.76+.27*falloff+.04*weave+.035*grain;
        c*=.57+.43*ao;
        c*=1.-.11*grid(vec2(uv.x*.87, .3),.002);
        c*=.93+.07*N.z-.08*abs(N.x);
      }else if(K<2.5){
        c*=.73+.36*falloff+.085*grain;
        c*=1.-.37*grid(uv*vec2(1.,1.25),.009);
      }else c*=.9+.15*falloff;
    }else{
      float light=smoothstep(-.08,.08,sin(P.x*1.15+P.y*.65+P.z*.36));
      float strip=exp(-pow(abs(P.x*.13+P.y*.08-.22),4.));
      c*=.67+.15*strip+.22*light*strip+.04*grain;
      if(wall)c*=(.72+.28*ao)*(.92-.1*abs(N.x));
      if(K<2.5)c*=1.-.22*grid(uv*(level>1.5?4.:.57),.006);
      if(archive>.5){
        float sun=light*strip;
        c*=mix(vec3(.88,.92,1.),vec3(1.3,1.14,.86),sun);
        c+=vec3(.22,.105,.028)*strip*(.2+.8*light);
        if(floorTile){
          vec3 r=reflect(normalize(P-cameraPosition),vec3(0,1,0));
          vec2 sky=P.xz+r.xz*(h/max(.12,r.y));
          float glow=(1.-smoothstep(4.,5.,abs(sky.x)))*(1.-.65*grid(sky*.5,.035));
          c+=vec3(.17,.13,.083)*glow;
        }
      }
      if(level>1.5){
        if(wall)c+=vec3(.05,.13,.12)*exp(-P.y*.6)*(.5+.5*sin(uv.x*6.+sin(uv.y*4.+t)+t));
        if(floorTile){
          vec2 v=uv+vec2(sin(uv.y*4.+t)+cos(uv.x*5.+t*.7),sin(uv.x*4.-t))*.055;
          vec3 r=reflect(normalize(P-cameraPosition),vec3(0,1,0));
          vec2 sky=v+r.xz*8./max(.08,r.y)+sin(v*14.+t)*.56;
          float shine=1.-smoothstep(3.8,4.3,abs(sky.x));
          c=vec3(.045,.46,.51)+vec3(.14,.25,.23)*sin(2.6*v.x+sin(3.*v.y+t))*.22;
          c+=vec3(.46,.42,.38)*shine*(1.-grid(sky*.27,.04));
          c+=.09*pow(abs(sin(v.x*7.+v.y*11.+t)),15.);
          c*=1.-.16*grid(v*1.9,.01);
        }
      }
    }
  }
  if(K>4.5)c*=.985+.015*sin(5.*t+variant);
  if(level<.5){
    // Continue ceiling panels and carpet beyond the wall-generation horizon.
    bool endless=floorTile||(K>1.5&&K<2.5);
    if(!endless && d>15. && hash(gl_FragCoord.xy)<smoothstep(15.,21.,d))discard;
    if(K>1.5&&K<2.5&&d>14.){
      float lamp=(1.-smoothstep(.83,1.,a.x))*(1.-smoothstep(.17,.36,a.y));
      c=mix(c,vec3(1.,.99,.85),lamp*smoothstep(14.,21.,d));
    }
    c=mix(c,vec3(.685,.624,.447),endless?smoothstep(10.,59.,d):smoothstep(8.,21.,d));
  }
  else c=mix(c,vec3(.74,.82,.8),min(.48,d*d*.00049));
  gl_FragColor=vec4(c,1.);
}`;

export function build(map,seed){
  const {width:w,depth:d,height:h,level}=map;
  const hall=level!==0,bath=level===2,archive=map.title==='余晖档案馆',scene=new T.Scene();
  const colors=['#dfcd8a','#e9d69b','#d6c696','#e5d29e','#d4c990'];
  const wall=bath?'#f0faf3':archive?'#cebfa5':hall?'#afafa3':colors[seed%colors.length];
  const trim=bath?'#4a989a':hall?'#363f3e':'#756240';
  scene.background=new T.Color(wall);
  const cube=new T.BoxGeometry().toNonIndexed(),p=[],n=[],c=[],kind=[];
  function box(x,y,z,sx,sy,sz,color,k=3){
    const rgb=parseInt(color.slice(1),16);
    const {position,normal}=cube.attributes;
    for(let i=0;i<position.count;i++){
      p.push(x+position.getX(i)*sx,y+position.getY(i)*sy,z+position.getZ(i)*sz);
      n.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      c.push((rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255);kind.push(k);
    }
  }
  function label(text,x,y,z,width,height,bg,ink){
    const cv=document.createElement('canvas');cv.width=768;cv.height=160;
    const ctx=cv.getContext('2d');
    ctx.fillStyle=bg;ctx.fillRect(0,0,768,160);ctx.fillStyle=ink;
    ctx.font='bold 80px "Microsoft YaHei",sans-serif';ctx.textAlign='center';
    ctx.fillText(text,384,107,710);
    const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
    const mesh=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:tex}));
    mesh.position.set(x,y,z);scene.add(mesh);
  }
  const shadowLayers=[[],[],[]];
  function partition(x,z,sx,sz){
    box(x,h/2,z,sx,h,sz,wall,1);
    box(x,.085,z,sx+.045,.17,sz+.045,trim);
    if(hall&&!bath)box(x,1.17,z,sx+.02,.12,sz+.02,'#bd783e');
    box(x,h-.045,z,sx+.035,.09,sz+.035,trim);
    // Layered contact shadow below every wall.
    for(let i=0;i<3;i++){
      const a=(sx+.23+i*.36)/2,b=(sz+.23+i*.36)/2,y=.006+i*.001;
      shadowLayers[i].push(x-a,y,z-b,x-a,y,z+b,x+a,y,z-b, x+a,y,z-b,x-a,y,z+b,x+a,y,z+b);
    }
  }
  if(hall){
    box(0,-.05,0,2*w,.1,2*d,'#b5b9ad',0);
    box(0,h+.05,0,2*w,.1,2*d,'#a8aca9',2);
  }
  if(hall)for(const s of [-1,1]){
    partition(s*(w+.1),0,.2,d*2);
    partition(0,s*(d+.1),w*2,.2);
  }
  for(const o of map.blocks){
    if(o.type==='bench'){
      box(o.x,.2,o.z,.83,.4,2.72,trim);
      box(o.x,.45,o.z,o.w,.12,o.d,'#8a573b');continue;
    }
    partition(o.x,o.z,o.w,o.d);
  }
  shadowLayers.forEach((points,i)=>{
    const plane=new T.BufferGeometry();
    plane.setAttribute('position',new T.Float32BufferAttribute(points,3));
    scene.add(new T.Mesh(plane,new T.MeshBasicMaterial({
      color:0x190f00,transparent:true,opacity:.095-i*.024,depthWrite:false
    })));
  });
  if(!hall){
    for(let i=-2;i<=2;i++)for(let j=-3;j<3;j++){
      const x=i*4,z=j*4+2;
      if(i!==0&&(seed+3*i+7*j)%5===0)continue;
      box(x,h-.035,z,1.94,.07,.64,'#817c66');
      for(const a of [-1,1])box(x,h-.08,z+a*.14,1.79,.045,.17,'#fffde1',5);
    }
    // Small service outlets and vents.
    for(const o of map.blocks.filter(o=>o.type==='column')){
      box(o.x,.4,o.z+.531,.22,.15,.022,'#e2d9bd');
      for(const a of [-1,1])box(o.x+a*.04,.4,o.z+.548,.025,.05,.02,'#504830');
    }
    for(const x of [-7.5,2.5,7.5])for(let j=0;j<9;j++)box(x,h-.025,2+j*.045,.82,.05,.025,'#504b37');
  }else{
    box(0,h-.04,0,10,.1,d*2,'#fafffb',5);
    for(let i=-6;i<=6;i++)box(0,h-.16,i*2,10,.24,.13,trim);
    for(const x of [-5,0,5])box(x,h-.3,0,.2,.5,2*d,trim);
    for(const s of [-1,1]){
      box(s*12.94,6,0,.12,3.5,d*2,'#fafbf1',5);
      for(let j=-6;j<=6;j++)box(s*12.8,6,j*2,.3,3.6,.15,trim);
      if(!bath){
        box(s*10,4.2,0,6,.45,2*d,wall,1);
        box(s*7,5.4,0,.08,.13,2*d,trim);
        for(let j=-12;j<=12;j++)box(s*7,4.9,j,.06,1,.06,trim);
      }
    }
    if(archive){
      // Recessed shelves stay inside the wall collision margin.
      for(const s of [-1,1]){
        for(let j=0;j<3;j++){
          const x=s*(3.35+3.65*j);
          box(x,1.96,-d+.035,3.48,3.9,.065,'#282f2d');
          for(let k=0;k<=6;k++)box(x,.18+k*.59,-d+.105,3.5,.08,.15,'#694b32');
          for(let k=0;k<6;k++)for(let i=0;i<20;i++){
            const n=(i*11+k*3+j*23)%29;
            const y=.31+n*.006;
            box(x+(i-9.5)*.164,.22+k*.59+y/2,-d+.096,.146,y,.102,
              ['#986c48','#5f5f4e','#ab926e','#766050','#90633d','#565348','#846d5e'][n%7]);
          }
          box(x,3.95,-d+.145,3.52,.075,.2,'#ffdf95',5);
          for(const side of [-1,1])box(x+side*1.7,2,-d+.12,.09,3.95,.19,'#755038');
        }
        box(s*1.21,1.42,-d+.09,.045,2.85,.07,'#fac47d',5);
        for(let i=0;i<6;i++)box(s*1.65,.014,-10.7+i*3.15,.035,.018,2.8,'#dac090');
      }
    }
    label(map.title??(bath?'02    /    B A T H S':'01    /    C O N C O U R S E'),0,5,-d+.1,8.5,1.74,trim,'#f5f0d9');
  }
  for(const door of map.doors){
    const {x,z}=door;
    const color=door.id==='concourse'||bath?'#285c55':hall?'#273d3c':'#635138';
    box(x,1.23,z+.05,2.23,2.46,.2,trim);
    for(const sign of [-1,1]){
      box(x+sign*.51,1.17,z+.17,1,2.34,.08,color);
      box(x+sign*.51,1.67,z+.22,.43,.72,.035,'#c8dcc0',4);
      box(x+sign*.14,1.04,z+.26,.055,.42,.08,'#d0c198');
    }
    box(x,2.45,z+.12,2.1,.06,.33,'#fffddf',5);
    label(door.title+'  /  '+door.label,x,2.83,z+.13,2.35,.46,color,'#fffde7');
  }
  cube.dispose();
  const geo=new T.BufferGeometry();
  for(const [key,values,size] of [['position',p,3],['normal',n,3],['tint',c,3],['kind',kind,1]])
    geo.setAttribute(key,new T.Float32BufferAttribute(values,size));
  const uniforms={t:{value:0},h:{value:h},level:{value:level},variant:{value:seed%31},archive:{value:archive?1:0}};
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms});
  scene.add(new T.Mesh(geo,mat));
  return {scene,animate(time){uniforms.t.value=time;},dispose(){
    scene.traverse(m=>{m.geometry?.dispose();m.material?.map?.dispose();m.material?.dispose();});
  }};
}
// The root scene and its avatars live across origin shifts. Recycle only
// tiles that left the 3x3 window, retaining six on a straight crossing.
export function stream(){
  const scene=new T.Scene(),chunks=new Map();
  scene.background=new T.Color('#af9f72');
  scene.fog=new T.Fog(scene.background,7,21);
  const surface=new T.PlaneGeometry(160,160).rotateX(-Math.PI/2).toNonIndexed();
  const planes=[0,2].map(k=>{
    const geo=surface.clone();
    const color=new T.Color(k===0?'#a69060':'#e1d9b9').convertLinearToSRGB();
    const count=geo.attributes.position.count;
    geo.setAttribute('kind',new T.Float32BufferAttribute(new Float32Array(count).fill(k),1));
    geo.setAttribute('tint',new T.Float32BufferAttribute(Array(count).fill(color.toArray()).flat(),3));
    if(k===2)geo.rotateX(Math.PI).translate(0,layout(0).height,0);
    const mesh=new T.Mesh(geo,new T.ShaderMaterial({vertexShader,fragmentShader,
      uniforms:{level:{value:0},h:{value:layout(0).height},variant:{value:0},t:{value:0}}}));
    scene.add(mesh);
    return mesh;
  });
  surface.dispose();
  function update(tiles){
    for(const [id,chunk] of chunks){
      if(tiles.includes(id))continue;
      scene.remove(chunk.scene);chunk.dispose();chunks.delete(id);
    }
    tiles.forEach((id,i)=>{
      if(!chunks.has(id)){
        const chunk=build(layout(0,id),id);
        chunks.set(id,chunk);scene.add(chunk.scene);
      }
      chunks.get(id).scene.position.set(offsets[i].x*span,0,offsets[i].z*span);
    });
  }
  return {scene,update,animate(t){for(const chunk of chunks.values())chunk.animate(t);},
    dispose(){for(const m of planes){m.geometry.dispose();m.material.dispose();}
      for(const chunk of chunks.values())chunk.dispose();chunks.clear();scene.clear();}};
}

export function avatar(tint,name){
  const body=new T.Group();
  const part=(g,color,y,x=0,z=0)=>{
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({color}));
    mesh.position.set(x,y,z);body.add(mesh);return mesh;
  };
  part(new T.CapsuleGeometry(.22,.39,5,12),tint??0x374544,1.04);
  part(new T.SphereGeometry(.18,16,12),0x28322f,1.61);
  part(new T.BoxGeometry(.19,.047,.04),0xf6cd82,1.64,0,-.15);
  for(const s of [-1,1]){
    part(new T.CapsuleGeometry(.069,.41,4,10),tint??0x384340,1.04,s*.273);
    part(new T.CapsuleGeometry(.086,.57,4,10),0x26322e,.38,s*.115);
  }
  if(name){
    const label=document.createElement('canvas');label.width=512;label.height=80;
    const ctx=label.getContext('2d');
    ctx.fillStyle='#142621dd';ctx.font='500 36px system-ui';
    const w=Math.min(502,ctx.measureText(name).width+44);
    ctx.beginPath();ctx.roundRect(256-w/2,6,w,66,14);ctx.fill();
    ctx.fillStyle='#fff6da';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(name,256,37,464);
    const texture=new T.CanvasTexture(label);texture.colorSpace=T.SRGBColorSpace;
    const tag=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true}));
    tag.scale.set(1.7,.266,1);tag.position.y=2.03;body.add(tag);
  }
  return body;
}
