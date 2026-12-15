export {body,drive,simulate,motor} from '../../sdk/motion.js';
const smooth=(value,target,k,dt)=>value+(target-value)*(1-Math.exp(-k*dt));
export function cameraMotion(){
  let phase=0,weight=0,lean=0,dip=0,rise=0,previous=0;
  return (b,step,yaw,dt,water,amount,options={})=>{
    const onGround=!water&&!b.air;
    if(onGround)phase+=step.meters*Math.PI/(1.61+.35*b.run-.59*b.low);
    const foot=Math.floor(phase/Math.PI);
    const sound=foot!==previous||step.landing>0;
    previous=foot;
    weight=smooth(weight,onGround?Math.min(1,b.pace/3):0,13,dt);
    lean=smooth(lean,b.vx*Math.cos(yaw)-b.vz*Math.sin(yaw),9,dt);
    if(step.landing&&options.impact!==false)rise=-Math.min(1.9,step.landing*.44);
    const decay=Math.exp(-17*dt),v=rise+17*dip;
    dip=(dip+v*dt)*decay;rise=(rise-17*v*dt)*decay;
    const a=weight*(1+.44*b.run-.35*b.low);
    return {sound,side:Math.sin(phase)*.024*a*amount,
      y:(-.028*Math.cos(2*phase)*a+dip)*amount,
      roll:options.tilt===false?0:(.0045*lean+.004*Math.sin(phase)*a)*amount,
      tilt:(dip*.13-.0028*Math.sin(2*phase)*a)*amount,
      fov:((options.zoom===false?0:b.run*5.5)-b.low*2)*amount};
  };
}
