// SPDX-License-Identifier: MIT
#if OASIS_RAMPS_TEST
using System;
using System.Collections;
using UnityEngine;

public sealed class EventSmoke : MonoBehaviour {
    static int axis;
    public static float Vertical(float input)=>axis==0?input:axis;
    string url, gallery;
    RampsEvents sample;
    Camera cameraBefore;
    double Now=>Time.realtimeSinceStartupAsDouble;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot(){
        var args=Environment.GetCommandLineArgs();
        var i=Array.IndexOf(args,"-oasisEvents");
        if(i<0)return;
        if(i+2>=args.Length || !ushort.TryParse(args[i+1],out var events) ||
            !ushort.TryParse(args[i+2],out var shared)){Application.Quit(2);return;}
        Application.runInBackground=true;
        QualitySettings.vSyncCount=0;
        Application.targetFrameRate=120;
        var test=new GameObject("OASIS event test").AddComponent<EventSmoke>();
        test.url="http://127.0.0.1:"+events;
        test.gallery="http://127.0.0.1:"+shared;
    }
    bool Native(){
        var v=sample.visit;
        return !v.Client && !v.Visiting && v.driver.enabled && v.secondaryDriver.enabled &&
            v.nativeView==cameraBefore && v.nativeView.enabled &&
            v.driver.GetComponent<CharacterController>().enabled;
    }
    void Check(bool pass,string label){
        if(pass)return;
        axis=0;
        Debug.LogError("EVENT_FAILURE "+label);
        Application.Quit(1);
        throw new InvalidOperationException(label);
    }
    IEnumerator Pulses(string mode){
        var rng=new System.Random(123);
        for(int i=0;i<32;i++){
            yield return new WaitForSecondsRealtime((float)(rng.NextDouble()*.03));
            Check(Native() && (mode!="pending"||sample.Link.Busy),"native owner "+mode);
            float before=cameraBefore.transform.position.z;
            double start=Now;
            axis=i%2==0?1:-1;
            while((cameraBefore.transform.position.z-before)*axis<.001f){
                Check(Now-start<.5 && Native(),"movement "+mode);
                yield return null;
            }
            axis=0;
            Debug.Log(FormattableString.Invariant($"EVENT_MS {mode} {(Now-start)*1000:F3}"));
        }
    }
    IEnumerator Start(){
        yield return null;
        sample=FindObjectOfType<RampsEvents>();
        var visit=sample.visit;
        visit.keyboard=false;
        cameraBefore=visit.nativeView;
        visit.server=gallery;
        sample.Link.server=url;
        yield return new WaitForSecondsRealtime(.3f);
        yield return Pulses("native");
        sample.Toggle();
        yield return new WaitUntil(()=>!sample.Link.Busy);
        Check(!sample.Offline&&!sample.Lit && Native(),"initial state");
        Check(sample.Use()&&!sample.Use(),"one intent in flight");
        yield return Pulses("pending");
        yield return new WaitUntil(()=>!sample.Link.Busy);
        Check(sample.Lit && Native(),"confirmed light");
        yield return Pulses("events");
        axis=1;
        while(cameraBefore.transform.position.z<3.2f)yield return null;
        axis=0;
        Check(sample.Use() && Native(),"request pass");
        yield return new WaitUntil(()=>visit.Visiting);
        Check(visit.Client.Current.settings?.world=="museum/lobby"&&!cameraBefore.enabled,"gallery handoff");
        visit.Toggle();
        yield return null;
        Check(Native(),"return");
        // The runner shuts the event service down after confirming the pass.
        sample.Toggle();
        yield return new WaitUntil(()=>!sample.Link.Busy);
        Check(sample.Offline && Native(),"offline");
        yield return Pulses("offline");
        sample.Toggle();
        Check(!sample.Active && Native(),"detach");
        Debug.Log("OASIS_NATIVE_EVENTS_OK");
        Application.Quit(0);
    }
}
#endif
