extends SceneTree

# Drive the normal World.tscn, including its real network and scene creation code.
func _initialize():
    run.call_deferred()

func run():
    var world = load("res://World.tscn").instantiate()
    root.add_child(world)
    world.set_process(false)
    var stage = 0
    var started = Time.get_ticks_msec()
    while Time.get_ticks_msec()-started < 40000:
        await create_timer(0.09).timeout
        if world.busy or world.session == "":
            continue
        if world.native_state.is_empty() or world.regions.size()!=1 or not world.guide_shape:
            printerr("Missing imported region or guide")
            quit(2)
            return
        var state = world.native_state
        var op = "step"
        var axis = Vector2.ZERO
        match stage:
            0:
                if state.id=="ramps" and state.event=="blue-light" and world.peers.size()==1:
                    print("GODOT_SAW_BLUE")
                    stage = 1
            1:
                if world.near_door=="crypt":
                    op = "use"
                    stage = 2
                else:
                    axis = Vector2.UP
            2:
                if state.id=="crypt" and world.peers.size()==1 and world.near_door=="echo":
                    print("GODOT_SAW_CRYPT_PEER")
                    op = "use"
                    stage = 3
            3:
                if state.event=="amber-light" and world.peers.is_empty():
                    print("GODOT_SENT_AMBER")
                    stage = 4
            4:
                if world.near_door=="ramps":
                    op = "use"
                    stage = 5
                else:
                    axis = Vector2.UP
            5:
                if state.id=="ramps" and state.event=="blue-light" and world.peers.size()==1:
                    print("OASIS_NATIVE_ROUND_TRIP")
                    await create_timer(0.5).timeout
                    world.closing = true
                    world.finish()
                    return
        world.send(op,axis)
    printerr("Godot world test timeout at ",stage)
    quit(2)
