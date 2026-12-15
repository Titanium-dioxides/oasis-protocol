extends SceneTree
func _init():
	var pack = PCKPacker.new()
	if pack.pck_start("res://web/godot.pck") != OK:
		quit(1)
		return
	if pack.add_file("res://.godot/global_script_class_cache.cfg","res://empty.cfg") != OK:
		quit(1)
		return
	for file in ["project.godot", "hall.gd", "hall.tscn"]:
		if pack.add_file("res://" + file, "res://" + file) != OK:
			quit(1)
			return
	quit(0 if pack.flush() == OK else 1)
