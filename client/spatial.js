// Spatial Genesis 1.6. Local metres, Y up. No global transform for level zero.
export const protocol='oasis-spatial/1.6.1';
export const levels=[
  {id:'empty',model:'probabilistic',frame:'local',window:3,trace:'none',capacity:2},
  {id:'concourse',model:'finite',frame:'global',history:0,trace:'live',capacity:32},
  {id:'baths',model:'finite',frame:'global',history:0,trace:'live',capacity:32}
];
export const travelSpeed=4.2;
export const span=24;
export const offsets=Array.from({length:9},(_,i)=>({x:i%3-1,z:Math.floor(i/3)-1}));
export function layout(level,seed=0){
  const hall=level!==0;
  let n=seed;
  const rand=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  const width=hall?13:span/2,depth=hall?13:span/2,height=hall?9:3.55;
  const blocks=[];
  const add=(x,z,w,d,type='column')=>blocks.push({x,z,w,d,type});
  if(hall){
    for(const x of [-9,9])for(const z of [-8,0,8])add(x,z,1.55,1.55);
    if(level===1)for(const x of [-3,3])add(x,3,1.1,3,'bench');
    else for(const x of [-5,5])for(const z of [-5,4])add(x,z,1.5,1.5);
  }else{
    // Four independently furnished bays. Keep both central axes traversable.
    // Edge setbacks let the host move an entire step before shifting the origin.
    for(const sx of [-1,1])for(const sz of [-1,1]){
      const style=Math.floor(rand()*6);
      const x=sx*(2.35+rand()*1.9),z=sz*(3+rand()*1.9);
      if(sx<0&&sz<0&&seed%4===0){
        add(-6,-6,6,.38,'exit');
        add(-8.8,-7.8,.4,3.6,'wing');
        continue;
      }
      if(style!==1)add(x,z,.86,.86);
      if(style===0){
        add(sx*7,sz*6,.45,7,'wing');
        add(sx*5,sz*9,4,.43,'wing');
      }else if(style===1){
        add(sx*5.8,sz*4.5,7.6,.42,'wing');
        add(sx*8,sz*7.3,.4,5.6,'wing');
      }else if(style===2){
        add(sx*7.5,sz*7,4.4,3.5,'wing');
      }else if(style===3){
        add(sx*6.2,sz*8.7,7.5,.38,'wing');
        add(sx*8,sz*3.8,2.5,.36,'wing');
      }else{
        add(x,sz*8,1,1);
        add(sx*8,z,1,1);
        if(style===4)add(sx*8,sz*8,1,1);
      }
    }
  }
  const doors=level===2?[['concourse','交汇层','LEVEL 01',0]]:hall?
    [['empty','初始空间','LEVEL 00',-6],['baths','静水浴场','LEVEL 02',0],['studio','创作者中心','CREATOR HUB',6]]:
    seed%4===0?[['concourse','交汇层','LEVEL 01',-6]]:[];
  return {level,width,depth,height,blocks,doors:doors.map(([id,title,label,x])=>({id,title,label,x,z:hall?-depth:-5.8}))};
}
export function doorway(map,p){
  return map.doors.find(d=>Math.abs(d.x-p.x)<1.55&&p.z>=d.z&&p.z-d.z<2.4);
}
export function walk(map,p,x,z,dt,overlaps){
  const distance=travelSpeed*Math.min(.35,Math.max(0,dt))/Math.max(1,Math.hypot(x,z));
  const r=.32;
  const open=(a,b)=>(!(map.bounded??Boolean(map.level))||(Math.abs(a)<=map.width-r&&Math.abs(b)<=map.depth-r))&&
    !map.blocks.some(o=>Math.abs(a-o.x)<o.w/2+r&&Math.abs(b-o.z)<o.d/2+r&&(!overlaps||overlaps(o)));
  const steps=Math.ceil(distance/.15);
  for(let i=0;i<steps;i++){
    const a=p.x+x*distance/steps,b=p.z+z*distance/steps;
    if(open(a,p.z))p.x=a;
    if(open(p.x,b))p.z=b;
  }
  return p;
}
