// SPDX-License-Identifier: MIT
#if OASIS_RAMPS_TEST
using System;
using System.Collections;
using System.IO;
using Oasis;
using UnityEngine;
using UnityEngine.Networking;

// Only the development player built by OasisBuild includes this opt-in driver.
public sealed partial class OasisSmoke : MonoBehaviour {
    [Serializable] class Stats { public int active = -1; }
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot() {
        var args = Environment.GetCommandLineArgs();
        int index = Array.IndexOf(args, "-oasisSmoke");
        if (index < 0) return;
        if (index + 1 >= args.Length || !ushort.TryParse(args[index+1], out var port) || port == 0) {
            Application.Quit(2);
            return;
        }
        Application.runInBackground = true;
        Application.targetFrameRate = 60;
        var test = new GameObject("OASIS smoke").AddComponent<OasisSmoke>();
        test.endpoint = "http://127.0.0.1:" + port;
        test.hybrid = Array.IndexOf(args, "-oasisHybrid") >= 0;
        int pair = Array.IndexOf(args, "-oasisPair");
        if (pair < 0) return;
        if (pair + 2 >= args.Length || (args[pair+1] != "A" && args[pair+1] != "B") ||
            !ushort.TryParse(args[pair+2], out var gallery) || gallery == 0) {
            Application.Quit(2);
            return;
        }
        test.role = args[pair+1];
        test.gallery = "http://127.0.0.1:" + gallery;
    }
    string endpoint, step, role, gallery;
    float deadline;
    OasisVisit visit;
    OasisClient peer;
    bool finished;
    void Expect(string name) {
        step = name;
        deadline = Time.realtimeSinceStartup + 12f;
        Debug.Log("OASIS_CHECK " + name);
    }
    void Update() {
        if (!finished && Time.realtimeSinceStartup > deadline) Fail("timeout");
    }
    void Fail(string reason) {
        if (finished) return;
        finished = true;
        Debug.LogError("OASIS_FAIL " + step + " " + reason);
        Application.Quit(1);
    }
    bool Home() => visit && !visit.Visiting && !visit.Client && visit.driver.enabled &&
        visit.nativeView.enabled && visit.secondaryDriver.enabled;

