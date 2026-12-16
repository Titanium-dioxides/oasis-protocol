// SPDX-License-Identifier: MIT
using Oasis;
using UnityEngine;

// The scene owns presentation, input and proximity. The SDK never drives the pawn.
public sealed class RampsEvents : MonoBehaviour {
    public OasisVisit visit;
    public OasisEvents Link {get; private set;}
    public bool Active {get; private set;}
    public bool Lit {get; private set;}
    public bool Offline {get; private set;}
    GameObject markers;
    Renderer beacon,header;
    bool passing;
    static readonly Vector3 Lamp=new Vector3(-1,1.55f,1.8f);
    static readonly Vector3 Gate=new Vector3(0,1.6f,5);
    bool Local => visit && visit.isActiveAndEnabled && !visit.Client &&
        !visit.Visiting && (visit.CanVisit==null || visit.CanVisit());
    bool Near(Vector3 point)=>visit && (visit.nativeView.transform.position-point).sqrMagnitude<6.25f;

    void Awake(){
        Link=gameObject.AddComponent<OasisEvents>();
        Link.world="ramps";
        Link.Confirmed+=Apply;
        Link.Failed+=OnFailure;
    }
    void OnFailure(string reason){
        passing=false;Offline=true;
        Debug.LogWarning("OASIS native events: "+reason);
    }
    void Apply(OasisEvents.Reply reply){
        Offline=false;
        Lit=reply.Has("beacon-lit");
        var color=Lit?Color.cyan:new Color(1,.42f,.08f);
        var props=new MaterialPropertyBlock();
        props.SetColor("_Color",color);
        beacon.SetPropertyBlock(props);
        header.SetPropertyBlock(props);
        bool enter=passing && Lit && reply.portal=="gallery" && Local && Near(Gate);
        passing=false;
        if(enter)visit.Toggle();
    }
    Renderer Marker(PrimitiveType type,Vector3 position,Vector3 scale){
        var obj=GameObject.CreatePrimitive(type);
        obj.GetComponent<Collider>().enabled=false;
        obj.transform.SetParent(markers.transform,false);
        obj.transform.position=position;
        obj.transform.localScale=scale;
        return obj.GetComponent<Renderer>();
    }
    public void Toggle(){
        if(Active){StopLink();return;}
        if(!Local)return;
        Active=true;
        markers=new GameObject("Ramps event markers");
        beacon=Marker(PrimitiveType.Sphere,Lamp,Vector3.one*.42f);
        foreach(float x in new[]{-1f,1f})
            Marker(PrimitiveType.Cube,new Vector3(x,1.35f,Gate.z),new Vector3(.1f,2.7f,.18f));
        header=Marker(PrimitiveType.Cube,new Vector3(0,2.7f,Gate.z),new Vector3(2.1f,.14f,.18f));
        Link.Read();
    }
    public bool Use(){
        if(!Active||!Local||Link.Busy)return false;
        if(Near(Gate)){passing=true;return Link.Emit("pass");}
        if(Near(Lamp))return Link.Emit("light");
        return false;
    }
    void StopLink(){
        if(Link)Link.Cancel();
        if(markers)Destroy(markers);
        passing=Active=Lit=Offline=false;
    }
    void OnDisable()=>StopLink();
    void Update(){
        if(!visit){Destroy(gameObject);return;}
        if(Active && !Local)StopLink();
#if ENABLE_LEGACY_INPUT_MANAGER
        if(!visit.keyboard||!Application.isFocused)return;
        if(Input.GetKeyDown(KeyCode.F8))Toggle();
        else if(Active && Input.GetKeyDown(KeyCode.E))Use();
#endif
    }
    void OnGUI(){
        if(!Active||!Local)return;
        string hint=Offline?"Offline   /   F8":Link.Busy?"...":Near(Gate)?"E   /   Gallery":
            Near(Lamp)?(Lit?"Gallery   ↑":"E   /   Light"):null;
        if(hint!=null)GUI.Box(new Rect(Screen.width/2-92,Screen.height*.65f,184,28),hint);
    }
}
