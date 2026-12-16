// SPDX-License-Identifier: MIT
#if OASIS_RAMPS_TEST
using System;
using System.Collections;
using Oasis;
using UnityEngine;

public sealed partial class OasisSmoke {
    bool hybrid;
    Vector3 home, head;
    bool Restored() => Home() && visit.driver.GetComponent<CharacterController>().enabled &&
        Vector3.Distance(visit.driver.transform.position,home)<.001f &&
        Vector3.Distance(visit.nativeView.transform.localPosition,head)<.001f;
    IEnumerator HybridChecks(OasisClient local,OasisWorld world){
        Expect("hybrid-native");
        var motor=visit.driver.GetComponent<CharacterController>();
        if(world.view!=visit.nativeView||world.hybrid?.Motor!=motor||!motor.enabled){
            Fail("missing native rig");yield break;
        }
        yield return new WaitUntil(()=>local.Current.peers.Length==1);
        if(role=="B"){
            Expect("hybrid-peer");
            yield return new WaitUntil(()=>local.Current.peers[0].z<-.25f);
            var guest=world.GetComponentInChildren<CapsuleCollider>();
            yield return new WaitUntil(()=>guest && guest.transform.position.z>.2f);
            yield break;
        }
        Expect("hybrid-predict");
        for(int i=0;i<7;i++){
            var z=world.view.transform.position.z;
            var serverZ=local.Current.self.z;
            float sign=i%2==0?1:-1;
            var start=Time.realtimeSinceStartup;
            local.SetMotion(Vector3.forward*sign,Vector3.forward);
            yield return new WaitUntil(()=>(world.view.transform.position.z-z)*sign>.001f);
            float first=(Time.realtimeSinceStartup-start)*1000;
            if((serverZ-local.Current.self.z)*sign>.001f || (motor.transform.position.z-z)*sign<=0){
                Fail("no prediction");yield break;
            }
            float last=motor.transform.position.z;
            while((serverZ-local.Current.self.z)*sign<=.001f){
                yield return null;
                if((motor.transform.position.z-last)*sign<-.005f){Fail("reversed while held");yield break;}
                last=motor.transform.position.z;
            }
            float ack=(Time.realtimeSinceStartup-start)*1000;
            local.SetMotion(Vector3.zero,Vector3.forward);
            yield return new WaitForSecondsRealtime(.6f);
            float drift=Mathf.Abs(motor.transform.position.z+local.Current.self.z);
            Debug.Log(FormattableString.Invariant($"HYBRID_MS {first:F2} {ack:F2} {drift:F4}"));
            if(drift>.035f||world.hybrid.HardCorrections!=0){Fail("settle");yield break;}
        }
        Expect("hybrid-correct");
        motor.Move(Vector3.right*.35f);
        yield return new WaitForSecondsRealtime(.45f);
        if(Mathf.Abs(motor.transform.position.x-local.Current.self.x)>.04f||world.hybrid.HardCorrections!=0){
            Fail("soft correction");yield break;
        }
        motor.Move(Vector3.right*2);
        yield return new WaitUntil(()=>world.hybrid.HardCorrections==1);
        if(Mathf.Abs(motor.transform.position.x-local.Current.self.x)>.01f){
            Fail("snap");yield break;
        }
        Expect("hybrid-stall");
        world.SetMenuOpen(true);
        yield return new WaitForSecondsRealtime(.14f);
        world.SetMenuOpen(false);
        local.SetMotion(Vector3.forward,Vector3.forward);
        yield return new WaitUntil(()=>world.hybrid.Stalled);
        yield return new WaitForSecondsRealtime(.25f);
        local.SetMotion(Vector3.zero,Vector3.forward);
        if(!world.hybrid.Stalled||Mathf.Abs(motor.transform.position.z+local.Current.self.z)>.05f||
            local.Current.native.open){Fail("unbounded movement");yield break;}
        yield return new WaitUntil(()=>!world.hybrid.Stalled);
    }
}
#endif