    void Capture(Camera view, string label) {
        var previous = RenderTexture.active;
        var target = view.targetTexture;
        var buffer = RenderTexture.GetTemporary(960, 540, 24);
        var image = new Texture2D(buffer.width, buffer.height, TextureFormat.RGB24, false);
        try {
            view.targetTexture = buffer;
            view.Render();
            RenderTexture.active = buffer;
            image.ReadPixels(new Rect(0,0,buffer.width,buffer.height),0,0);
            image.Apply();
            var file = Path.Combine(Path.GetDirectoryName(Application.consoleLogPath), role+"-"+label+".png");
            File.WriteAllBytes(file, image.EncodeToPNG());
        } finally {
            view.targetTexture = target;
            RenderTexture.active = previous;
            RenderTexture.ReleaseTemporary(buffer);
            Destroy(image);
        }
    }
    IEnumerator Cross(OasisClient local, string door) {
        Expect("cross-" + door);
        var frame = local.Current.frame;
        while (local.Current.near != door) {
            local.SetMotion(local.Current.self.x > .42f ? Vector3.left : Vector3.forward, Vector3.forward);
            yield return null;
        }
        local.SetMotion(Vector3.zero, Vector3.forward);
        local.Activate();
        yield return new WaitUntil(() => local.Current.frame != frame);
    }
    IEnumerator Pair(OasisClient local, OasisWorld world) {
        foreach (var next in new[] { "crypt", "ramps" }) {
            Expect("peer-" + next);
            yield return new WaitUntil(() => local.Current.peers.Length == 1);
            if (local.Current.native.target != next) { Fail("target"); yield break; }
            Capture(world.view,local.Current.native.id);
            bool unlock = (role == "A") == (next == "crypt");
            if (unlock) {
                // The second player may still be warming up its graphics device.
                // Wait for both closed-door captures before changing shared state.
                var other = role == "A" ? "B" : "A";
                var closed = Path.Combine(Path.GetDirectoryName(Application.consoleLogPath),
                    other + "-" + local.Current.native.id + ".png");
                yield return new WaitUntil(() => File.Exists(closed));
                if (local.Current.native.open || local.Current.near != local.Current.native.guide.id) {
                    Fail("guide"); yield break;
                }
                local.Activate();
            }
            yield return new WaitUntil(() => local.Current.native.open);
            var shutter = Array.Find(world.GetComponentsInChildren<Renderer>(), r => r.name == "Door " + next);
            if (!shutter || shutter.enabled) { Fail("door stayed closed"); yield break; }
            Capture(world.view,local.Current.native.id+"-open");
            var expected = next == "crypt" ? "blue-light" : "amber-light";
            if (local.Current.native.@event != expected) { Fail("event"); yield break; }
            Debug.Log("OASIS_EVENT " + expected + (unlock ? " triggered" : " observed"));
            yield return Cross(local,next);
            if (local.Current.native.id != next) { Fail("wrong map"); yield break; }
            if (hybrid && ((world.view == visit.nativeView) != (next == "ramps") ||
                (world.hybrid.Motor != null) != (next == "ramps") ||
                (world.view.transform.position.y > 1000) != (next == "crypt"))) {
                Fail("hybrid handover"); yield break;
            }
        }
        Expect("together");
        yield return new WaitUntil(() => local.Current.peers.Length == 1);
        yield return new WaitForSecondsRealtime(.5f);
        if (hybrid) visit.ToggleHybrid(); else visit.ToggleNative();
        yield return null;
        if (!Home()) { Fail("return"); yield break; }
        if (hybrid) {
            if (!Restored()) { Fail("hybrid restore"); yield break; }
            yield return new WaitForSecondsRealtime(.4f);
            Expect("hybrid-disconnect");
            visit.ToggleHybrid();
            yield return new WaitUntil(() => visit.Visiting);
            yield return new WaitUntil(Home);
            if (!Restored()) { Fail("disconnect restore"); yield break; }
        } else if (role == "A") {
            Expect("gallery");
            visit.server = gallery;
            visit.Toggle();
            local = visit.Client;
            local.Failed += Fail;
            yield return new WaitUntil(() => visit.Visiting);
            if (local.Supports("action.jump")) { Fail("lobby jump"); yield break; }
            Capture(local.GetComponent<OasisWorld>().view,"gallery");
            yield return Cross(local,"garden");
            if (!local.Supports("action.jump")) { Fail("garden jump"); yield break; }
            yield return Cross(local,"lobby");
            if (local.Supports("action.jump")) { Fail("return jump"); yield break; }
            visit.Toggle();
            yield return null;
            if (!Home()) { Fail("gallery return"); yield break; }
        }
        yield return new WaitForSecondsRealtime(.4f);
        finished = true;
        Debug.Log("OASIS_PAIR_OK " + role);
        Application.Quit(0);
    }
    IEnumerator Start() {
        Expect("attach");
        yield return null;
        visit = FindObjectOfType<OasisVisit>();
        if (!Home()) { Fail("missing native controls"); yield break; }
        visit.keyboard = false;
        visit.nativeServer = endpoint;
        if (hybrid) {
            home = visit.driver.transform.position;
            head = visit.nativeView.transform.localPosition;
            visit.ToggleHybrid();
        } else visit.ToggleNative();
        var local = visit.Client;
        if (!local || !visit.driver.enabled || !visit.nativeView.enabled) {
            Fail("premature camera switch"); yield break;
        }
        local.Failed += Fail;
        Expect("takeover");
        yield return new WaitUntil(() => visit.Visiting);
        var world = local.GetComponent<OasisWorld>();
        if (visit.driver.enabled || visit.nativeView.enabled != hybrid || visit.secondaryDriver.enabled ||
            !world.view.enabled || local.Current.native?.id != "ramps" ||
            Mathf.Abs(world.view.transform.position.y - 1.63f) > 0.1f) {
            Fail("native view"); yield break;
        }
        if (role != null) {
            if (hybrid) yield return HybridChecks(local, world);
            yield return Pair(local, world);
            yield break;
        }
        if (hybrid) {
            Expect("hybrid-browser");
            yield return new WaitUntil(()=>local.Current.peers.Length>0);
            if(world.view!=visit.nativeView || !world.hybrid.Motor){Fail("native rig");yield break;}
            local.SetMotion(Vector3.forward,Vector3.forward);
            yield return new WaitUntil(()=>local.Current.self.z<-.35f);
            local.SetMotion(Vector3.zero,Vector3.forward);
            Expect("hybrid-peer-motion");
            yield return new WaitUntil(()=>Array.Exists(local.Current.peers,p=>p.z<-.25f));
            visit.ToggleHybrid();
            yield return new WaitForSecondsRealtime(.6f);
            if(!Restored()){Fail("public restore");yield break;}
            finished=true;
            Debug.Log("OASIS_HYBRID_BROWSER_OK");
            Application.Quit(0);
            yield break;
        }
        peer = gameObject.AddComponent<OasisClient>();
        peer.autoConnect = false;
        peer.unified = true;
        peer.server = endpoint;
        peer.Failed += Fail;
        peer.Connect();
        foreach (var destination in new[] { "crypt", "ramps" }) {
            Expect("shared-" + destination);
            yield return new WaitUntil(() => local.Current.peers.Length == 1 &&
                peer.Current?.peers.Length == 1 && local.Current.native.target == destination);
            var actor = destination == "crypt" ? local : peer;
            if (actor.Current.near != actor.Current.native.guide.id || local.Current.native.open) {
                Fail("guide"); yield break;
            }
            actor.Activate();
            yield return new WaitUntil(() => local.Current.native.open && peer.Current.native.open);
            string expected = destination == "crypt" ? "blue-light" : "amber-light";
            if (local.Current.native.@event != expected || peer.Current.native.@event != expected ||
                !local.Supports("action.jump")) { Fail("event/settings"); yield break; }
            Expect("input-" + destination);
            local.SetMotion(Vector3.forward, Vector3.forward);
            world.SetMenuOpen(true);
            var seq = local.Current.seq;
            yield return new WaitUntil(() => local.Current.seq >= seq + 2);
            if (Mathf.Abs(local.Current.self.z) > .01f) { Fail("paused movement"); yield break; }
            world.SetMenuOpen(false);
            local.actions.jump = true;
            yield return new WaitUntil(() => local.Current.self.motion?.air == true);
            yield return new WaitUntil(() => local.Current.self.motion?.air == false);
            Expect("walk-" + destination);
            while (local.Current.near != destination || peer.Current.near != destination) {
                foreach (var c in new[] {local, peer}) {
                    var direction = c.Current.near == destination ? Vector3.zero :
                        c.Current.self.x > .42f ? Vector3.left : Vector3.forward;
                    c.SetMotion(direction, Vector3.forward);
                }
                yield return null;
            }
            foreach (var c in new[] {local, peer}) {
                c.SetMotion(Vector3.zero, Vector3.forward);
                c.Activate();
            }
            yield return new WaitUntil(() => local.Current.native.id == destination &&
                peer.Current.native.id == destination && local.Current.peers.Length == 1);
            if ((world.view.transform.position.y > 1000) != (destination == "crypt")) {
                Fail("proxy origin"); yield break;
            }
        }
        Expect("restore");
        peer.Disconnect();
        yield return new WaitUntil(() => local.Current.peers.Length == 0);
        visit.ToggleNative();
        yield return null;
        if (!Home()) { Fail("native controls"); yield break; }
        while (true) {
            using (var req = UnityWebRequest.Get(endpoint + "/stats")) {
                yield return req.SendWebRequest();
                if (req.result == UnityWebRequest.Result.Success) {
                    var counts = new Stats();
                    JsonUtility.FromJsonOverwrite(req.downloadHandler.text, counts);
                    if (counts.active == 0) break;
                }
            }
            yield return new WaitForSecondsRealtime(.1f);
        }
        Debug.Log("OASIS_ZERO_SESSIONS");
        Expect("reconnect");
        visit.ToggleNative();
        yield return new WaitUntil(() => visit.Visiting);
        // The runner stops its private host only after receiving this marker.
        Expect("disconnect");
        yield return new WaitUntil(Home);
        finished = true;
        Debug.Log("OASIS_PLAYER_OK");
        Application.Quit(0);
    }
}
#endif
