extends SceneTree

func _initialize():
    call_deferred("run")

func vec(a):
    return Vector3(a[0],a[1],a[2])

func components(v: Vector3):
    return [v.x,v.y,v.z]

func run():
    var args = OS.get_cmdline_user_args()
    if args.size() != 2 or FileAccess.file_exists(args[1]):
        printerr("Expected challenge.json and an unused output file")
        quit(2)
        return
    var c = JSON.parse_string(FileAccess.get_file_as_string(args[0]))
    if not c is Dictionary or c.get("basis") != "y-up-neg-z-m" or c.get("suite") != "oasis-conformance/1.7.0":
        quit(2)
        return
    var world = preload("res://World.gd").new()
    world.offline = true
    root.add_child(world)
    var axis = vec(c.motion).limit_length()
    var facing = vec(c.look)
    var report = {"profile":"scene","basis":c.basis,"suite":c.suite,"frames":[],
        "position":components(vec(c.position)),"forward":components(vec(c.forward)),"shift":components(vec(c.shift)),
        "input":{"x":axis.x,"z":axis.z,"yaw":atan2(-facing.x,-facing.z)}}
    for snap in c.frames:
        var before = world.regions.duplicate()
        var eye = world.camera.position
        var prior = world.frame
        if not world.apply_snapshot(snap):
            report.frames.append(null)
            continue
        var reset = prior != world.frame
        var shift = Vector3.ZERO if reset else world.camera.position - eye
        var loaded = []
        var unloaded = []
        var doors = []
        for item in snap.regions:
            var tile = world.regions[item.key]
            if before.get(item.key) != tile:
                loaded.append(item.key)
                for id in tile.door_positions:
                    doors.append([item.key,id,components(tile.door_positions[id])])
        if not reset:
            for key in before:
                if not world.regions.has(key):
                    unloaded.append(key)
        report.frames.append({"reset":reset,"load":loaded,"unload":unloaded,
            "shift":components(shift),"position":[world.target.x,0,world.target.z],
            "forward":components(Vector3.FORWARD.rotated(Vector3.UP,world.yaw)),
            "doors":doors,"peers":world.peers.keys()})
    var out = FileAccess.open(args[1],FileAccess.WRITE)
    if not out:
        quit(3)
        return
    out.store_string(JSON.stringify(report))
    out.close()
    quit(0)
