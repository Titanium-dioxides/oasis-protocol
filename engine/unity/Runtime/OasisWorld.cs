using System.Collections.Generic;
using UnityEngine;

namespace Oasis
{
    // Optional sample renderer. Subscribe directly to OasisClient for custom assets.
    [RequireComponent(typeof(OasisClient))]
    public sealed class OasisWorld : MonoBehaviour {
        public Camera view;
        public Material surface;
        public bool keyboard=true;
        public float sensitivity=2;
        OasisClient client;
        readonly Dictionary<string,Transform> tiles=new Dictionary<string,Transform>();
        readonly Dictionary<string,Transform> guests=new Dictionary<string,Transform>();
        string scene,frame;
        float yaw,pitch;
        Vector3 target;
        bool ready;

        static Vector3 Pos(float x,float z) => new Vector3(x,0,Protocol.LocalZ(z));
        void OnEnable(){
            client=GetComponent<OasisClient>();
            if(!view)view=Camera.main;
            if(!view)view=new GameObject("Oasis Camera").AddComponent<Camera>();
            client.Updated+=Receive;
            if(client.Current!=null)Receive(client.Current);
        }
        void OnDisable(){
            client.Updated-=Receive;
            RemoveExcept(tiles,new HashSet<string>());RemoveExcept(guests,new HashSet<string>());
            scene=frame=null;ready=false;
        }
        void Update(){
            if(!ready)return;
#if ENABLE_LEGACY_INPUT_MANAGER
            if(keyboard && Application.isFocused){
                if(Input.GetMouseButton(0)){
                    yaw+=Input.GetAxisRaw("Mouse X")*sensitivity;
                    pitch=Mathf.Clamp(pitch-Input.GetAxisRaw("Mouse Y")*sensitivity,-80,80);
                }
                view.transform.rotation=Quaternion.Euler(pitch,yaw,0);
                var input=new Vector3((Input.GetKey(KeyCode.D)?1:0)-(Input.GetKey(KeyCode.A)?1:0),0,
                    (Input.GetKey(KeyCode.W)?1:0)-(Input.GetKey(KeyCode.S)?1:0));
                client.SetMotion(Quaternion.Euler(0,yaw,0)*input,view.transform.forward);
                if(Input.GetKeyDown(KeyCode.E))client.Activate();
                if(Input.GetKeyDown(KeyCode.M))client.Assist();
            }
#endif
            view.transform.position=Vector3.Lerp(view.transform.position,target,1-Mathf.Exp(-18*Time.unscaledDeltaTime));
        }
        void Receive(Snapshot s){
            if(frame!=s.frame){
                RemoveExcept(tiles,new HashSet<string>());
                scene=null;
            }
            if(scene!=s.sceneId){
                var keep=new HashSet<string>();
                var shift=Vector3.zero;
                foreach(var r in client.Regions){
                    keep.Add(r.key);
                    if(!tiles.TryGetValue(r.key,out var tile)){
                        tile=new GameObject("Oasis region "+r.key).transform;
                        tile.SetParent(transform,false);tiles.Add(r.key,tile);
                        Build(tile,r);
                    }else shift=Pos(r.x,r.z)-tile.position;
                    tile.position=Pos(r.x,r.z);
                }
                RemoveExcept(tiles,keep);
                if(ready)view.transform.position+=shift;
                scene=s.sceneId;
            }
            target=Pos(s.self.x,s.self.z)+Vector3.up*1.63f;
            if(!ready||frame!=s.frame){
                view.transform.position=target;frame=s.frame;ready=true;
                yaw=-s.self.yaw*Mathf.Rad2Deg;pitch=0;
                view.transform.rotation=Quaternion.Euler(0,yaw,0);
            }
            var live=new HashSet<string>();
            foreach(var p in s.peers){
                live.Add(p.id);
                if(!guests.TryGetValue(p.id,out var guest)){
                    guest=GameObject.CreatePrimitive(PrimitiveType.Capsule).transform;
                    guest.SetParent(transform,false);guest.localScale=new Vector3(.5f,.9f,.5f);
                    guest.GetComponent<Collider>().enabled=false;
                    if(!string.IsNullOrEmpty(p.tint)&&ColorUtility.TryParseHtmlString(p.tint,out var color)){
                        var props=new MaterialPropertyBlock();
                        props.SetColor("_Color",color);props.SetColor("_BaseColor",color);
                        guest.GetComponent<Renderer>().SetPropertyBlock(props);
                    }
                    guests.Add(p.id,guest);
                }
                guest.position=Pos(p.x,p.z)+Vector3.up*.9f;
                guest.rotation=Quaternion.Euler(0,-p.yaw*Mathf.Rad2Deg,0);
            }
        }
        void RemoveExcept(Dictionary<string,Transform> set,HashSet<string> keep){
            foreach(var key in new List<string>(set.Keys))if(!keep.Contains(key)){
                Destroy(set[key].gameObject);set.Remove(key);
            }
        }
        void Build(Transform root,Region r){
            void Box(string label,float x,float y,float z,float w,float h,float d){
                var obj=GameObject.CreatePrimitive(PrimitiveType.Cube);
                obj.name=label;obj.transform.SetParent(root,false);
                obj.transform.localPosition=Pos(x,z)+Vector3.up*y;
                obj.transform.localScale=new Vector3(w,h,d);
                if(surface)obj.GetComponent<Renderer>().sharedMaterial=surface;
            }
            Box("Floor",0,-.06f,0,r.w,.12f,r.d);
            if(r.bounded)foreach(float sign in new[]{-1f,1f}){
                Box("Wall",sign*(r.w/2+.08f),r.h/2,0,.16f,r.h,r.d);
                Box("Wall",0,r.h/2,sign*(r.d/2+.08f),r.w,r.h,.16f);
            }
            foreach(var b in r.blocks){
                var h=b.type=="bench" ? .48f : r.h;
                Box(b.type,b.x,h/2,b.z,b.w,h,b.d);
            }
            foreach(var door in r.doors)
                Box("Door "+door.id,door.x,1.2f,door.z+.1f,2,2.4f,.15f);
        }
        void OnGUI(){
            if(client.Current==null)return;
            var s=client.Current;
            GUI.Label(new Rect(20,20,560,30),"OASIS   /   "+(string.IsNullOrEmpty(s.world)?"Level "+s.level:s.title)+"     "+(string.IsNullOrEmpty(s.near)?"":"E   "+s.hint));
        }
    }
}
