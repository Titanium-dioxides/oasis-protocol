@tool
extends EditorPlugin

func _enter_tree():
	var icon = EditorInterface.get_editor_theme().get_icon("Marker3D", "EditorIcons")
	add_custom_type("OasisEntrance", "Marker3D", preload("entrance.gd"), icon)
	add_custom_type("OasisExit", "Marker3D", preload("exit.gd"), icon)

func _exit_tree():
	remove_custom_type("OasisExit")
	remove_custom_type("OasisEntrance")
