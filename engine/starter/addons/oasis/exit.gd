@tool
extends Marker3D

@export var exit_id := "return_gate"
@export var label := "返程"
@export var target_world := "fogharbor"
@export var target_entrance := "dock"

func oasis_exit():
	return {"id": exit_id, "label": label, "world": target_world, "entrance": target_entrance}

func activate():
	if not Engine.is_editor_hint():
		get_node("/root/Oasis").request_exit(exit_id)
