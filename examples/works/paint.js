import {buoys,rocks,harbor,plants,target} from './engine.js';
import {score} from './music.js';
const TAU=Math.PI*2,cos=Math.cos,sin=Math.sin;
const rand=i=>{const n=sin(i*77.5)*9223.37;return n-Math.floor(n);};
const ink='#132537',cream='#fff1c9',gold='#fbb458',rose='#ff7653',sky='#88ddd4';
let c;
function fill(col){c.fillStyle=col;c.fill();}
function line(col,w,...p){c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.strokeStyle=col;c.lineWidth=w;c.stroke();}
function poly(col,...p){c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();fill(col);}
function rect(col,x,y,w,h,r=0){c.fillStyle=col;if(!r)c.fillRect(x,y,w,h);else{c.beginPath();c.roundRect(x,y,w,h,r);fill(col);}}
function oval(col,x,y,w,h=w,angle=0){c.beginPath();c.ellipse(x,y,w,h,angle,0,TAU);fill(col);}
function ring(col,x,y,r,w=1){c.beginPath();c.arc(x,y,r,0,TAU);c.strokeStyle=col;c.lineWidth=w;c.stroke();}
function grad(y,end,...cols){const g=c.createLinearGradient(0,y,0,end);cols.forEach((k,i)=>g.addColorStop(i/(cols.length-1),k));return g;}
function halo(x,y,r,col){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');oval(g,x,y,r);}
function text(str,x,y,size,col=cream,align='center',font='Microsoft YaHei'){c.fillStyle=col;c.textAlign=align;c.font='500 '+size+'px "'+font+'",sans-serif';c.fillText(str,x,y);}
function local(x,y,a,k,draw){c.save();c.translate(x,y);c.rotate(a);c.scale(k,k);draw();c.restore();}
function stars(t,col,count=78){
  for(let i=0;i<count;i++){
    const x=(rand(i+1)*970+sin(t*.31+i)*6+970)%970,y=(rand(i+562)*540+540-t*(2+i%5)%540)%540;
    c.globalAlpha=.5+.4*sin(i*2+t*1.9);oval(col,x,y,.65+rand(i+31)*1.9);
  }c.globalAlpha=1;
}
function mountains(y,h,col,k){
  const points=[-20,557,-20,y];
  for(let x=-20;x<1050;x+=26)points.push(x,y-h*(.38+.23*sin(x*.012+k)+.16*cos(x*.029+k)+.17*rand(x+k)));
  poly(col,...points,1040,560);
}
function sun(t,x,y,r){
  halo(x,y,r*3.2,'#ffc566b0');oval('#ffeca8',x,y,r);
  for(let i=0;i<10;i++)rect('#ffdc9038',x-r,y+i*r*.09,2*r,2);
}
function gull(x,y,k,t,col=ink){
  local(x,y,0,k,()=>{const h=8*sin(t*4+x*.01);c.beginPath();c.moveTo(-22,-h);c.quadraticCurveTo(-8,-h-4,0,3);
    c.quadraticCurveTo(9,-h-4,22,-h);c.quadraticCurveTo(9,-h,1,7);c.quadraticCurveTo(-9,-h,-22,-h);fill(col);});
}
function tower(x,y,k,on=true){
  local(x,y,0,k,()=>{
    oval('#0d2634',0,12,56,18);
    poly('#f4d2a2',-21,5,-11,-82,11,-82,21,5);poly('#ac685f',8,-80,12,-80,22,5,12,5);
    poly('#c84939',-17,-28,-15,-46,15,-46,17,-28);
    rect(ink,-5,-13,10,19,3);rect(ink,-3,-66,6,11,2);
    rect(ink,-21,-86,42,6);rect(ink,-15,-108,30,24);rect(on?'#fff7bd':'#8d8d81',-10,-104,20,16);
    poly(rose,-21,-108,0,-127,21,-108);line(ink,2,0,-128,0,-140);
    if(on)halo(0,-95,68,'#ffe092dc');
  });
}
function ocean(t,y,x){
  rect(grad(y,560,'#75bbb5','#13526a',ink),0,y,960,555-y);
  for(let i=0;i<350;i++){
    const a=rand(i*3)*960,b=y+rand(800+i)*(550-y);
    rect(Math.abs(a-x)<46+(b-y)*.22?'#ffe9ac9a':'#bee9db54',a+8*sin(t+i),b,4+rand(i)*33,1+rand(i+1)*2);
  }
}
function shore(t,evening=false){
  rect(grad(0,390,...(evening?['#1f2957','#9a6383','#ffaa72']:['#427fb1','#8bd3d1','#ffcf8b'])),0,0,960,540);
  sun(t,640,230,69);
  for(let i=0;i<22;i++){
    const x=(rand(i+10)*1200+t*3)%1200-94,y=65+rand(i)*140;
    oval('#fff1ce49',x,y,92,5);oval('#fff1ce30',x+8,y-8,53,10);
  }
  mountains(321,70,evening?'#473f63':'#63959a',9);
  ocean(t,312,640);
  for(let i=0;i<8;i++)gull(408+i*35+t*5,134+sin(i*4)*22,.3+rand(i)*.34,t+i,'#283953');
  poly('#193747',-10,357,216,390,579,540,-10,550);
  for(let i=0;i<25;i++){
    const a=rand(i+7)*480-55,b=377+a*.27+rand(i)*88,w=40+rand(i+19)*63;
    rect('#284158',a,b,w,w);poly('#764752',a-5,b,a+14,b-16,a+w-9,b-16,a+w+5,b);
    for(let j=0;j<3;j++)rect(rand(i+j)>.48?gold:'#0c2735',a+6+j*w/3,b+8,10,14);
  }
  tower(851,377,1.16);
  rect('#172e40',100,54,12,494);line('#172e40',7,65,82,150,82);
  for(let y=68;y<100;y+=22){c.beginPath();c.moveTo(-20,y-42);c.lineTo(105,y);c.quadraticCurveTo(421,y+165,1000,y-65);c.strokeStyle='#273a50';c.lineWidth=2;c.stroke();}
}
// Hand-drawn silhouettes. Each hairstyle, head, arm and piano key has its own transform.
function pianist(x,y,k,mother,adult,t){
  local(x,y,0,k,()=>{
    const hair='#211d32',cloth=mother?'#388886':adult?'#375477':'#dc873e';
    c.beginPath();c.moveTo(-78,122);c.quadraticCurveTo(-83,26,-35,9);c.bezierCurveTo(-6,-5,42,-9,57,54);c.lineTo(83,148);c.lineTo(-83,148);fill(cloth);
    rect('#be7059',-21,-37,44,59,9);
    c.beginPath();c.moveTo(-39,3);c.lineTo(-7,35);c.lineTo(36,4);c.lineTo(10,51);fill('#fff0c4');
    local(3,-55,.12+.055*sin(1.5*t),1,()=>{
      oval(hair,-12,-13,61,67);
      if(mother)oval(hair,-68,-28,36,35);
      else{poly(hair,-71,-15,-67,53,-13,62,4,23);oval(hair,-35,14,37,43);}
      c.beginPath();c.moveTo(34,-40);c.quadraticCurveTo(47,-26,46,-2);c.lineTo(55,11);c.lineTo(46,14);
      c.quadraticCurveTo(43,42,26,43);c.quadraticCurveTo(-18,35,-25,8);c.quadraticCurveTo(-41,-60,34,-40);fill('#ffbf8a');
      oval('#f99570',-8,0,10,13);
      poly(hair,-36,-42,8,-67,46,-47,52,-10,28,-35,23,-13,14,-30,-1,14,-4,-17,-28,42);
      if(!mother){line('#f25544',5,-27,-38,-8,-31);line('#ffb965',2,-28,-32,-13,-26);}
      line('#54303a',2.1,23,-2,33,2,39,2);
      if(!adult&&cos(t*2)>.1)oval('#412b37',33,4,3,4);
      line('#ac5a4a',1.7,35,23,41,22);
      if(adult){oval('#ffefbb',33,8+Math.min(24,(t%4)**2*2),1.8,3);}
      c.beginPath();c.arc(-12,-12,61,3.56,5.49);c.strokeStyle='#ffba6f';c.lineWidth=3;c.stroke();
    });
    const wrist=78+sin(t*5)*5;
    line(cloth,34,9,40,34,99,105,wrist);
    line('#e89c77',12,103,wrist,128,wrist+1,139,wrist+7);
    line('#f8c28d',3,105,wrist-5,130,wrist-3);
  });
}
function room(t,adult,close){
  const x=adult?314:190;
  shore(t,adult);
  rect(adult?'#15234686':'#ffd07d36',0,0,960,540);
  for(const z of [22,311,600,887])rect('#394059',z,-5,13,402);
  rect('#423846',0,326,960,35);rect('#534151',0,351,960,200);
  for(let i=0;i<7;i++){
    const x=15+i*23;
    c.beginPath();c.moveTo(x,0);c.bezierCurveTo(x+53,159,x-47,255,x+130+sin(t+i*.4)*37,401);c.lineTo(0,392);c.lineTo(0,0);fill('#ffeacd29');
  }
  rect('#392739',574,112,386,391,10);rect('#211c2a',558,117,402,12);rect('#6d4041',587,144,373,146,5);
  rect('#352333',596,154,364,126);rect('#efcd91',708,176,150,100,4);
  for(let i=0;i<14;i++){rect('#877256',720,187+i*5,126,i===6?2:1);}
  rect('#170f20',439,321,528,116,6);rect('#f4cf99',437,319,523,16);
  for(let i=0;i<28;i++)rect('#251626',461+i*19,306,12,15,2);
  rect('#493046',524,358,436,132);rect('#1d182c',282,421,292,24,6);
  if(!adult)pianist(x+238,233,1.11,true,false,t);
  if(adult){rect('#392e49',34,393,165,119);rect('#97706a',40,392,156,12);rect('#c3a989',279,440,205,119);}
  pianist(adult?363:368,adult?233:265,adult?1.07:.8,false,adult,t+.4);
  halo(495,87,511,adult?'#c8865352':'#ffcd8666');
  if(close){rect('#15162b4d',0,0,960,540);pianist(370,326,2.3,true,false,t);}
  stars(t,'#ffe6a8',50);
}
function cassette(t){
  rect(grad(0,540,'#172637','#6f5b62'),0,0,960,540);
  for(let i=0;i<36;i++)line('#e6c08a14',rand(i)*5,0,15*i,960,15*i-80);
  local(480,244,-.1,1,()=>{
    rect('#080f1e87',-270,-125,570,332,26);rect('#1e1e2a',-285,-148,570,328,21);
    rect('#b4a990',-271,-134,542,249,14);rect('#f5d89d',-251,-121,502,75,5);
    text('给小禾的伴奏带',0,-69,34,'#65423d','center','KaiTi');
    rect('#c35b46',-269,-39,538,70);rect('#23232b',-223,-22,446,112,55);rect('#47404a',-88,6,176,59,7);
    for(const x of [-150,150])local(x,34,t*1.5,1,()=>{
      oval('#dcc393',0,0,45);oval('#242533',0,0,32);
      for(let j=0;j<6;j++)local(0,0,j*TAU/6,1,()=>rect('#e8cca1',-6,-38,12,17));
    });
    for(const x of [-263,263])for(const y of [-126,153]){oval('#a99781',x,y,7);line(ink,2,x-4,y,x+4,y);}
    for(let x=-65;x<=65;x+=13)rect('#d8bc8a',x,37,1,13);
  });halo(646,120,444,'#ffb06050');stars(t,'#ffe8ae',30);
}
function piano(t,answer){
  rect(grad(0,540,'#443141','#151626'),0,0,960,540);
  const played=score(answer).filter(a=>a.at<=t&&a.at+a.tail*.42>t);
  const colors=['#e9c896','#f5d9a2','#ffbf83','#fff0bf'];
  rect('#1c182b',35,129,890,218,13);
  for(let i=0;i<16;i++){
    const x=45+i*54,on=played.some(n=>Math.abs(n.key-(55+[0,2,4,5,7,9,11][i%7]+12*Math.floor(i/7)))<1);
    rect(on?gold:grad(110,339,'#92685d','#ffebb5'),x,136,52,on?185:199,4);
    if(on)halo(x+25,309,94,'#ffcc747b');
  }
  for(let i=0;i<15;i++)if(![2,6].includes(i%7))rect('#171524',84+i*54,134,29,117,4);
  for(let i=0;i<4;i++){
    const d=t-(32+i);
    ring('#ffebc28c',368+i*75,80,13,2);
    if(d>=0&&answer){oval(colors[i],368+i*75,80,10);halo(368+i*75,80,52,'#ffe69ca3');}
    if(d>=0&&d<1)ring('#fff1c9',368+i*75,80,15+d*18,1.5);
  }
  stars(t,cream,47);
}
function sheet(t){
  rect('#563b3a',0,0,960,540);
  local(475,260,-.083,1,()=>{
    rect('#ffdf9f',-363,-203,726,503);
    for(let n=0;n<3;n++){
      const y=-114+n*115;
      for(let i=0;i<5;i++)line('#8e6857',1,-322,y+i*10,322,y+i*10);
      for(let i=0;i<12;i++){
        const x=-290+i*52,h=y+10+5*(i%7),col=n===1&&i>=4&&i<=7?'#bd9170':'#443442';
        oval(col,x,h,8,5,-.4);line(col,2,x+7,h,x+7,h-31);
        if(n===1&&i>=4&&i<=7)line('#aa5742',3,x-17,y+47,x+19,y-21);
      }
    }
    text('小禾',0,-11,24,'#b0513a','center','KaiTi');
    ring('#b65c43',0,15,96,2);
  });
  halo(480,101,438,'#fff4bf40');stars(t,cream,26);
}
function film(s){
  const t=s.time;
  switch(s.shot){
    case 0:shore(t,t>35);break;
    case 1:room(t,false,false);break;
    case 2:room(t,false,true);break;
    case 3:piano(t,false);rect('#241625',32,125,898,214*Math.min(1,(t-16)*1.6),8);break;
    case 4:room(t,true,false);break;
    case 5:cassette(t);break;
    case 6:sheet(t);break;
    case 7:piano(t,s.answer);break;
    case 8:room(t,true,false);break;
  }
  rect(grad(321,540,'#0b102000','#0b1020e7'),0,321,960,220);
  if(t<4||t>=40){text('空 四 拍',480,187,52,'#fff6d9','center','STSong');text('F O U R    B E A T S',480,220,13);}
  const lines=s.caption.split('\n');
  lines.forEach((l,i)=>text(l,480,475-(lines.length-1-i)*36,26,'#fff6e5'));
  rect('#080e1c',0,0,960,24);rect('#080e1c',0,516,960,24);
  c.globalAlpha=Math.max(0,1-(t%4)*3)*.35;rect('#130e20',0,0,960,540);c.globalAlpha=1;
}
function sea(s,t){
  rect(grad(0,540,'#101c39','#23586a','#0c384b'),0,0,960,540);
  for(let x=0;x<=960;x+=80)line('#c4f3e413',1,x,0,x,540);
  for(let y=0;y<=540;y+=80)line('#c4f3e413',1,0,y,960,y);
  for(let i=0;i<470;i++){
    const x=(rand(i)*980+t*6)%980-5,y=rand(711+i)*540;
    line('#acf7ef33',1.2,x,y,x+rand(257+i)*22,y+sin(t+i)*3);
  }
  for(const rock of rocks){
    const {x,y,r}=rock;
    for(let j=0;j<5;j++)ring('#8ee7df22',x,y,r+6*j+sin(t+j)*2,2);
    const pts=[];
    for(let i=0;i<11;i++){const a=TAU*i/11,d=r*(.79+rand(i+x)*.27);pts.push(x+d*cos(a),y+d*sin(a));}
    poly('#131c33',...pts);
    poly('#43546b',...pts.slice(8),x+r*.1,y-r*.2);
    poly('#81949b',...pts.slice(14,20),x+r*.12,y-r*.44);
    oval('#92d2bf',x-r*.54,y+r*.71,5,2);
  }
  for(const [i,b] of buoys.entries()){
    local(b.x,b.y+sin(t*2+i)*3,0,1,()=>{
      if(s.lights[i]){ring(sky,0,0,13,2);line(sky,2,-6,1,-2,5,6,-5);return;}
      halo(0,0,69,'#ffad4aa2');ring('#ffd98e77',0,0,28+sin(t*2.8+i)*4);
      poly(rose,-10,-16,10,-16,12,7,-12,7);rect(cream,-6,-13,12,15,3);rect(ink,-12,-19,24,4);
      oval(gold,0,10,18,4);
    });
  }
  const {x,y,on}=s.call('render.light');
  if(on){
    const a=t*.8;local(x,y-96,a,1,()=>poly('#ffe9943d',0,0,460,-110,460,110));
  }
  ring(on?cream:'#b1e3d75a',x,y,harbor.r,2);tower(x,y,1,on);
  const b=s.boat;
  local(b.x,b.y,b.angle,1,()=>{
    for(let i=0;i<18;i++){
      const dx=(i*9+t*55)%75;
      oval('#acebe553',-12-dx,(i%2?1:-1)*(4+dx*.23),2.9,1.3);
    }
    poly('#07182b',-18,-10,9,-11,28,0,9,11,-18,10);poly(cream,-16,-8,6,-9,23,0,6,9,-16,8);
    rect(rose,-9,-6,15,12,2);rect('#455669',1,-5,5,10,2);oval(cream,15,0,2);
  });
  halo(b.x,b.y,42,'#ffedab3a');
  rect('#04162990',24,22,203,44,22);text('灯火  '+s.call('hud.map'),45,50,17,cream,'left');
  rect('#476477',135,41,71,6,3);rect(sky,135,41,71*s.energy,6,3);
  text(s.beacon.on?'归 航':'灯 塔',x,y+83,16);
}
const plantColors=['#ffe09e','#f18179','#94e5c3'];
function sprig(x,y,length,angle,depth,kind,t){
  const a=angle+.075*sin(t+x*.03),nx=x+length*sin(a),ny=y-length*cos(a);
  line('#467969',depth+1,x,y,nx,ny);
  oval('#4f9a76',nx-8,ny,11,4,.42+a);
  if(depth){sprig(nx,ny,length*.72,a-.44,depth-1,kind,t);sprig(nx,ny,length*.78,a+.49,depth-1,kind,t);return;}
  local(nx,ny,a,1,()=>{
    for(let j=0;j<5;j++)local(0,0,j*TAU/5,1,()=>oval(plantColors[kind],0,-8,kind===1?4:6,kind===2?12:8));
    oval('#bf6b47',0,0,4);
  });
}
function ingredient(id,x,y,k){
  local(x,y,0,k,()=>{
    if(id===0){poly('#70c9e8',0,-29,-16,1,16,1);oval('#70c9e8',0,5,17);oval('#e1f7df',-8,5,3,6);}
    if(id===1){
      for(let j=-3;j<=3;j++)local(0,15,j*.33,1,()=>{oval(j%2?'#fa936f':'#ffcf9a',0,-20,7,20);});
      oval('#f4755c',0,14,12,4);
    }
    if(id===2){for(let j=0;j<5;j++)local(0,0,TAU*j/5,1,()=>poly('#ffcb64',-10,6,0,-29,10,6));oval('#fff2b1',0,0,5);}
  });
}
function garden(s,t){
  rect(grad(0,540,'#81b6a5','#ffcb8c','#ed9877'),0,0,960,540);sun(t,691,129,76);
  mountains(265,126,'#75a797',6);mountains(309,105,'#416d65',2);
  for(let i=0;i<9;i++)rect('#1e504ee0',i*136-61,0,10,340);
  for(const y of [26,253,289])rect('#28494d',0,y,960,10);
  for(let i=0;i<50;i++){
    const x=rand(101+i)*960,y=rand(315+i)*100;
    line('#324e48',2,x,0,x,y);oval(i%2?'#427d56':'#275749',x,y,7,19,sin(i+t*.4));
  }
  rect(grad(300,540,'#b57250','#553943'),0,300,960,240);
  for(let i=0;i<5;i++)rect('#402f395a',0,307+i*60,960,3);
  for(let i=0;i<3;i++){
    const x=270+210*i;
    oval('#271d385a',x,318,81,16);
    rect('#e2fbdb36',x-64,156,128,153,37);oval('#e2fbdb35',x,167,64,45);
    rect('#a6e5d12d',x-69,196,6,89,3);rect('#fef6c79e',x-54,179,5,55,4);
    rect('#534145',x-61,271,122,39,11);oval('#78513e',x,275,60,13);
    if(s.grown.includes(i)){
      const k=s.grown.at(-1)===i&&s.sprout!==undefined?Math.min(1,(t-s.sprout)*1.6):1;
      local(x,278,0,Math.max(.001,k),()=>sprig(0,0,50,0,2,i,t));
      halo(x,197,78,plantColors[i]+'40');
    }else{text('?',x,233,37,'#ffedc1bc');}
    rect('#2b4748',x-75,298,150,35,17);
    text(s.grown.includes(i)?plants[i]:['雨滴与海','海与星辰','雨滴与星辰'][i],x,321,16);
    oval('#342d41',x,403,65,37);oval('#ecb576',x,398,61,33);oval('#75504b',x,396,54,28);
    ingredient(i,x,388+sin(t*2+i)*3,1);
    if(s.picker.x===x&&s.bag.includes(i))ring(cream,x,s.picker.y,46,2);
  }
  rect('#2b2133a6',227,464,506,47,22);
  text('花篮　'+s.call('hud.inventory'),480,495,20);
  stars(t,'#f9fbac',45);
}
function flock(s,t){
  rect(grad(0,540,'#436896','#e88c8d','#f7d09a'),0,0,960,540);sun(t,678,174,85);
  for(let i=0;i<28;i++){
    const x=(rand(100+i)*1200+t*(8+rand(i)*10))%1200-144;
    oval('#ffd2bb54',x,34+rand(13+i)*273,52+rand(i)*105,3+rand(14+i)*10);
  }
  mountains(373,110,'#965983',7);mountains(412,79,'#57487a',3);
  ocean(t,399,678);mountains(553,118,'#293856',8);
  halo(target.x,target.y,122,'#ffe2986b');ring('#fff4ca8a',target.x,target.y,76,1.6);
  for(let i=0;i<5;i++)line('#ffe5b9cc',2,target.x-36,target.y-18+10*i,target.x+19,target.y-18+10*i,target.x+29,target.y-25+10*i);
  text('暖 流',target.x,target.y+111,17);
  rect('rgba(28,29,70,'+(1-s.day)*.43+')',0,0,960,540);
  for(const b of s.birds){
    if(b.landed){gull(834+32*cos(b.id+t*.32),190+sin(b.id*1.7+t*.38)*46,.24,t+b.id,cream);continue;}
    if(t-b.seen<6){ring('#ffe8ce9c',b.last.x,b.last.y,17+6*sin(t*3));}
    local(b.x,b.y,.24*Math.sin(t+b.id),1,()=>gull(0,0,.4+rand(b.id)*.38,t*1.44+b.id,ink));
  }
  for(let i=0;i<32;i++){
    const x=(rand(300+i)*1150+t*(s.gust?140:52))%1150-90,y=rand(704+i)*540;
    line('#fff0d767',1,x,y,x+(s.gust?87:36),y+(s.gust?22:2));
  }
  text('已抵达　'+s.birds.filter(b=>b.landed).length+' / 18',38,54,21,cream,'left');
}
function radio(s,t){
  rect(grad(0,400,'#182345','#4d538b','#ea9076'),0,0,960,540);
  stars(t,cream,200);oval('#f8ddc5',479,103,51);oval('#303567',496,92,47);
  mountains(341,101,'#4b3c68',4);ocean(t,329,491);
  for(const x of [124,836]){
    const k=x===124?1:-1;
    poly('#151f38',x-200,294,x,303,x+100*k,356,x+72*k,391,x-179*k,461);
    for(let j=0;j<4;j++){
      const r=((t*46+j*37)%149);
      ring(s.signal?.won?'#ffdc8fbb':'#ffa0ac60',x,161,r,1.6);
    }
    line('#f99f82',4,x-18,306,x,161,x+18,306);line('#f99f82',2,x-13,265,x+10,217,x-7,206);
    oval(gold,x,161,6);halo(x,161,37,'#ff9c68a3');
    rect('#172743',x-57,280,114,53);rect(cream,x-45,292,35,23);rect(gold,x+10,293,20,21);
  }
  for(let i=0;i<150;i++){
    const x=213+i*3.6,amp=(s.signal?.won?40:11)*sin(i*3.14/150);
    const y=amp*sin(i*.27+t*3)*cos((s.dial+1)*i*.024+t);
    line(s.signal?.won?cream:'#ffb09e',2,x,266-y,x,266+y);
  }
  rect('#121933de',266,352,428,133,17);
  if(s.picker.x)halo(s.picker.x,s.picker.y,46,'#ffd19f55');
  for(let j=1;j<=9;j++){
    const x=280+j*40;
    line(j===s.dial?gold:'#9093ad',j===s.dial?4:2,x,381,x,j===s.dial?441:407);
    text(''+j,x,467,20,j===s.dial?gold:cream);
  }
  if(s.signal?.won)text('「收到，明天见。」',480,319,24);
}
let noise;
export function paint(canvas,s){
  c=canvas.getContext('2d',{alpha:false});c.save();c.scale(canvas.width/960,canvas.height/540);
  c.lineJoin='round';c.lineCap='round';
  const t=s.time;
  if(s.id==='rest')s.call('media.frames',()=>film(s));
  else if(s.id==='sail')sea(s,t);
  else if(s.id==='garden')garden(s,t);
  else if(s.id==='flock')flock(s,t);
  else radio(s,t);
  if(!noise){
    noise=document.createElement('canvas');noise.width=271;noise.height=271;
    const nc=noise.getContext('2d'),n=nc.createImageData(271,271);
    for(let j=0;j<n.data.length;j+=4){
      n.data[j]=n.data[j+1]=n.data[j+2]=rand(j)>.5?255:0;n.data[j+3]=rand(j+2)*13;
    }nc.putImageData(n,0,0);
  }
  rect(c.createPattern(noise,'repeat'),0,0,960,540);
  if(s.done&&s.id!=='rest'){
    rect('#10213ac9',282,209,396,112,13);
    text(s.id==='sail'?'三盏灯都回家了':'候鸟已全部抵达',480,263,28);
    text('用时  '+s.time.toFixed(1)+' 秒',480,295,17,sky);
  }
  c.restore();
}
