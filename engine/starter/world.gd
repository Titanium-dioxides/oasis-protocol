extends Node3D

var camera = Camera3D.new()
var motes = Node3D.new()
var elapsed := 0.0
var turning := false
var drag_start := Vector2.ZERO
var rings: Array[Node3D] = []
const GOLD = Color("fff0ae")
const PINK = Color("f69a91")

func place(mesh: Mesh, point: Vector3, size: Vector3, hue: Color, glow := false, parent_node: Node3D = self) -> MeshInstance3D:
	var item := MeshInstance3D.new()
	var material := StandardMaterial3D.new()
	material.albedo_color = hue
	if glow:
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	item.mesh = mesh
	item.material_override = material
	item.position = point
	item.scale = size
	parent_node.add_child(item)
	return item

func pillar(point: Vector3, radius: float, height: float, hue: Color, top := 1.0):
	var cylinder := CylinderMesh.new()
	cylinder.radial_segments = 10
	cylinder.height = 1
	cylinder.top_radius = top
	return place(cylinder, point, Vector3(radius,height,radius), hue)

func orb(point: Vector3, size: Vector3, hue: Color, glow := false, parent_node: Node3D = self):
	var sphere := SphereMesh.new()
	sphere.radial_segments = 9
	sphere.rings = 5
	return place(sphere, point, size, hue, glow, parent_node)

func tree(point: Vector3, height: float):
	pillar(point+Vector3.UP*height/2,0.24,height,Color("693d51"),0.6)
	for j in range(8):
		var a = j*2.4
		var top = point+Vector3(cos(a)*1.6,height+randf_range(-0.8,0.9),sin(a)*1.6)
		var fork = point+Vector3.UP*(height-2.1)
		var limb = pillar((fork+top)*0.5,0.12,fork.distance_to(top),Color("593044"),0.5)
		limb.quaternion = Quaternion(Vector3.UP,(top-fork).normalized())
		orb(top, Vector3(2.0,0.86,1.75),[Color("bc5378"),PINK,Color("ffcab0")][j%3])

func _ready():
	var sky := ProceduralSkyMaterial.new()
	sky.sky_top_color = Color("394688")
	sky.sky_curve = 0.45
	sky.sky_horizon_color = Color("ffb784")
	sky.ground_horizon_color = Color("ffcb91")
	sky.ground_bottom_color = Color("8961a5")
	var env := Environment.new()
	env.sky = Sky.new()
	env.sky.sky_material = sky
	env.background_mode = Environment.BG_SKY
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("cdc2ee")
	camera.environment = env
	add_child(camera)
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-35,-60,0)
	light.light_color = Color("fff0d4")
	add_child(light)
	seed(62)
	orb(Vector3(0,6,-38),Vector3.ONE*7,GOLD,true)
	for i in range(50):
		var point = Vector3(randf_range(-55,55),-6,randf_range(-45,-12))
		var peak = pillar(point,randf_range(3,9),randf_range(5,23),Color("836698") if i%2 else Color("a57a99"),0)
		peak.rotation.z = randf_range(-0.35,0.35)
		orb(point+Vector3.UP*4,Vector3(8,1.3,4),Color("f4b4a7"),true)
	for side in [-1,1]:
		for i in range(4):
			var p = Vector3(side*6.2,-0.3,7-i*4.5)
			pillar(p-Vector3.UP*2,3.65,4,Color("394065"))
			pillar(p,3.65,0.42,Color("49988a"))
			tree(p,4.5+randf()*1.7)
			for j in range(16):
				var pos = p+Vector3(randf_range(-2.7,2.7),0.32,randf_range(-1.8,1.8))
				orb(pos,Vector3(0.22,0.21,0.22),PINK if j%2 else GOLD,true)
		for i in range(8):
			var p = Vector3(2.47*side,0.5,9-i*2.65)
			pillar(p,0.085,1,Color("723958"))
			orb(p+Vector3.UP*0.56,Vector3(0.19,0.24,0.19),GOLD,true)
		place(BoxMesh.new(),Vector3(2.47*side,0.72,0),Vector3(0.08,0.08,19),GOLD,true)
	for i in range(30):
		place(BoxMesh.new(),Vector3(0,-0.15,10-i*0.65),Vector3(5.2,0.3,0.62),Color("ca806b") if i%2 else Color("ad675c"))
	for gate in find_children("*","Marker3D"):
		if not gate.has_method("oasis_exit"):
			continue
		for radius in [1.55,1.8,1.86]:
			var ring := TorusMesh.new()
			ring.inner_radius = radius-0.035
			ring.outer_radius = radius+0.035
			var item = place(ring,gate.global_position,Vector3.ONE,GOLD,true)
			item.rotation.x = PI/2
			rings.append(item)
	add_child(motes)
	for i in range(115):
		var p = Vector3(randf_range(-7,7),randf_range(0,7),randf_range(-11,6))
		orb(p,Vector3(0.075,0.035,0.055),GOLD if i%2 else PINK,true,motes)
	Oasis.enter(self,camera)

func _process(delta):
	elapsed += delta
	motes.position = Vector3(sin(elapsed)*0.42,cos(elapsed*0.65)*0.4,0)
	for i in range(rings.size()):
		rings[i].rotation.y = sin(elapsed+i)*0.28
	var axis := Oasis.movement()
	var previous: Vector3 = camera.position
	camera.position += Vector3(axis.x,0,axis.y).rotated(Vector3.UP,camera.rotation.y)*minf(delta,0.1)*4.5
	camera.position = camera.position.clamp(Vector3(-4.5,1.8,-1.8),Vector3(4.5,1.8,9))

	if Oasis.bridge and camera.position != previous and Oasis.bridge.oasisX != null:
		Oasis.bridge.oasisPosition(camera.position.x,camera.position.z)

func _input(event):
	if event is InputEventMouseMotion and turning:
		camera.rotate_y(-event.relative.x*0.004)
	if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT:
		turning = event.pressed
		if turning:
			drag_start = event.position
			return
		if event.position.distance_to(drag_start)>7:
			return
	for gate in Oasis.exits.values():
		if event is InputEventMouseButton and not event.pressed and event.button_index==MOUSE_BUTTON_LEFT:
			if camera.is_position_behind(gate.global_position):
				continue
			var center = camera.unproject_position(gate.global_position)
			var radius = center.distance_to(camera.unproject_position(gate.global_position+Vector3.UP*1.86))
			if center.distance_to(event.position)<radius:
				gate.activate()
		if event.is_action_pressed("ui_accept") or event is InputEventKey and event.pressed and event.keycode==KEY_E:
			gate.activate()
			return
