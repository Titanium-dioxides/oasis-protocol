using System;
using System.Collections;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;

namespace Oasis
{
    [DisallowMultipleComponent]
    public sealed class OasisClient : MonoBehaviour {
        public string server="http://127.0.0.1:4173";
        [Min(0)] public int startLevel;
        public bool unified;
        public Actions actions=new Actions();
        public bool Supports(string feature)=>Array.IndexOf(Current?.settings?.capabilities??Array.Empty<string>(),feature)>=0;
        public bool autoConnect=true;
        public event Action<Snapshot> Updated;
        public event Action<string> Failed;
        public Snapshot Current {get; private set;}
        public Region[] Regions {get;private set;}
        public bool Connected => !string.IsNullOrEmpty(session);
        string session,frame,known,action,door,origin;
        long seq;
        float yaw;
        Vector3 axis;
        Coroutine loop;

        void Start(){if(autoConnect)Connect();}
        public void Connect(){
            if(loop!=null || !isActiveAndEnabled)return;
            if(!Uri.TryCreate(server,UriKind.Absolute,out var uri) ||
                (uri.Scheme!="http" && uri.Scheme!="https")||uri.UserInfo.Length!=0){
                Failed?.Invoke("INVALID_SERVER");return;
            }
            origin=uri.GetLeftPart(UriPartial.Authority);
            loop=StartCoroutine(Pump());
        }
        public void SetMotion(Vector3 worldInput, Vector3 worldForward){
            worldInput.y=0;
            axis=Vector3.ClampMagnitude(worldInput,1);
            if(worldForward.x*worldForward.x+worldForward.z*worldForward.z>1e-8f)
                yaw=Protocol.Yaw(worldForward.x,worldForward.z);
        }
        public void Activate(){
            if(Connected && !string.IsNullOrEmpty(Current?.near)){action="use";door=Current.near;}
        }
        public void Assist(){if(!unified&&Connected)action="assist";}
        void OnApplicationFocus(bool focus){if(!focus){axis=Vector3.zero;actions=new Actions();}}
        void OnDisable(){Disconnect();}
        public void Disconnect(){
            if(loop!=null)StopCoroutine(loop);
            loop=null;
            if(Connected){
                var req=Post(new Command{op="leave",session=session});
                req.SendWebRequest().completed+=_=>req.Dispose();
            }
            Clear();
        }
        void Clear(){
            Current=null;Regions=null;
            session=frame=known=action=door=null;seq=0;axis=Vector3.zero;yaw=0;
        }
        UnityWebRequest Post(Command cmd){
            var req=new UnityWebRequest(origin+(unified?"/v2/spatial":"/spatial"),"POST");
            req.uploadHandler=new UploadHandlerRaw(Encoding.UTF8.GetBytes(JsonUtility.ToJson(unified?Unified.Encode(cmd,actions):cmd)));
            req.downloadHandler=new DownloadHandlerBuffer();
            req.SetRequestHeader("Content-Type","application/json");
            req.SetRequestHeader("Origin",origin);
            req.timeout=6;req.redirectLimit=0;
            return req;
        }
        IEnumerator Pump(){
            yield return null;
            while(true){
                bool joining=!Connected;
                var cmd=new Command {op=joining?"enter":action??"step",level=startLevel,
                    frame=frame,session=session,known=known,door=door,seq=joining?0:++seq,
                    x=axis.x,z=Protocol.LocalZ(axis.z),yaw=yaw};
                action=door=null;
                bool ok=false;
                using(var req=Post(cmd)){
                    actions.jump=false;
                    yield return req.SendWebRequest();
                    Reply r=null;
                    try{r=JsonUtility.FromJson<Reply>(req.downloadHandler.text);}catch(ArgumentException){}
                    if(req.result==UnityWebRequest.Result.Success && Protocol.Valid(r,unified)
                        && (!joining || !string.IsNullOrEmpty(r.session))
                        && (joining || r.seq>Current.seq)){
                        if(known!=r.sceneId && !Protocol.ValidRegions(r)){
                            known=null;Failed?.Invoke("INVALID_REGIONS");
                        }else{
                            if(joining)session=r.session;
                            if(known!=r.sceneId)Regions=r.regions;
                            if(r.settings==null&&frame==r.frame)r.settings=Current?.settings;
                            if(frame!=r.frame){actions=new Actions();action=door=null;axis=Vector3.zero;yaw=r.self.yaw;}
                            frame=r.frame;known=r.sceneId;
                            r.session=null;Current=r;ok=true;Updated?.Invoke(Current);
                        }
                    }else{
                        if(r?.error=="SPACE_EXPIRED")Clear();
                        Failed?.Invoke(r?.error??req.error??"INVALID_SNAPSHOT");
                    }
                }
                yield return new WaitForSecondsRealtime(ok ? .08f : .8f);
            }
        }
    }
}
