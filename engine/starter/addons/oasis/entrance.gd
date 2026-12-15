@tool
extends Marker3D

@export var entrance_id := "landing"
@export var label := "到达点"
@export var accept_from: PackedStringArray = ["fogharbor"]

func oasis_entrance():
	return {"id": entrance_id, "label": label, "from": Array(accept_from)}
