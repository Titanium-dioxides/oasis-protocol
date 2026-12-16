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
        public bool freeLook;
        public Vector3 origin;
        public string nativeWorld;
        public OasisHybrid hybrid;
        readonly Dictionary<string,Vector3> peerTargets=new Dictionary<string,Vector3>();
        Vector3 stage;
        GameObject guide;
        Renderer eye;
        public float sensitivity=2;
        OasisClient client;
        readonly Dictionary<string,Transform> tiles=new Dictionary<string,Transform>();
        readonly Dictionary<string,Transform> guests=new Dictionary<string,Transform>();
        string scene,frame;
        float yaw;
#if ENABLE_LEGACY_INPUT_MANAGER
        float pitch;
#endif
        Vector3 target;
        bool ready,menuOpen,ownsCursor,wasVisible=true;
        CursorLockMode previousLock=CursorLockMode.None;
        readonly List<Renderer> gates=new List<Renderer>();
        readonly List<Renderer> shutters=new List<Renderer>();
        bool? gateOpen;
        void ApplyCursor(){
            if(!ownsCursor)return;
            Cursor.lockState=menuOpen?CursorLockMode.None:CursorLockMode.Locked;
            Cursor.visible=menuOpen;
        }
        void OnApplicationFocus(bool focus){
            if(focus)ApplyCursor();
        }
        public void SetMenuOpen(bool open){
            menuOpen=open;
            ApplyCursor();
            if(!client)return;
            client.StopInput(open);
        }

        static Vector3 Pos(float x,float z) => new Vector3(x,0,Protocol.LocalZ(z));
        void OnEnable(){
            client=GetComponent<OasisClient>();
            if(!view)view=Camera.main;
            if(!view)view=new GameObject("Oasis Camera").AddComponent<Camera>();
            client.Updated+=Receive;
            if(client.Current!=null)Receive(client.Current);
        }
        void OnDisable(){
            if(ready && client)client.StopInput(false);
            if(ownsCursor){
                Cursor.lockState=previousLock;
                Cursor.visible=wasVisible;
                ownsCursor=false;
            }
            menuOpen=false;
            gates.Clear();shutters.Clear();gateOpen=null;
            client.Updated-=Receive;
            RemoveExcept(tiles,new HashSet<string>());RemoveExcept(guests,new HashSet<string>());
            if(guide)Destroy(guide);
            scene=frame=null;ready=false;
        }
        void Update(){
            if(!ready||client.Current==null)return;
#if ENABLE_LEGACY_INPUT_MANAGER
            if(keyboard && Application.isFocused && (Input.GetKeyDown(KeyCode.Escape)||Input.GetKeyDown(KeyCode.JoystickButton7)))
                SetMenuOpen(!menuOpen);
            if(!menuOpen && keyboard && Application.isFocused){
                if(freeLook||Input.GetMouseButton(0)){
                    yaw+=Input.GetAxisRaw("Mouse X")*sensitivity;
                    pitch=Mathf.Clamp(pitch-Input.GetAxisRaw("Mouse Y")*sensitivity,-80,80);
                }
                view.transform.rotation=Quaternion.Euler(pitch,yaw,0);
                var input=new Vector3((Input.GetKey(KeyCode.D)?1:0)-(Input.GetKey(KeyCode.A)?1:0),0,
                    (Input.GetKey(KeyCode.W)?1:0)-(Input.GetKey(KeyCode.S)?1:0));
                client.SetMotion(Quaternion.Euler(0,yaw,0)*input,view.transform.forward);
                if(client.unified){
                    client.actions.pitch=-pitch*Mathf.Deg2Rad;
                    client.actions.sprint=client.Supports("action.sprint")&&Input.GetKey(KeyCode.LeftShift);
                    client.actions.crouch=client.Supports("action.crouch")&&Input.GetKey(KeyCode.C);
                    if(Input.GetKeyDown(KeyCode.Space)){
                        if(client.Supports("action.dive"))client.actions.dive=!client.actions.dive;
                        else if(client.Supports("action.jump"))client.actions.jump=true;
                    }
                }
                if(Input.GetKeyDown(KeyCode.E))client.Activate();
                if(Input.GetKeyDown(KeyCode.M))client.Assist();
            }
#endif
            float blend=1-Mathf.Exp(-18*Time.unscaledDeltaTime);
            view.transform.position=hybrid==null?Vector3.Lerp(view.transform.position,target,blend):
                hybrid.Tick(client,menuOpen);
            foreach(var row in peerTargets){
                var guest=guests[row.Key];
                guest.position=Vector3.Lerp(guest.position,row.Value,blend);
            }
        }
        void Receive(Snapshot s){
            if(!isActiveAndEnabled)return;
            if(frame!=s.frame){
                RemoveExcept(tiles,new HashSet<string>());
                RemoveExcept(guests,new HashSet<string>());
                scene=null;
            }
            if(scene!=s.sceneId){
                bool original=!string.IsNullOrEmpty(nativeWorld)&&s.native?.engine=="unity"&&s.native.id==nativeWorld&&s.native.origin!=null;
                stage=original?new Vector3(s.native.origin.x,s.native.origin.y,-s.native.origin.z):origin;
                var keep=new HashSet<string>();
                var shift=Vector3.zero;
                foreach(var r in client.Regions){
                    keep.Add(r.key);
                    if(!tiles.TryGetValue(r.key,out var tile)){
                        tile=new GameObject("Oasis region "+r.key).transform;
                        tile.SetParent(transform,false);tiles.Add(r.key,tile);
                        Build(tile,r,original);
                    }else shift=stage+Pos(r.x,r.z)-tile.position;
                    tile.position=stage+Pos(r.x,r.z);
                }
                RemoveExcept(tiles,keep);
                gateOpen=null;
                if(ready)view.transform.position+=shift;
                scene=s.sceneId;
            }
            var cue=s.native?.guide;
            bool open=string.IsNullOrEmpty(s.native?.id)||s.native.open;
            if(open!=gateOpen){
                var color=open?Color.cyan:new Color(1,.42f,.08f);
                foreach(var gate in gates)if(gate)Tint(gate,color);
                foreach(var panel in shutters)if(panel)panel.enabled=!open;
                if(eye)Tint(eye,color);
                gateOpen=open;
            }
            if(!string.IsNullOrEmpty(cue?.id)){
                if(!guide){
                    guide=new GameObject("Oasis guide");
                    guide.transform.SetParent(transform,false);
                    var shell=Part(guide.transform,PrimitiveType.Sphere,"Shell",Vector3.zero,new Vector3(.42f,.38f,.38f));
                    Tint(shell,new Color(.93f,.94f,.98f));
                    var visor=Part(guide.transform,PrimitiveType.Sphere,"Visor",Vector3.forward*.08f,new Vector3(.37f,.24f,.28f));
                    Tint(visor,new Color(.06f,.1f,.16f));
                    eye=Part(guide.transform,PrimitiveType.Sphere,"Signal",Vector3.forward*.20f,new Vector3(.12f,.12f,.075f));
                    Tint(eye,open?Color.cyan:new Color(1,.42f,.08f));
                }
                guide.transform.position=stage+Pos(cue.x,cue.z)+Vector3.up*1.48f;
                var facing=Pos(s.self.x-cue.x,s.self.z-cue.z);
                if(facing.sqrMagnitude>.001f)guide.transform.forward=facing;
            }else if(guide)Destroy(guide);
            target=stage+Pos(s.self.x,s.self.z)+Vector3.up*(1.63f+(s.self.motion?.y??0)-.54f*(s.self.motion?.low??0)-s.self.depth);
            hybrid?.Confirm(client,target,!ready||frame!=s.frame);
            if(!ready||frame!=s.frame){
#if ENABLE_LEGACY_INPUT_MANAGER
                if(!ready && keyboard && freeLook){
                    previousLock=Cursor.lockState;wasVisible=Cursor.visible;
                    ownsCursor=true;ApplyCursor();
                }
#endif
                view.transform.position=target;frame=s.frame;ready=true;
                yaw=-s.self.yaw*Mathf.Rad2Deg;
#if ENABLE_LEGACY_INPUT_MANAGER
                pitch=0;
#endif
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
                var half=.9f-.27f*(p.motion?.low??0);
                guest.localScale=new Vector3(.5f,half,.5f);
                var position=stage+Pos(p.x,p.z)+Vector3.up*(half+(p.motion?.y??0)-p.depth);
                if(hybrid==null||!peerTargets.ContainsKey(p.id)||(guest.position-position).sqrMagnitude>4)
                    guest.position=position;
                if(hybrid!=null)peerTargets[p.id]=position;
                guest.rotation=Quaternion.Euler(0,-p.yaw*Mathf.Rad2Deg,0);
            }
            RemoveExcept(guests,live);
        }
        void RemoveExcept(Dictionary<string,Transform> set,HashSet<string> keep){
            foreach(var key in new List<string>(set.Keys))if(!keep.Contains(key)){
                if(set==tiles){
                    gates.RemoveAll(g=>!g||g.transform.parent==set[key]);
                    shutters.RemoveAll(g=>!g||g.transform.parent==set[key]);
                }
                if(set==guests)peerTargets.Remove(key);
                Destroy(set[key].gameObject);set.Remove(key);
            }
        }
        static void Tint(Renderer mesh,Color value){
            var properties=new MaterialPropertyBlock();
            properties.SetColor("_Color",value);properties.SetColor("_BaseColor",value);
            mesh.SetPropertyBlock(properties);
        }
        Renderer Part(Transform root,PrimitiveType type,string label,Vector3 position,Vector3 size){
            var obj=GameObject.CreatePrimitive(type);
            obj.name=label;obj.transform.SetParent(root,false);
            obj.GetComponent<Collider>().enabled=false;
            obj.transform.localPosition=position;
            obj.transform.localScale=size;
            var mesh=obj.GetComponent<Renderer>();
            if(surface)mesh.sharedMaterial=surface;
            return mesh;
        }
        void Build(Transform root,Region r,bool original){
            Renderer Box(string label,float x,float y,float z,float w,float h,float d){
                return Part(root,PrimitiveType.Cube,label,Pos(x,z)+Vector3.up*y,new Vector3(w,h,d));
            }
            bool decks=System.Array.Exists(r.blocks,b=>b.type=="deck");
            if(!original&&!decks)Box("Floor",0,-.06f,0,r.w,.12f,r.d);
            if(!original&&!decks&&r.bounded)foreach(float sign in new[]{-1f,1f}){
                Box("Wall",sign*(r.w/2+.08f),r.h/2,0,.16f,r.h,r.d);
                Box("Wall",0,r.h/2,sign*(r.d/2+.08f),r.w,r.h,.16f);
            }
            if(!original)foreach(var b in r.blocks){
                if(b.type=="void")continue;
                var h=b.h>0?b.h:b.type=="bench" ? .48f : r.h;
                Box(b.type,b.x,b.@base+h/2,b.z,b.w,h,b.d);
            }
            foreach(var door in r.doors){
                var frameColor=new Color(.15f,.21f,.28f);
                var x=door.x;
                var z=door.z+.1f;
                var panel=Box("Door "+door.id,x,1.15f,z,1.78f,2.3f,.06f);
                Tint(panel,new Color(.44f,.24f,.12f));
                shutters.Add(panel);
                foreach(var sign in new[]{-1f,1f}){
                    Tint(Box("Post",x+sign,1.2f,z,.2f,2.4f,.32f),frameColor);
                    gates.Add(Box("Signal",x+sign*.885f,1.15f,z,.05f,2.3f,.34f));
                }
                Tint(Box("Lintel",x,2.39f,z,2.2f,.22f,.32f),frameColor);
                gates.Add(Box("Signal",x,2.39f,z,.74f,.085f,.34f));
                gates.Add(Box("Threshold",x,.012f,z,1.8f,.025f,.42f));
            }
        }
        void OnGUI(){
            if(client.Current==null)return;
            var s=client.Current;
            if(!menuOpen){
#if ENABLE_LEGACY_INPUT_MANAGER
                if(Input.touchSupported && GUI.Button(new Rect(Screen.width-62,14,48,48),"II"))SetMenuOpen(true);
#endif
                if(!string.IsNullOrEmpty(s.near))GUI.Label(new Rect(Screen.width/2-140,Screen.height*.58f,320,50),"E   "+s.hint);
                return;
            }
            var width=Mathf.Min(Screen.width-32,380f);
            var left=(Screen.width-width)/2;
            var top=Screen.height/2-76;
            GUI.Box(new Rect(left,top,width,152),"OASIS   /   "+(string.IsNullOrEmpty(s.world)?"Level "+s.level:s.title));
            GUI.Label(new Rect(left+20,top+42,width-40,30),string.IsNullOrEmpty(s.near)?"Esc   返回游戏":"E   "+s.hint);
            if(GUI.Button(new Rect(left+20,top+88,width-40,44),"继续探索"))SetMenuOpen(false);
        }
    }
}
