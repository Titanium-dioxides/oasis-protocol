// Text, space plans and scenery in this series are adaptations. See CREDITS.md.
import {profile} from '../../sdk/settings.js';
export {motor} from './motion.js';
const halls=[
  ['阈限','Threshold','非线性 · 独行','墙纸渗出潮气，顶灯一直在响。寻找墙纸错位的地方，切出这片无人区。','切出墙纸',1],
  ['宜居地带','Habitable Zone','延展 · 偶遇','水汽沿混凝土柱凝结。补给箱附近有通往检修通道的铁门，侧面有两条支线。','检修入口',2],
  ['废弃检修隧道','Abandoned Utility Halls','欧氏 · 无界','管道沿墙延伸，明暗相间。这一层保留本次旅程的布局，原路折返会回到相同的岔口。','配电间',3],
  ['发电站','Electrical Station','有限 · 取样区','砖墙、配电柜和封锁栅栏把机房分割开。原层总面积未知，这里只开放一座可实测的站区。','员工通道',4],
  ['废弃办公室','Abandoned Office','有限 · 取样区','几乎搬空的办公楼里还留着饮水机。留意封黑的窗。这里选取一层固定办公区，可以与其他人会合。','办公楼梯',5],
  ['恐怖旅馆','Terror Hotel','延展 · 偶遇','黄铜灯照着洁净的地毯。越过老式客房，循着蒸汽声寻找锅炉间。','锅炉间',6],
  ['熄灯','Lights Out','延展 · 感知','此处没有可见光。开启声音，听海浪接近。可打开实验用的轮廓辅助，按原设定默认全黑。','循声下楼',7],
  ['深海恐惧','Thalassophobia','有限 · 入口房','书架和茶几的底部浸在水里。打开正前方的门，重力会改变，你会从海面上方坠落。','越过门槛',11],
  ['洞穴系统','Cave Systems','非线性 · 偶遇','钟乳石、潮湿的岩壁和人工路标。洞穴会扭曲方向，跟随第九路的箭头前往地表。','第九路',9],
  ['郊区','The Suburbs','延展 · 偶遇','时间停在午夜。越过一排排独栋住宅，沿人行道寻找通往草地的小径。','草地小径',10],
  ['丰收','Bumper Crop','延展 · 偶遇','麦田在阴天下延伸，树篱把田野分成许多地块。这里是本次调查的终点，仍可继续向远处走。','返回起点 · 实验捷径',0],
  ['深海恐惧 · 海域','Open Water','延展 · 潜游','门已远在头顶。使用潜浮动作下潜，在水下岩拱附近进入洞穴。再次操作上浮。海域深度经过压缩。','海底洞穴',8]
];
export const number=i=>String(i===11?7:i).padStart(2,'0');
function settings(i){
 const caps=['action.move','action.activate','audio.ambient','audio.captions','hud.compass','hud.reticle','hud.stats'];
 if(i!==6)caps.push('video.luminance');
 if(i!==11)caps.push('audio.steps');
 if(i!==7)caps.push('action.sprint');
 if(i!==7&&i!==11)caps.push('action.crouch','action.jump');
 if(i===11)caps.push('action.dive');
 if(i===6)caps.push('action.outline');
 if(i===1||i===4)caps.push('action.cycle');
 return profile('backrooms/br-'+i,caps);
}
export const levels=halls.map(([name,en,type,description,exit,to],i)=>({
  id:'br-'+i,settings:settings(i),name,en,type,description,exit,to,entry:i<11,capacity:i===7?8:16,
  model:[3,4,7].includes(i)?'finite':'probabilistic',spawn:i===7?3:5,solo:i===0
}));
// The key belongs to a visit. No global world origin or distance counter.
levels[2].tileKey=(key,x,z)=>(key+x*19349663+z*73856093+2**46)%(2**46);
export function random(seed){
  let n=seed>>>0;
  return ()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);
}
export function layout(level,seed=0){
  const spec=levels[level],bounded=spec.model==='finite',r=random(seed+level*127);
  const width=level===7?4.8:bounded?21:12,depth=level===7?5:bounded?18:12;
  const height=[3,4.6,3.4,4.8,3.5,4,2.65,3.2,7,24,24,5][level];
  const blocks=[],doors=[];
  const add=(x,z,w,d,type='wall',h=height)=>blocks.push({x,z,w,d,type,h});
  const link=(x,z,to,title)=>doors.push({id:'br-'+to,title,x,z,to,...(level===11?{depth:5}:{})});
  const exit=bounded||seed%4===0;
  const side=({2:1.75,5:2.65,6:1.34})[level];
  if(exit)link(side?-side-2.1:level===0?-2.42:0,bounded?-depth+.28:side?-side+.22:level===0?-5.8:-8,spec.to,spec.exit);
  if(level===1&&exit){link(-7,-5,4,'办公电梯');link(7,-5,5,'旅馆货梯');}
  if(level===4)link(12,-depth+.28,6,'暗梯');
  const sides=[-1,1];
  if(level===0){
    for(const s of sides){
      const x=s*(3.5+r()*2);
      add(x,2, .28,5+r()*4);
      add(x+s*1.4,-2,3.1,.26);
      add(s*(6+r()*2),7,4+r()*3,.28);
      add(s*(2.4+r()*2),-7,1.3,1.3);
      if(s===1)add(3.3,-3.5,4.75,.34);
      add(s*9,-6,.3,7);
      if(r()>.4)add(s*7,3,.82,.82);
    }
    if(exit)add(-2.42,-5.89,3.85,.18,'seam');
    else if(r()>.48)add(r()*4-2,-4,5,.32);
  }
  if(level===1){
    for(const x of [-9,-3,3,9])for(const z of [-9,-3,3,9])add(x,z,.92,.92,'pillar');
    for(const s of sides){
      add(s*6,1,1.6,1.5,'crate',1.5);
      add(s*4.5,6,1.5,1.5,'crate',1+r());
      add(s*10,2,2,9,'wall');
    }
  }
  if([2,5,6].includes(level)){
    const gap=level===2?1.75:level===5?2.65:1.34;
    for(const s of sides)for(const t of sides){
      const inside=gap+r()*.55,far=11.5;
      add(s*(far+inside)/2,t*(far+gap)/2,far-inside,far-gap,level===5?'suite':'wall');
    }
  }
  if(level===3){
    for(const s of sides){
      for(const z of [-12,-3,6,14]){
        add(s*5,z,5,1,'wall');
        add(s*10,z-1, .45,6,'bars');
        add(s*15,z,3.5,2.6,'cabinet',3.4);
        add(s*3.9,z+1.1,2,1.2,'cabinet',2.65);
      }
      add(s*17,1,7,.45,'bars');
    }
  }
  if(level===4){
    // Two optional paths off the unobstructed central aisle.
    blocks.push({x:-2.1,z:2,w:2.3,d:.48,base:1.28,h:height-1.28,type:'shutter'});
    add(2.1,2,2.3,1.2,'podium',.34);
    for(const s of sides){
      for(const x of [4,12,18])for(const z of [-10,-2,6,14])add(s*x,z,.85,.85,'pillar');
      for(const z of [-6,10]){add(s*8,z,10,.2);add(s*16,z+2,.2,8);}
      add(s*3.2,-2,.72,.72,'cooler',1.5);
    }
  }
  if(level===7){
    add(-4.4,-.3,.72,4,'books',2.4);add(2.1,-1,1.9,1,'table',.6);add(2.25,1,.8,.8,'chair',.95);
  }
  if(level===8){
    for(const s of sides)for(let j=-2;j<=2;j++){
      add(s*(4+r()*2),j*4.3,3+r()*1.6,3.5+r()*1.8,'rock');
      add(s*(1.8+r()*1.4),j*4.6,.65,.65,'spire',.5+r()*2);
    }
  }
  if(level===9){
    for(const s of sides)for(const t of sides)add(s*7.9,t*7.65,6.6,6.9,'house',r()>.58?5.5:3);
  }
  if(level===10)for(const s of sides){
    add(s*(7+r()*2),-7,1,1,'tree',5+r()*3);
    if(r()>.4)add(s*8,7,5,4,'shed',3);
  }
  if(level===11)for(const s of sides)add(s*(6+r()*2),r()*16-8,3,3,'reef',r()*4+3);
  if(exit&&![0,7,8,9,10,11].includes(level))for(const d of doors)add(d.x,d.z-.1,2.25,.22,'panel',2.7);
  return {level,seed,width,depth,height,bounded,blocks,doors,dive:level===11?5:0};
}
