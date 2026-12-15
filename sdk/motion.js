// Browser prediction and the JavaScript authority share these movement rules.
// Input describes intent only. All velocities and heights come from this simulation.
export function body(){
  return {air:false,covered:false,vx:0,vz:0,y:0,vy:0,low:0,run:0,pace:0,pitch:0,facing:0,targetX:0,targetZ:0,crouch:false,sprinting:false};
}
export function drive(b,map,x,z,yaw,cmd={}){
  const water=!!map.dive;
  const scale=Math.max(1,Math.hypot(x,z));
  b.facing=yaw;
  b.crouch=!water&&(b.covered||cmd?.crouch===true);
  b.sprinting=!b.crouch&&cmd?.sprint===true&&(x*Math.sin(yaw)-z*Math.cos(yaw))/scale>.32;
  const speed=water?(b.sprinting?4.2:2.9):b.crouch?1.85:b.sprinting?6.55:4.2;
  b.targetX=x*speed/scale;b.targetZ=z*speed/scale;
  b.pitch=Number.isFinite(cmd?.pitch)?Math.max(-1.48,Math.min(1.48,cmd.pitch)):0;
  if(!water&&!b.crouch&&cmd?.jump===true&&!b.air&&b.vy===0){b.vy=4.1;b.air=true;}
  if(cmd?.stop===true)b.targetX=b.targetZ=b.vx=b.vz=0;
}
const smooth=(value,target,k,dt)=>value+(target-value)*(1-Math.exp(-k*dt));
export function simulate(b,p,map,dt,walk){
  dt=Math.max(0,Math.min(.35,dt));
  const n=Math.ceil(dt*90),h=n?dt/n:0;
  let meters=0,landing=0;
  const stature=()=>1.8-.6*b.low;
  const overlaps=o=>b.y<(o.base??0)+(o.h??Infinity)&&b.y+stature()>(o.base??0);
  const ceiling=map.height??Infinity;
  for(let i=0;i<n;i++){
    const dx=b.targetX-b.vx,dz=b.targetZ-b.vz;
    const braking=dx*b.vx+dz*b.vz<0;
    const accel=map.dive?12:b.air?10:braking?44:32;
    const step=Math.min(1,accel*h/Math.max(.0001,Math.hypot(dx,dz)));
    b.vx+=dx*step;b.vz+=dz*step;
    const x=p.x,z=p.z,s=Math.hypot(b.vx,b.vz);
    if(s>.0001){
      walk(map,p,b.vx/s,b.vz/s,h*s/4.2,map.dive?undefined:overlaps);
      if(Math.abs(p.x-x)<.000001)b.vx=0;
      if(Math.abs(p.z-z)<.000001)b.vz=0;
    }
    meters+=Math.hypot(p.x-x,p.z-z);
    let floor=0,roof=ceiling;
    if(!map.dive)for(const o of map.blocks){
      if(Math.abs(p.x-o.x)>=o.w/2+.32||Math.abs(p.z-o.z)>=o.d/2+.32)continue;
      const bottom=o.base??0,top=bottom+(o.h??Infinity);
      if(top<=b.y)floor=Math.max(floor,top);
      if(bottom>=b.y+stature())roof=Math.min(roof,bottom);
    }
    if(b.vy||b.y>floor){
      b.y+=b.vy*h-8.6*h*h;b.vy-=17.2*h;
      if(b.y+stature()>roof){b.y=roof-stature();b.vy=Math.min(0,b.vy);}
      if(b.y<=floor){landing=Math.abs(b.vy);b.y=floor;b.vy=0;}
    }
    b.air=b.y>floor||b.vy!==0;
    b.covered=roof-b.y<1.8;
    b.low=smooth(b.low,b.crouch||b.covered?1:0,14,h);
    b.pace=Math.hypot(b.vx,b.vz);
    b.run=smooth(b.run,b.sprinting&&b.pace>4.25?1:0,9,h);
  }
  return {meters,landing};
}
export const motor={
  create:body,drive,simulate,
  pose(b){
    const c=Math.cos(b.facing),s=Math.sin(b.facing),scale=Math.max(.01,b.pace);
    return {y:b.y,air:b.air,vy:b.vy,low:b.low,run:b.run,speed:b.pace,pitch:b.pitch,
      forward:(b.vx*s-b.vz*c)/scale,side:(b.vx*c+b.vz*s)/scale};
  }
};
