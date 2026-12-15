import * as T from './three.module.min.js';
import {random,layout} from './atlas.js';

const palette=[
// wall, floor, ceiling, fog, intensity
[0xd4b967,0x93814c,0xdcd5af,0x917c3a,1.16],
[0x888c88,0x626b6e,0x616a6b,0x536269,.91],
[0x827460,0x726657,0x574b40,0x231d16,.8],
[0xa05b41,0x867563,0x554941,0x2b1b13,.84],
[0xb5bbc0,0x596576,0xe3e6df,0x8d9eaa,1.05],
[0x996044,0x82372e,0xc9ac89,0x371b13,.89],
[0x8d9698,0x686a70,0x555559,0x000000,.66],
[0x898073,0x566966,0xaaafa4,0x24414a,.94],
[0x675f59,0x544f46,0x514940,0x121c20,.57],
[0x494949,0x3d4351,0x101526,0x101832,.44],
[0xa58c55,0x988458,0xc1c3c0,0xc1bba8,1.12],
[0x465d67,0x284655,0x434e55,0x536771,.86]];
const rgb=n=>[(n>>16)/255,((n>>8)&255)/255,(n&255)/255];
const vert=`
attribute vec3 tint;
attribute float kind;
varying vec3 P,N,C,localPos;
flat varying float K;
uniform float clock;
void main(){
  vec3 p=position;localPos=p;
  if(kind==8.)p.x+=.105*max(0.,p.y)*sin(clock*1.8+p.x*.6+p.z);
  P=(modelMatrix*vec4(p,1.)).xyz;
  N=normal;C=tint;K=kind;
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`;
const frag=`
uniform float clock,H,lum;
uniform int L;
uniform bool aid;
uniform vec3 mist;
uniform sampler2D tex,contact;
uniform vec2 halfSize;
varying vec3 P,N,C,localPos;
flat varying float K;
float noise(vec2 p){return texture2D(tex,p/128.).r;}
float line(vec2 uv,float width){
 vec2 e=abs(fract(uv+.5)-.5),w=max(fwidth(uv),vec2(.00001));
 vec2 v=(1.-smoothstep(vec2(width),vec2(width)+w,e))*min(vec2(1.),vec2(width*2.)/w);
 return max(v.x,v.y);
}
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
 vec3 V=P-cameraPosition;float d=length(V);
 vec3 n=normalize(N);vec3 c=C;
 vec2 uv=abs(n.y)>.65?P.xz:vec2(abs(n.x)>.6?P.z:P.x,P.y);
 float gr=hash(gl_FragCoord.xy+floor(clock*17.))-.5;
 float stain=(noise(uv*1.8)-.5)*.12+(noise(uv*6.)-.5)*.088+(noise(uv*29.)-.5)*.11;
 float grain=(noise(uv*200.)-.5)*.18;
 vec2 a=mod(P.xz+vec2(2.,2.),4.)-2.;
 float light=.5+.5*cos(1.5708*P.x)*.32+.5*cos(1.5708*P.z)*.68;
 float glow=exp(-dot(a,a)*.62);
 float ao=.62+.38*smoothstep(0.,.84,min(P.y,H-P.y));
 if(K==1.){
   if(L==0){
     float y=uv.y*5.;
     float x=fract(uv.x*6.)-.5;
     float leaf=abs(fract(y+abs(x)*1.15)-.5);
     c*=1.-.14*step(.21,leaf)*(1.-smoothstep(.02,.45,abs(x)))*(1.-smoothstep(.01,.15,fwidth(y)));
     c*=1.-.13*line(vec2(uv.x,0.5),.002);
     c+=.085*sin(uv.x*3.)*smoothstep(.8,2.,P.y);
   }else if(L==3){
     vec2 bricks=uv*vec2(3.1,6.2);bricks.x+=.5*mod(floor(bricks.y),2.);
     c*=.79+.34*hash(floor(bricks));c=mix(c,vec3(.38,.33,.3),line(bricks,.034)*.72);
   }else if(L==5){
     c*=.88+.12*sin(uv.x*42.)*sin(uv.y*24.);
     if(P.y<1.08)c*=vec3(.55,.45,.37)*(.85+.15*sin(uv.x*38.));
   }else if(L==1||L==2){c*=1.-.26*line(uv*vec2(.49,.61),.005);}
   c*=ao*(.7+.3*abs(n.z));
   if(P.y<.11)c*=.48;
 }
 if(K==2.){
   c*=.22+.78*texture2D(contact,.5+.5*localPos.xz/halfSize).r;
   if(L==0||L==4){c+=grain*.98;c*=1.-.12*line(uv*.5,.004);}
   else if(L==5){
     vec2 f=abs(fract(uv*1.4)-.5);
     c+=vec3(.37,.27,.12)*smoothstep(.385,.44,abs(f.x+f.y-.5));
     c+=vec3(.5,.39,.16)*(1.-smoothstep(.02,.055,abs(abs(P.x)-1.49)));
   }else if(L<9)c*=1.-.16*line(uv*.6,.005);
   if(L==1||L==2||L==7||L==3){
     vec3 ref=reflect(normalize(V),vec3(0,1,0));
     vec2 q=P.xz+ref.xz*H/max(ref.y,.085);
     float wet=L==7?1.:smoothstep(.45,.76,noise(P.xz*.8)+.16*stain);
     c+=wet*(.15+.55*exp(-length(mod(q+2.+stain*2.,4.)-2.)))*vec3(.55,.73,.84);
   }
 }
 if(K==3.){
   c*=.75+.29*glow+.14*light;
   if(L==0||L==4||L==7)c*=1.-.56*line(uv*vec2(1.,2.),.014);
   if(L==5)c*=1.-.25*line(uv*.5,.035);
 }
 float shade=.58+.52*light+.17*glow;
 if(L==2||L==3)shade=.38+.63*glow+.16*light+.09*sin(P.z*.8+clock*.6);
 if(L==5)shade=.7+.3*cos(P.z*1.57);
 if(L==8||K==7.){
   c*=.88+stain*2.+grain*.8;
   shade=.48+max(.0,dot(n,normalize(vec3(.3,.8,.42))))*.68+2.*exp(-d*.29);
 }
 if(L==9)shade=.44+.68*max(0.,n.y)+4.*exp(-length(mod(P.xz+vec2(9.,12.),24.)-12.)*.43);
 if(L==10)shade=.83+.18*max(n.y,0.)+.11*sin(P.x*.24);
 if(K==8.){shade*=.45+.5*P.y;c+=vec3(.075,.045,.01)*sin(P.z*5.+P.x*7.);}
 if(K==5.){
   vec2 wave=uv*vec2(1.,4.)+clock*.6;
   vec3 ref=reflect(normalize(V),vec3(0,1,0));
   float m=noise(wave+noise(wave*3.+clock))+noise(wave*4.-clock)*.29;
   c=mix(c,vec3(.61,.75,.8),pow(1.-abs(ref.y),3.)*.87);
   c*=.76+m*.37;c+=.25*smoothstep(.86,1.,m);
   if(L==7)c+=glow*.32;
   shade=1.;
 }
 if(K!=4.&&K!=6.)c*=lum*shade*(1.+stain+grain*.42);
 if(K==4.)c*=1.07+.05*sin(clock*7.);
 if(K==6.)c*=.32;
 if(L==6){
   if(!aid){gl_FragColor=vec4(0.,0.,0.,1.);return;}
   c=vec3(.34,.74,.68)*(.14+.62*line(uv*2.,.018)+.24*abs(n.x))*exp(-d*.15);
 }
 if(L==11&&cameraPosition.y<-.15){
   c*=vec3(.25,.64,.82)*(.96+.14*sin(P.z*7.+clock*3.+sin(P.x*5.+clock)));
 }
 float fog=smoothstep(L==10?4.:2.,L==6?10.:L==3||L==4?33.:23.8,d);
 if(L==11&&cameraPosition.y<0.)fog=smoothstep(2.,15.,d);
 c=mix(c,mist,fog);
 gl_FragColor=vec4(c+gr*.021,1.);
}`;
export function landscape(L){
 const [walls,floor,ceil,fog,lum]=palette[L];
 const clear=(L===10?0xb8b8ae:fog);
 const scene=new T.Scene();
 scene.background=new T.Color(clear);
 const bits=new Uint8Array(128*128);
 const rnd=random(705);
 for(let i=0;i<bits.length;i++)bits[i]=rnd()*256;
 const tex=new T.DataTexture(bits,128,128,T.RedFormat);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true;
 const uniforms={clock:{value:0},H:{value:layout(L).height},L:{value:L},lum:{value:lum},aid:{value:false},
  mist:{value:rgb(clear)},tex:{value:tex}};

 const pieces=new Map();
 function tile(key){
   const map=layout(L,key),{height:H,width:W,depth:D,blocks,doors}=map;
   const r=random(key^0xdf5a),pos=[],norm=[],col=[],kind=[];
   function face(points,color,k=0){
     const [a,b,c]=points,u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);
     const N=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
     const tint=rgb(color);
     for(const i of points.length===3?[0,1,2]:[0,1,2,0,2,3]){
       pos.push(...points[i]);norm.push(...N);col.push(...tint);kind.push(k);
     }
   }
   function box(x,y,z,w,h,d,color,k=0){
     const X=x-w/2,A=x+w/2,Y=y-h/2,B=y+h/2,Z=z-d/2,C=z+d/2;
     const a=[X,Y,Z],b=[A,Y,Z],c=[A,Y,C],e=[X,Y,C],f=[X,B,Z],g=[A,B,Z],i=[A,B,C],j=[X,B,C];
     face([a,b,c,e],color,k);face([f,j,i,g],color,k);
     face([a,f,g,b],color,k);face([e,c,i,j],color,k);
     face([a,e,j,f],color,k);face([c,b,g,i],color,k);
   }
   function floorPlane(y,color,k){face([[-W,y,-D],[-W,y,D],[W,y,D],[W,y,-D]],color,k);}
   function tube(x,y,z,rad,len,axis,color,k=0,taper=1,n=10){
     const ring=(i,j)=>{
       const a=i*Math.PI*2/n,q=rad*(j?taper:1),u=Math.sin(a)*q,v=Math.cos(a)*q,s=len*(j-.5);
       return axis===0?[x+s,y+v,z+u]:axis===1?[x+u,y+s,z+v]:[x+u,y+v,z+s];
     };
     for(let i=0;i<n;i++)face([ring(i,0),ring(i+1,0),ring(i+1,1),ring(i,1)],color,k);
   }
   function rock(x,z,y,h,w,d,color){
     let last;
     for(let j=0;j<5;j++){
       const a=[],scale=[.98,1,.7,.6,.05][j];
       for(let i=0;i<8;i++){
         const theta=i*Math.PI/4,q=scale*(.78+.35*r());
         a.push([x+Math.sin(theta)*w*q*.57,y+(j/4+(j>0&&j<4?r()*.12:0))*h,z+Math.cos(theta)*d*q*.57]);
       }
       if(last)for(let i=0;i<8;i++)face([last[i],last[(i+1)%8],a[(i+1)%8],a[i]],color,7);
       last=a;
     }
   }
   function lamp(x,z,y,color=0xfff8dc){
     box(x,y-.04,z,1.18,.09,.54,0x625f58);
     box(x,y-.096,z,1.08,.029,.47,color,4);
     for(const dx of [-.32,0,.32])box(x+dx,y-.114,z,.012,.015,.48,0xc5c5a9);
   }
   function house(x,z,w,h,d,shed=false){
     const c=shed?0x856149:r()>.5?0x828892:0x726762;
     box(x,h/2,z,w,h,d,c);
     const a=x-w/2-.28,b=x+w/2+.28,m=z-d/2-.4,n=z+d/2+.4;
     for(const X of [a,b]){
       face([[X,h,m],[X,h+2.4,z],[X,h,n]],c);
       if(shed){box(X,h*.36,z,.14,h*.72,d*.6,0x302d24);continue;}
       for(let j=0;j<h-1;j+=2.6)for(const t of [-1,1]){
         const xx=X+(X===a?.27:-.27),zz=z+1.74*t;
         box(xx,1.72+j,zz,.07,1.4,1.55,0x292836);
         box(xx,1.72+j,zz,.09,1.24,1.39,r()>.76?0xfbca77:0x121523,r()>.5?4:0);
         box(xx,1.72+j,zz,.115,1.25,.07,0x262433);box(xx,1.72+j,zz,.115,.07,1.4,0x262433);
       }
       box(X,1.07,z,.12,2.14,.94,0x272029);box(X,2.24,z,.9,.15,1.6,0x333031);
     }
     for(const Z of [m,n])face([[a,h,Z],[b,h,Z],[b,h+2.4,z],[a,h+2.4,z]],shed?0x565148:0x23232e);
     box(x+1,h+.95,z-1.6,.55,2.9,.65,c);
   }
   const metal=0x464342,brass=0xba8847,wood=0x644330;
   if(L!==11)floorPlane(0,floor,2);
   if(L<9)floorPlane(H,ceil,L===8?7:3);
   if(map.bounded)for(const s of [-1,1]){
     box(s*(W+.1),H/2,0,.2,H,2*D,walls,1);box(0,H/2,s*(D+.1),2*W,H,.2,walls,1);
   }
   for(const b of blocks){
     const {x,z,w,d,type,h}=b;
     switch(type){
     case 'seam':case 'wall':case 'pillar':case 'suite':
       box(x,h/2,z,w,h,d,walls,1);
       if(L===1)for(const dy of [.64,.96])box(x,dy,z,w+.02,.18,d+.02,0xd6ab4b);
       if(L===5){
         for(const y of [.15,1.04,H-.17])box(x,y,z,w+.05,.072,d+.05,brass);
         for(const dz of [-2.45,2.45]){
           const xx=x-Math.sign(x)*(w/2+.025);
           box(xx,1.26,z+dz,.1,2.52,1.5,0x3a251c);
           box(xx,1.22,z+dz,.14,2.44,1.25,wood);
           for(const y of [.62,1.84])box(xx,y,z+dz,.16,.83,.94,0x503323);
           box(xx,1.28,z+dz,.18,.22,.45,brass);
         }
       }
       break;
     case 'shutter':
       box(x,b.base+h/2,z,w,h,d,0x747e7c);
       for(let y=b.base+.05;y<H;y+=.14)box(x,y,z,w,.023,d+.025,metal);
       for(let j=0;j<12;j++)box(x-w/2+(j+.5)*w/12,b.base+.065,z,w/12,.13,d+.05,j%2?0xe3bc57:0x262b2d);
       break;
     case 'podium':
       box(x,h/2,z,w,h,d,0x646e73);
       box(x,h-.052,z,w+.01,.055,d+.01,0xe3bc57);
       for(const s of [-1,1])box(x+s*.74,h+.003,z,.05,.005,d-.12,0xcfd5cc);
       break;
     case 'crate':
       box(x,h/2,z,w,h,d,0x986c44);
       for(const y of [.11,h-.11])box(x,y,z,w+.05,.14,d+.05,0xbe945f);
       for(const dx of [-.52,.52])box(x+dx,h/2,z,.065,h+.03,d+.08,metal);
       box(x,h*.61,z+d/2,.45,.26,.035,0xe3d6b5);break;
     case 'bars':
       for(let a=-d/2;a<=d/2;a+=.21)box(x,h/2,z+a,.07,h,.07,metal);
       for(const y of [1,3])box(x,y,z,.13,.1,d,metal);break;
     case 'cabinet':
       box(x,h/2,z,w,h,d,0x515853);
       for(const s of [-1,1]){
         box(x+s*w*.239,h*.49,z,w*.45,h*.91,d+.05,0x777d73);
         for(let i=0;i<6;i++)box(x+s*w*.24,h*.66+i*.07,z,w*.33,.027,d+.08,0x201d19);
         box(x+s*w*.24,h*.55,z,.09,.09,d+.1,s===1?0xee5724:0x7cdd93,4);
       }break;
     case 'cooler':
       box(x,.54,z,.67,1.08,.64,0xe1dfd4);box(x,.8,z,.45,.37,.67,0x58666f);
       tube(x,1.37,z,.265,.6,1,0x6795b1);box(x,1.68,z,.36,.08,.36,0x8daab8);break;
     case 'books':
       box(x,h/2,z,w,h,d,wood);
       for(let j=0;j<5;j++)for(let k=0;k<24;k++)box(x+.38,.26+.44*j,z-1.83+.157*k,.13,.22+r()*.17,.139,[0x834e41,0xbaa782,0x38514e][Math.floor(r()*3)]);
       break;
     case 'chair':case 'table':
       box(x,.52,z,w,.12,d,wood);if(type==='chair')box(x,.83,z+.32,.8,.68,.09,wood);
       for(const sx of [-1,1])for(const sz of [-1,1])box(x+sx*w*.41,.25,z+sz*d*.41,.08,.5,.08,wood);break;
     case 'rock':rock(x,z,-.2,H+1,w,d,walls);rock(x,z,H,-H*.67,w,d,0x76685c);break;
     case 'spire':rock(x,z,0,h,w,d,0x938776);break;
     case 'house':case 'shed':house(x,z,w,h,d,type==='shed');break;
     case 'tree':
       tube(x,h*.34,z,.25,h*.68,1,wood,0,.6);
       for(let i=0;i<9;i++)rock(x+Math.sin(i*2)*1.27,z+Math.cos(i*2)*1.27,h*(.32+r()*.29),h*.58,2.5,2.5,i%2?0x636632:0x626b48);
       break;
     case 'reef':rock(x,z,-7,h,w,d,0x3c5055);break;
     }
   }
   if([0,1,3,4,7].includes(L)){
     const range=L===7?0:L===4||L===3?16:8;
     for(let x=-range;x<=range;x+=4)for(let z=-range;z<=range;z+=4){
       if(L===0||L===4||L===7||r()>.4)lamp(x,z,H,L===0?0xfffddc:0xe6f4fd);
     }
   }
   if(L===1||L===2||L===3){
     for(const s of [-1,1]){
       for(let j=0;j<3;j++){
         const x=s*(L===1?4+j*.36:L===2?1.35-j*.29:1.76-j*.24);
         const y=H-.36-j*.05;
         tube(x,y,0,.12,2*D,2,[0x9b5234,0x7e8380,0x554f43][j]);
         for(let z=-D+1;z<D;z+=3)tube(x,y,z,.15,.1,2,metal);
       }
       if(L===2)for(const t of [-1,1]){
         for(const y of [.55,1.1,2.35]){
           tube(1.63*s,y,6.65*t,.14,9.7,2,y===1.1?0xb25a35:0x8e8173);
           for(let z=2;z<11;z+=2)tube(1.63*s,y,z*t,.18,.15,2,metal);
         }
         tube(1.54*s,H/2,2.2*t,.11,H,1,0xa15d39);
       }
     }
     if(L===1)for(let x=-10;x<=10;x+=4)box(x,.008,0,.1,.014,11,0xcdb892);
     if(L===2)for(let z=-8;z<=8;z+=4)lamp(0,z,H,z===-4?0xf3ae55:0xf5efda);
   }
   if(L===4)for(const s of [-1,1])for(let z=-15;z<=15;z+=3){
     box(s*(W-.025),1.85,z,.08,2.3,2.84,0x67686b);
     box(s*(W-.09),1.83,z,.09,2.13,2.68,r()>.83?0xcadbe0:0x24252b,4);
     box(s*(W-.16),1.88,z,.1,2.2,.048,0x737a82);
   }
   if(L===5)for(const z of [-9,-3,3,9]){
     tube(0,H-.35,z,.033,.7,1,brass);
     tube(0,H-.68,z,.65,.085,1,brass);
     for(let i=0;i<8;i++){
       const x=.6*Math.cos(i*.7854),a=z+.6*Math.sin(i*.7854);
       tube(x,H-.53,a,.095,.31,1,0xffcc77,4,.72);
     }
     for(const s of [-1,1]){
       box(s*2.5,1.9,z,.14,.57,.14,brass);
       box(s*2.5,2.14,z,.29,.38,.3,0xffb35b,4);
     }
   }
   if(L===7)floorPlane(.065,0x718e9a,5);
   if(L===8){
     for(let i=0;i<100;i++)rock((r()-.5)*23,(r()-.5)*23,H,-.6-r()*3,.35+r(),.4+r(),0x928670);
     for(let i=0;i<65;i++)rock((r()-.5)*23,(r()-.5)*23,0,r()*.18,.2+r()*.37,.37,0x978470);
     for(let i=0;i<6;i++)box(1.33,.035,i*4-11,.12,.07,.35,0x8cd6c6,4);
   }
   if(L===9){
     for(const s of [-1,1])for(const t of [-1,1]){
       box(7.55*s,.04,7.55*t,8.9,.08,8.9,0x555f4b);
       box(3.27*s,.08,7.45*t,1.2,.14,9.1,0x898580);
       box(7.45*s,.08,3.27*t,9.1,.14,1.2,0x898580);
     }
     for(let i=-10;i<12;i+=4)box(0,.01,i,.068,.01,1.35,0xcbb57d);
     tube(3,3,0,.081,6,1,metal);box(2.39,5.96,0,1.25,.09,.09,metal);box(1.67,5.88,0,.76,.12,.32,0xffdf9c,4);
   }
   if(L===10){
     for(let i=0;i<4200;i++){
       const x=r()*24-12,z=r()*24-12;
       if(Math.abs(x)<1.15+.2*Math.sin(z*.52)||Math.abs(z)<.84)continue;
       const h=.73+r()*.43,w=r()*.079+.033;
       face([[x-w,0,z],[x+w,0,z],[x+.08,h,z+.1]],r()<.48?0xc69e51:0xe6c476,8);
       face([[x+.02,h-.25,z],[x+.13,h-.25,z],[x+.12,h+.15,z]],0xfbdd99,8);
     }
     for(const s of [-1,1]){
       for(let z=-11;z<=11;z+=3)box(2.3*s,.62,z,.13,1.25,.13,wood);
       for(const y of [.52,.98])box(2.3*s,y,0,.075,.1,24,wood);
       for(let j=0;j<8;j++)rock(s*(10+r()),-10+j*2.8,0,1+r()*2,2.8,2.5,0x66724a);
     }
   }
   if(L===11){floorPlane(0,0x365768,5);floorPlane(-7,0x58675f,7);floorPlane(H,0x748080,3);}
   for(const {x,z} of doors){
     if(L===0){
       box(x,1.43,z+.023,.03,2.86,.018,0xfffbca,4);
       box(x-.74,1.39,z+.021,.04,2.78,.02,0x6e552e);
       box(x+.74,1.39,z+.021,.04,2.78,.02,0x6e552e);
       box(x,2.77,z+.02,1.5,.04,.025,0x6e552e);
     }else if(L===8||L===11){
       const y=L===11?-7:0;
       for(const s of [-1,1])rock(x+s*1.7,z,y,4.5,2.36,2,0x534f49);
       rock(x,z,y+3,1.4,4.7,2,0x6c6653);
       box(x,y+2.85,z,.76,.1,.2,0x9cffe3,4);
     }else if(L>=9){
       tube(x+1,1.23,z,.055,2.46,1,metal);
       box(x+1,2.21,z,1.3,.45,.12,0x295542);box(x+1,2.21,z+.07,.7,.07,.02,0xf4e9bc,4);
       face([[x+.5,2.21,z+.09],[x+.82,2.36,z+.09],[x+.82,2.06,z+.09]],0xf4e9bc,4);
     }else{
       const color=L===5?wood:0x364040;
       box(x,1.28,z+.04,2.09,2.55,.08,L===5?brass:0x85837b);
       box(x,1.2,z+.1,1.87,2.4,.07,L===7?0x547c92:color);
       for(const s of [-1,1]){
         box(x+s*.46,1.77,z+.15,.37,.54,.03,L===7?0xafd2dd:0x93a395,4);
         box(x+s*.16,1.01,z+.19,.048,.41,.045,brass);
       }
       box(x,1.24,z+.145,.028,2.4,.06,0x101113);
       box(x,2.55,z+.16,.79,.13,.19,0x90ffd2,4);
     }
   }
   const g=new T.BufferGeometry();
   for(const [id,a,n] of [['position',pos,3],['normal',norm,3],['tint',col,3],['kind',kind,1]])g.setAttribute(id,new T.Float32BufferAttribute(a,n));
   const surface=new T.ShaderMaterial({uniforms:{...uniforms},vertexShader:vert,fragmentShader:frag,side:T.DoubleSide});
   const shade=document.createElement('canvas');shade.width=shade.height=256;
   const pen=shade.getContext('2d');
   pen.fillStyle='white';pen.fillRect(0,0,256,256);
   pen.shadowBlur=10;pen.shadowColor='#000c';pen.fillStyle='#444';
   for(const {x,z,w,d} of blocks)pen.fillRect(128+(x-w/2)*128/W,128+(z-d/2)*128/D,w*128/W,d*128/D);
   const ao=new T.CanvasTexture(shade);ao.flipY=false;
   surface.uniforms.contact={value:ao};surface.uniforms.halfSize={value:new T.Vector2(W,D)};
   const mesh=new T.Mesh(g,surface);
   scene.add(mesh);
   return mesh;
 }
 function drop(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.uniforms.contact.value.dispose();mesh.material.dispose();}
 function update(regions){
   if(!regions)return;
   const active=new Set(regions.map(reg=>reg.key));
   for(const [id,item] of pieces)if(!active.has(id)){drop(item);pieces.delete(id);}
   for(const reg of regions){
     if(!pieces.has(reg.key))pieces.set(reg.key,tile(Number(reg.key)));
     pieces.get(reg.key).position.set(reg.x,0,reg.z);
   }
 }
 return {scene,update,animate(time,aid,deep){
   uniforms.clock.value=time;uniforms.aid.value=aid;
   if(L===11){const sky=deep?0x092030:clear;uniforms.mist.value=rgb(sky);scene.background.setHex(sky);}
 },dispose(){for(const mesh of pieces.values())drop(mesh);tex.dispose();}};
}
