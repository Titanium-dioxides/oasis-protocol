using UnityEngine;
using Oasis;

// Attach to a different component from the native movement script so F7 remains available.
[DisallowMultipleComponent]
public sealed class OasisVisit : MonoBehaviour
{
    public Behaviour driver;
    public Behaviour secondaryDriver;
    public System.Func<bool> CanVisit;
    public OasisClient Client => client;
    public bool Visiting => entered;
    public bool keyboard = true;
    [Range(0,120)] public float visitFov;
    [Range(0,1)] public float fillIntensity;
    public Camera nativeView;
    public string server = "http://127.0.0.1:4322";
    public string nativeServer = "http://127.0.0.1:4336";
    public string nativeWorld;
    public bool allowHybrid;
    OasisWorld world;
    CharacterController motor;
    Vector3 homePosition, headPosition;
    Quaternion homeRotation, headRotation;
    GameObject room;
    Camera portalView;
    Light fill;
    OasisClient client;
    bool entered, failed, driverWasOn, secondaryWasOn, viewWasOn;
    string lastFrame;

    void Update()
    {
        if (failed || (room && (!nativeView || !driver))) { ReturnHome(); return; }
#if ENABLE_LEGACY_INPUT_MANAGER
        if (!keyboard || !Application.isFocused) return;
        if (Input.GetKeyDown(KeyCode.F7)) Toggle();
        else if (Input.GetKeyDown(KeyCode.F6)) ToggleNative();
        else if (allowHybrid && Input.GetKeyDown(KeyCode.F9)) ToggleHybrid();
#endif
    }

    public void Toggle() { Visit(server); }
    public void ToggleNative() { Visit(nativeServer); }
    public void ToggleHybrid() {
        if (!allowHybrid) return;
        var args = System.Environment.GetCommandLineArgs();
        int index = System.Array.IndexOf(args, "-oasisHybridServer");
        if (index < 0) { Visit(nativeServer,true); return; }
        if (index+1 >= args.Length || !System.Uri.TryCreate(args[index+1], System.UriKind.Absolute, out var uri)
            || (uri.Scheme != "http" && uri.Scheme != "https") || uri.UserInfo.Length > 0
            || uri.AbsolutePath.TrimEnd('/') != "/hybrid" || uri.Query.Length > 0 || uri.Fragment.Length > 0) {
            Debug.LogWarning("OASIS Hybrid expects a server URL ending in /hybrid/");
            return;
        }
        Visit(uri.AbsoluteUri,true);
    }
    void Visit(string endpoint, bool hybrid=false)
    {
        if (room) { ReturnHome(); return; }
        if (!isActiveAndEnabled) return;
        if (CanVisit != null && !CanVisit()) {
            Debug.LogWarning("OASIS: rejoin the split views before entering");
            return;
        }
        if (!nativeView) nativeView = Camera.main;
        if (!driver || driver == this || !nativeView) {
            Debug.LogWarning("OASIS needs a native movement driver and camera");
            return;
        }
        if (hybrid) {
            motor = driver.GetComponent<CharacterController>();
            if (!motor || !motor.enabled || !nativeView.transform.IsChildOf(motor.transform) ||
                nativeView.transform == motor.transform || string.IsNullOrEmpty(nativeWorld)) {
                motor = null;
                Debug.LogWarning("OASIS Hybrid requires an enabled native controller with child camera");
                return;
            }
        }
        room = new GameObject("OASIS visit");
        room.SetActive(false);
        client = room.AddComponent<OasisClient>();
        client.server = endpoint;
        client.unified = true;
        client.startLevel = 0;
        world = room.AddComponent<OasisWorld>();
        if (hybrid) {
            client.sendHz = endpoint.TrimEnd('/').EndsWith("/hybrid") ? 9 : 30;
            world.hybrid = new OasisHybrid();
        }
        world.origin = new Vector3(0, 2000, 0);
        world.freeLook = true;
        world.keyboard = keyboard;
        world.nativeWorld = nativeWorld;
        portalView = new GameObject("OASIS view").AddComponent<Camera>();
        portalView.transform.SetParent(room.transform, false);
        portalView.fieldOfView = visitFov > 0 ? visitFov : nativeView.fieldOfView;
        if (fillIntensity > 0) {
            fill = new GameObject("OASIS fill").AddComponent<Light>();
            fill.transform.SetParent(room.transform, false);
            fill.type = LightType.Directional;
            fill.transform.rotation = Quaternion.Euler(24, 36, 0);
            fill.color = new Color(.68f,.81f,1f);
            fill.intensity = fillIntensity;
            fill.enabled = false;
        }
        portalView.enabled = false;
        world.view = portalView;
        client.Updated += Receive;
        client.Failed += Failed;
        room.SetActive(true);
    }

    void Receive(Snapshot state)
    {
        if (world.hybrid != null && (!motor || !motor.enabled || state.native == null ||
            state.native.origin == null || client.Regions.Length != 1 ||
            (!entered && (state.native.engine != "unity" || state.native.id != nativeWorld)))) {
            world.enabled = false;
            Failed("HYBRID_MAP_UNSUPPORTED");
            return;
        }
        if (!entered) {
            if (!driver || !nativeView || (CanVisit != null && !CanVisit())) { failed = true; return; }
            driverWasOn = driver.enabled;
            viewWasOn = nativeView.enabled;
            if (motor) {
                homePosition = motor.transform.position;
                homeRotation = motor.transform.rotation;
                headPosition = nativeView.transform.localPosition;
                headRotation = nativeView.transform.localRotation;
            }
            if (secondaryDriver && secondaryDriver != this && secondaryDriver != driver) {
                secondaryWasOn = secondaryDriver.enabled;
                secondaryDriver.enabled = false;
            }
            driver.enabled = false;
            nativeView.enabled = false;
            portalView.enabled = true;
            if (fill) fill.enabled = true;
            entered = true;
        }
        if (lastFrame != state.frame) {
            if (motor) {
                bool original = state.native.engine == "unity" && state.native.id == nativeWorld;
                nativeView.enabled = original;
                portalView.enabled = !original;
                world.view = original ? nativeView : portalView;
                world.hybrid.Motor = original ? motor : null;
                if (original) motor.transform.rotation = Quaternion.identity;
            }
            lastFrame = state.frame;
            Debug.Log("OASIS visit ready level=" + state.level + " peers=" + state.peers.Length);
        }
    }

    void Failed(string reason) { failed = true; Debug.LogWarning("OASIS " + reason); }
    void OnDisable() { ReturnHome(); }
    void ReturnHome()
    {
        if (client) { client.Updated -= Receive; client.Failed -= Failed; }
        if (room) { room.SetActive(false); Destroy(room); }
        if (entered) {
            if (motor) {
                motor.enabled = false;
                motor.transform.SetPositionAndRotation(homePosition, homeRotation);
                motor.enabled = true;
                if (nativeView) {
                    nativeView.transform.localPosition = headPosition;
                    nativeView.transform.localRotation = headRotation;
                }
            }
            if (driver) driver.enabled = driverWasOn;
            if (secondaryDriver && secondaryDriver != this && secondaryDriver != driver)
                secondaryDriver.enabled = secondaryWasOn;
            if (nativeView) nativeView.enabled = viewWasOn;
        }
        motor = null;
        world = null;
        room = null;
        portalView = null;
        fill = null;
        client = null;
        lastFrame = null;
        failed = entered = false;
    }
}
