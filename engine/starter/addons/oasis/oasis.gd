extends Node
signal exit_requested(exit_id: String)
signal arrived(entrance_id: String)

var bridge
var entrance_id := ""
var exits := {}
var ready_sent := false

func _ready():
	if "--oasis-scan" in OS.get_cmdline_user_args():
		call_deferred("scan")
	if OS.has_feature("web"):
		bridge = JavaScriptBridge.get_interface("window")
		entrance_id = bridge.oasisSpawn()

# Called by the world after the player rig has been added to the scene tree.
func enter(root: Node, rig: Node3D):
	var landing: Marker3D
	for node in root.find_children("*", "Marker3D", true, false):
		if node.has_method("oasis_exit"):
			exits[node.exit_id] = node
		if node.has_method("oasis_entrance") and (node.entrance_id == entrance_id or entrance_id.is_empty()):
			landing = node
			entrance_id = node.entrance_id
	if not landing:
		if bridge:
			bridge.oasisFailed()
		push_error("Unknown OASIS entrance")
		return
	rig.global_transform = landing.global_transform
	if bridge:
		await RenderingServer.frame_post_draw
		bridge.oasisReady(entrance_id, rig.global_position.x, rig.global_position.z)
	ready_sent = true
	arrived.emit(entrance_id)

func movement() -> Vector2:
	var axis := Input.get_vector("ui_left","ui_right","ui_up","ui_down")
	axis += Vector2(int(Input.is_key_pressed(KEY_D))-int(Input.is_key_pressed(KEY_A)),int(Input.is_key_pressed(KEY_S))-int(Input.is_key_pressed(KEY_W)))
	if bridge and bridge.oasisX != null:
		axis += Vector2(bridge.oasisX,bridge.oasisZ)
	return axis.limit_length()

func request_exit(id: String):
	if ready_sent and exits.has(id):
		exit_requested.emit(id)
		if bridge:
			bridge.oasisExit(id)
		else:
			print("OASIS native preview: ", id)

func scan():
	var data = {"entrances": [], "exits": []}
	for node in get_tree().current_scene.find_children("*", "Marker3D", true, false):
		if node.has_method("oasis_entrance"):
			data.entrances.append(node.oasis_entrance())
		if node.has_method("oasis_exit"):
			data.exits.append(node.oasis_exit())
	print("OASIS_MARKERS=", JSON.stringify(data))
	get_tree().quit()
