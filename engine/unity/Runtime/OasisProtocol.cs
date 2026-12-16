using System;
using System.Collections.Generic;

namespace Oasis
{
    [Serializable] public class Block { public float x,z,w,d,h,@base; public string type; }
    [Serializable] public class Door { public float x,z; public string id,label,title; }
    [Serializable] public class Region {
        public string key; public float x,z,w,d,h; public bool bounded;
        public Block[] blocks; public Door[] doors;
    }
    [Serializable] public class Motion { public float y,vy,low,run,speed,pitch,forward,side; public bool air; }
    [Serializable] public class WorldSettings { public string format,world; public string[] capabilities; }
    [Serializable] public class Pose { public float x,z,yaw,depth; public Motion motion; public string id,name,tint; }
    [Serializable] public class NativePoint { public float x,y,z; }
    [Serializable] public class NativeGuide { public string id,name,line; public float x,z; }
    [Serializable] public class NativeState {
        public string id,engine,target,@event;
        public bool open;
        public long revision;
        public NativeGuide guide;
        public NativePoint origin;
    }
    [Serializable] public class Snapshot {
        public NativeState native;
        public string sdk,version,frame,sceneId,near,hint,href,world,title,instance,traveller,engine;
        public string[] assets;
        public int level; public long seq; public bool identified;
        public long @base,revision;
        public WorldSettings settings;
        public Pose self; public Pose[] peers; public Region[] regions;
    }
    [Serializable] public class Reply : Snapshot { public string session,error; public bool left; }
    [Serializable] public class Command {
        public string sdk=Protocol.Sdk, version=Protocol.Spatial;
        public string op,frame,session,known,door;
        public string engine="unity";
        public int level; public long seq;
        public float x,z,yaw;
    }
    [Serializable] public class Actions {
        public float x,z,yaw,pitch;
        public bool jump,sprint,crouch,dive,stop;
    }
    public static class Unified {
        public const string Version="oasis-unified/2.0.0";
        [Serializable] public class Enter { public string version=Version,op="enter"; public int level; }
        [Serializable] public class Leave { public string version=Version,op="leave",session; }
        [Serializable] public class Step {
            public string version=Version,op="step",session,frame,known;
            public long seq;
            public Actions actions;
        }
        [Serializable] public class Use : Step { public string door; }
        public static object Encode(Command c,Actions a){
            if(c.op=="enter")return new Enter {level=c.level};
            if(c.op=="leave")return new Leave {session=c.session};
            Step body=c.op=="use"?new Use{door=c.door}:new Step();
            body.op=c.op;body.frame=c.frame;body.session=c.session;body.known=c.known;body.seq=c.seq;
            a.x=c.x;a.z=c.z;a.yaw=c.yaw;body.actions=a;return body;
        }
    }
    public static class Protocol {
        public const string Sdk="oasis-engine-view/1.7.0", Spatial="oasis-spatial/1.6.1";
        public static float LocalZ(float z) => -z;
        public static float Yaw(float right,float forward) => (float)Math.Atan2(-right,forward);
        public static bool Valid(Reply r,bool unified=false) => r!=null &&
            (unified?r.version==Unified.Version&&r.@base==0&&r.revision>0:r.sdk==Sdk&&r.version==Spatial&&r.level<=2) &&
            r.level>=0 && r.self!=null && r.peers!=null &&
            !string.IsNullOrEmpty(r.frame) && !string.IsNullOrEmpty(r.sceneId);
        public static bool ValidRegions(Reply r) {
            if(r.regions==null || (r.version==Unified.Version?r.regions.Length!=1&&r.regions.Length!=9:r.regions.Length!=(r.level==0?9:1)))return false;
            var keys=new HashSet<string>();
            foreach(var t in r.regions)
                if(t==null||string.IsNullOrEmpty(t.key)||!keys.Add(t.key)||t.blocks==null||t.doors==null)return false;
            return true;
        }
    }
}
