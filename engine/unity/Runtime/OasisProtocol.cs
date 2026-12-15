using System;
using System.Collections.Generic;

namespace Oasis
{
    [Serializable] public class Block { public float x,z,w,d; public string type; }
    [Serializable] public class Door { public float x,z; public string id,label,title; }
    [Serializable] public class Region {
        public string key; public float x,z,w,d,h; public bool bounded;
        public Block[] blocks; public Door[] doors;
    }
    [Serializable] public class Pose { public float x,z,yaw; public string id,name,tint; }
    [Serializable] public class Snapshot {
        public string sdk,version,frame,sceneId,near,hint,href,world,title,instance,traveller,engine;
        public string[] assets;
        public int level; public long seq; public bool identified;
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
    public static class Protocol {
        public const string Sdk="oasis-engine-view/1.7.0", Spatial="oasis-spatial/1.6.1";
        public static float LocalZ(float z) => -z;
        public static float Yaw(float right,float forward) => (float)Math.Atan2(-right,forward);
        public static bool Valid(Reply r) => r!=null && r.sdk==Sdk && r.version==Spatial &&
            r.level>=0 && r.level<=2 && r.self!=null && r.peers!=null &&
            !string.IsNullOrEmpty(r.frame) && !string.IsNullOrEmpty(r.sceneId);
        public static bool ValidRegions(Reply r) {
            if(r.regions==null || r.regions.Length!=(r.level==0?9:1))return false;
            var keys=new HashSet<string>();
            foreach(var t in r.regions)
                if(t==null||string.IsNullOrEmpty(t.key)||!keys.Add(t.key)||t.blocks==null||t.doors==null)return false;
            return true;
        }
    }
}
