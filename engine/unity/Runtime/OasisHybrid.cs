// SPDX-License-Identifier: MIT
using UnityEngine;

namespace Oasis
{
    // Presentation only. Coordinates here are Unity metres, never protocol input.
    // This motor targets the single-region, dry-land native map importer.
    public sealed class OasisHybrid {
        public const float Horizon=.20f;
        public const float SnapDistance=1.25f;
        public int HardCorrections {get;private set;}
        public bool Stalled {get;private set;}
        public CharacterController Motor {get;set;}
        Vector3 feet,velocity,error,confirmed;
        float received,eye;
        Region region;
        Pose pose;
        bool initialized;
        struct Sample { public Vector3 wanted; public float dt; public bool air; }
        readonly Sample[] recent=new Sample[64];
        int next,count;

        // Replay only presentation input since dispatch. This includes a turn or
        // key release while a request was in flight, without resending any action.
        Vector3 Replay(Vector3 speed,float interval){
            int first=next;
            float span=0;
            int used=0;
            while(used<count && span<interval){
                first=(first+recent.Length-1)%recent.Length;
                span+=recent[first].dt;
                used++;
            }
            Vector3 delta=Vector3.zero;
            for(int i=0;i<used;i++){
                var sample=recent[(first+i)%recent.Length];
                float trim=i==0?Mathf.Max(0,span-interval):0;
                delta+=Advance(ref speed,sample.wanted,sample.air,Mathf.Max(0,sample.dt-trim));
            }
            return delta;
        }

        static Vector3 Desired(Vector3 axis,Actions actions,float yaw){
            bool sprint=actions.sprint && axis.x*Mathf.Sin(yaw)+axis.z*Mathf.Cos(yaw)>.32f;
            return axis*(actions.crouch?1.85f:sprint?6.55f:4.2f);
        }
        static Vector3 Advance(ref Vector3 speed,Vector3 wanted,bool air,float dt){
            var delta=Vector3.zero;
            int n=Mathf.Max(1,Mathf.CeilToInt(dt*90));
            float h=dt/n;
            for(int i=0;i<n;i++){
                bool brake=Vector3.Dot(wanted-speed,speed)<0;
                speed=Vector3.MoveTowards(speed,wanted,(air?10:brake?44:32)*h);
                delta+=speed*h;
            }
            return delta;
        }
        void Warp(Vector3 point){
            feet=point;
            if(!Motor)return;
            Motor.enabled=false;
            Motor.transform.position=feet;
            Motor.enabled=true;
        }
        public void Confirm(OasisClient client,Vector3 camera,bool reset){
            pose=client.Current.self;
            region=client.Regions[0];
            received=Time.realtimeSinceStartup;
            Stalled=false;
            var m=pose.motion;
            eye=1.63f-.54f*(m?.low??0);
            confirmed=camera-Vector3.up*eye;
            if(!initialized||reset){
                initialized=true;
                count=next=0;
                velocity=error=Vector3.zero;
                Warp(confirmed);
                return;
            }
            // The authority integrates the previous intent up to this request.
            // Estimate the short interval since dispatch, then blend only the residual.
            var speed=m==null?Vector3.zero:
                Quaternion.Euler(0,-pose.yaw*Mathf.Rad2Deg,0)*new Vector3(m.side,0,m.forward)*m.speed;
            var estimated=confirmed+Replay(speed,Mathf.Min(Horizon,client.RoundTrip));
            error=estimated-feet;
            error.y=0;
            if((confirmed-feet).sqrMagnitude>SnapDistance*SnapDistance){
                HardCorrections++;
                count=next=0;
                Warp(confirmed);
                velocity=error=Vector3.zero;
            }
        }
        // The imported flat map also contains voids with no native collider.
        bool Allowed(Vector3 point){
            float x=point.x-confirmed.x+pose.x,z=confirmed.z-point.z+pose.z;
            if(region.bounded&&(Mathf.Abs(x-region.x)>region.w/2-.32f||
                Mathf.Abs(z-region.z)>region.d/2-.32f))return false;
            float y=pose.motion?.y??0,height=1.8f-.6f*(pose.motion?.low??0);
            foreach(var b in region.blocks){
                if(b.type=="deck"||b.@base>=y+height||b.@base+b.h<=y)continue;
                if(Mathf.Abs(x-region.x-b.x)<b.w/2+.32f&&Mathf.Abs(z-region.z-b.z)<b.d/2+.32f)return false;
            }
            return true;
        }
        public Vector3 Tick(OasisClient client,bool paused){
            float dt=Mathf.Min(.05f,Time.unscaledDeltaTime);
            Stalled=Time.realtimeSinceStartup-received>=Horizon;
            var wanted=Desired(client.MotionInput,client.actions,client.MotionYaw);
            if(paused||Stalled||client.actions.stop){
                velocity=Vector3.zero;
                count=next=0;
                error=confirmed-feet;
                error.y=0;
            }
            float blend=1-Mathf.Exp(-18*dt);
            var correction=error*blend;
            var movement=Vector3.zero;
            if(!paused&&!Stalled&&!client.actions.stop){
                var sample=new Sample{wanted=wanted,dt=dt,air=pose.motion?.air==true};
                recent[next]=sample;
                next=(next+1)%recent.Length;
                count=Mathf.Min(recent.Length,count+1);
                movement=Advance(ref velocity,wanted,sample.air,dt);
                // A late stationary snapshot must not push a walking player backwards.
                // Slow down until caught up; keep lateral correction and the hard limit.
                if(Vector3.Dot(movement,wanted)>0){
                    var direction=wanted.normalized;
                    float along=Vector3.Dot(movement+correction,direction);
                    if(along<0)correction-=direction*along;
                }
            }
            error-=correction;
            var delta=movement+correction;
            if(!Allowed(feet+Vector3.right*delta.x))delta.x=velocity.x=0;
            if(!Allowed(feet+delta))delta.z=velocity.z=0;
            delta.y=(confirmed.y-feet.y)*blend;
            if(Motor){
                Motor.Move(delta);
                feet=Motor.transform.position;
            }else feet+=delta;
            return feet+Vector3.up*eye;
        }
    }
}
