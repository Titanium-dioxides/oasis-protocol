// SPDX-License-Identifier: MIT
using System;
using System.Collections;
using System.Text;
using System.Text.RegularExpressions;
using UnityEngine;
using UnityEngine.Networking;

namespace Oasis {
    // An explicit call sends one intent. The game owns its controls and presentation.
    [DisallowMultipleComponent]
    public sealed class OasisEvents : MonoBehaviour {
        public const string Version="oasis-events/0.1.0";
        public string server="http://127.0.0.1:4337";
        public string world;
        public bool Busy => pending!=null;
        public event Action<Reply> Confirmed;
        public event Action<string> Failed;
        UnityWebRequest pending;
        static readonly Regex Id=new Regex(@"\A[a-z][a-z0-9._-]{0,63}\z");

        [Serializable] class ReadRequest {
            public string version=Version,world,op="read";
        }
        [Serializable] class EmitRequest : ReadRequest {
            public string signal;
        }
        [Serializable] public sealed class Reply {
            public string version,world,portal;
            public int revision;
            public string[] facts;
            public bool Has(string id)=>Array.IndexOf(facts,id)>=0;
        }
        public bool Read()=>Submit(new ReadRequest{world=world});
        public bool Emit(string signal)=>Submit(new EmitRequest{world=world,op="emit",signal=signal});
        bool Submit(ReadRequest body){
            if(Busy||!isActiveAndEnabled)return false;
            if(!Id.IsMatch(world??"") || (body is EmitRequest emit && !Id.IsMatch(emit.signal??"")) ||
                !Uri.TryCreate(server,UriKind.Absolute,out var uri) ||
                (uri.Scheme!="https" && !(uri.Scheme=="http"&&uri.IsLoopback)) ||
                uri.UserInfo.Length!=0 || uri.PathAndQuery!="/" || uri.Fragment.Length!=0){
                Failed?.Invoke("INVALID_EVENT_CONFIGURATION");
                return false;
            }
            StartCoroutine(Exchange(uri.GetLeftPart(UriPartial.Authority)+"/events",body));
            return true;
        }
        IEnumerator Exchange(string url,ReadRequest body){
            var req=new UnityWebRequest(url,"POST");
            pending=req;
            UnityWebRequestAsyncOperation operation=null;
            try{
                req.uploadHandler=new UploadHandlerRaw(Encoding.UTF8.GetBytes(JsonUtility.ToJson(body)));
                req.downloadHandler=new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type","application/json");
                req.redirectLimit=0;
                req.timeout=4;
                operation=req.SendWebRequest();
            }catch(InvalidOperationException){ }
            if(operation!=null)yield return operation;
            if(pending!=req)yield break;
            Reply reply=null;
            if(operation!=null && req.result==UnityWebRequest.Result.Success){
                try{reply=JsonUtility.FromJson<Reply>(req.downloadHandler.text);}
                catch(ArgumentException){ }
            }
            pending=null;
            req.Dispose();
            if(reply==null || reply.version!=Version || reply.world!=body.world || world!=body.world ||
                reply.facts==null || reply.facts.Length>64 || reply.revision!=reply.facts.Length ||
                !Array.TrueForAll(reply.facts,id=>Id.IsMatch(id??"")) ||
                (!string.IsNullOrEmpty(reply.portal) && (body.op!="emit" || !Id.IsMatch(reply.portal)))){
                Failed?.Invoke("EVENT_UNAVAILABLE");
                yield break;
            }
            Confirmed?.Invoke(reply);
        }
        public void Cancel(){
            if(!Busy)return;
            StopAllCoroutines();
            pending.Abort();
            pending.Dispose();
            pending=null;
        }
        void OnDisable()=>Cancel();
    }
}
