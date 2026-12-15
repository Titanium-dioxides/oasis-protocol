extends SceneTree
# Godot 4 headless conformance peer. Only talks to the temporary local host.
const PROTOCOL = "oasis-spatial/1.6.1"
var http: HTTPRequest
var endpoint: String

func _initialize():
    call_deferred("run")

func exchange(fields: Dictionary) -> Dictionary:
    fields["version"] = PROTOCOL
    var err = http.request(endpoint, ["Content-Type: application/json"], HTTPClient.METHOD_POST, JSON.stringify(fields))
    if err != OK:
        return {}
    var reply = await http.request_completed
    if reply[1] != 200:
        return {}
    var value = JSON.parse_string(reply[3].get_string_from_utf8())
    return value if value is Dictionary else {}

func run():
    var args = OS.get_cmdline_user_args()
    if args.size() != 1 or not args[0].is_valid_int():
        quit(2)
        return
    endpoint = "http://127.0.0.1:%d/spatial" % int(args[0])
    http = HTTPRequest.new()
    http.timeout = 4
    root.add_child(http)
    var state = await exchange({"op":"enter", "level":1})
    if state.get("version") != PROTOCOL or state.get("level") != 1 or state.peers.size() != 1:
        quit(3)
        return
    var session = state.session
    var start = Vector3(state.self.x, 0, state.self.z)
    var origin_z = state.peers[0].z
    var peer = state.peers[0].id
    var seen_motion = false
    var success = false
    print("GODOT_JOINED")
    for seq in range(1, 111):
        await create_timer(0.12).timeout
        var direction = Vector3.FORWARD if seq < 12 else Vector3.ZERO
        state = await exchange({"op":"step", "session":session, "frame":state.frame,
            "seq":seq, "x":direction.x, "z":direction.z, "yaw":0})
        if state.get("seq") != seq or state.peers.size() != 1 or state.peers[0].id != peer:
            break
        if state.peers[0].z < origin_z - 0.65:
            seen_motion = true
        if seen_motion and start.z - state.self.z > 2 and seq >= 22:
            success = true
            break
    var left = await exchange({"op":"leave","session":session})
    if success and left.get("left",false):
        print("GODOT_SAW_BROWSER_MOVE")
        quit(0)
    else:
        quit(4)
