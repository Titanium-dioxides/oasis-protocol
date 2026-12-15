extends Node3D

var camera = Camera3D.new()
var bridge
var stars: Node3D
var orbits: Array[Node3D] = []
var time := 0.0
var closest := ""
var turning := false
var drag_start := Vector2.ZERO
var gates := {"home": Vector3(-2.7, 1.9, -4), "station": Vector3(2.7, 1.9, -4)}
const AQUA = Color("79fff3")
const SUN = Color("ffce75")

func shape(geometry: Mesh, pos: Vector3, color: Color, lit := false, holder: Node3D = self) -> MeshInstance3D:
	var item := MeshInstance3D.new()
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = 0.62
	if lit:
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	item.material_override = mat
	item.mesh = geometry
	item.position = pos
	holder.add_child(item)
	return item

func block(pos: Vector3, size: Vector3, color: Color, lit := false, holder: Node3D = self) -> MeshInstance3D:
	var cube := BoxMesh.new()
	cube.size = size
	return shape(cube, pos, color, lit, holder)

func ring(pos: Vector3, radius: float, width: float, color: Color, holder: Node3D = self) -> MeshInstance3D:
	var torus := TorusMesh.new()
	torus.inner_radius = radius - width
	torus.outer_radius = radius + width
	torus.rings = 64
	torus.ring_segments = 6
	var item := shape(torus, pos, color, true, holder)
	item.rotation.x = PI/2
	return item

func gate(pos: Vector3, color: Color):
	var dial := Node3D.new()
	dial.position = pos
	add_child(dial)
	orbits.append(dial)
	ring(pos, 1.95, 0.028, color)
	ring(pos, 1.58, 0.055, color)
	ring(pos, 1.48, 0.013, Color.WHITE)
	for i in range(32):
		var a := i*PI/16
		var bar := block(Vector3(sin(a),cos(a),0)*1.76, Vector3(0.04,0.23 if i%4==0 else 0.09,0.07), color, true, dial)
		bar.rotation.z = -a
	var gem := block(pos,Vector3(0.46,0.46,0.46),color,true)
	gem.rotation_degrees = Vector3(30,0,45)
	orbits.append(gem)
	for x in [-1,1]:
		block(pos+Vector3(x*1.53,-1.43,0),Vector3(0.32,1.0,0.45),Color("253c68"))
		block(pos+Vector3(x*1.53,-1.05,0),Vector3(0.38,0.05,0.51),color,true)
	for i in range(12):
		block(Vector3(pos.x,0.022, -3+i*0.78),Vector3(0.13,0.012,0.13),color,true).rotation.y = PI/4

func _ready():
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color("080c30")
	sky_mat.sky_horizon_color = Color("4977a4")
	sky_mat.sky_curve = 0.32
	sky_mat.ground_horizon_color = Color("649ab0")
	sky_mat.ground_bottom_color = Color("101430")
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("b0c9ff")
	camera.environment = env
	add_child(camera)
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-48,30,0)
	light.light_color = Color("ffddaa")
	add_child(light)
	var entry := "deck"
	if OS.has_feature("web"):
		bridge = JavaScriptBridge.get_interface("window")
		entry = bridge.oasisSpawn()
	camera.position = Vector3(-4.8,1.7,3.6) if entry == "gallery" else Vector3(0,1.7,7.4)
	camera.look_at(Vector3(0,2.15,-4))
	for x in range(-4,5):
		for z in range(-4,6):
			block(Vector3(x*1.8,-0.18,z*1.8),Vector3(1.77,0.36,1.77),Color("284661") if (x+z)%2 else Color("243c5b"))
	for side in [-1,1]:
		for z in range(-3,4):
			var pos := Vector3(6.6*side,0,z*3)
			block(pos+Vector3.UP*3.6,Vector3(0.72,7.2,0.72),Color("243761"))
			for h in [0.35,0.5,5.8,6.9]:
				block(pos+Vector3.UP*h,Vector3(0.92,0.085,0.92),SUN,true)
			block(pos+Vector3.UP*3,Vector3(0.76,4.7,0.07),AQUA,true)
		block(Vector3(side*6.6,7.4,0),Vector3(1.05,0.48,21),Color("131c39"))
		block(Vector3(side*5.5,0.015,0),Vector3(0.04,0.02,19),AQUA,true)
	gate(gates.home,AQUA)
	gate(gates.station,SUN)
	var moon := SphereMesh.new()
	moon.radius = 3.8
	moon.height = 7.6
	shape(moon,Vector3(0,11,-32),Color("ffdfaa"),true)
	for r in [4.5,4.7,7.0,9.0]:
		ring(Vector3(0,11,-32),r,0.028,SUN)
	seed(133)
	stars = Node3D.new()
	add_child(stars)
	for i in range(180):
		var size := randf_range(0.025,0.105)
		block(Vector3(randf_range(-26,26),randf_range(0.5,24),randf_range(-30,-7)),Vector3.ONE*size, SUN if i%3 else AQUA,true, stars)
	for i in range(42):
		var height := randf_range(1,13)
		var pos := Vector3(randf_range(-32,32),height/2-7,randf_range(-34,-13))
		block(pos,Vector3(1.3,height,1.3),Color("223456"))
		block(pos+Vector3.UP*height/2,Vector3(1.3,0.08,1.3),AQUA,true)
	if bridge:
		await RenderingServer.frame_post_draw
		bridge.oasisReady(entry,camera.position.x,camera.position.z)

func _process(delta):
	time += delta
	stars.position.y = sin(time*0.33)*0.45
	for i in range(orbits.size()):
		if i%2:
			orbits[i].rotation.y = time
			orbits[i].position.y = 1.9+sin(time*1.9)*0.16
		else:
			orbits[i].rotation.z = time*(0.13 if i==0 else -0.13)
	var axis := Input.get_vector("ui_left","ui_right","ui_up","ui_down")
	axis += Vector2(int(Input.is_key_pressed(KEY_D))-int(Input.is_key_pressed(KEY_A)),int(Input.is_key_pressed(KEY_S))-int(Input.is_key_pressed(KEY_W)))
	if Input.get_connected_joypads().size():
		var pad = Input.get_connected_joypads()[0]
		var stick := Vector2(Input.get_joy_axis(pad,JOY_AXIS_LEFT_X),Input.get_joy_axis(pad,JOY_AXIS_LEFT_Y))
		if stick.length()>0.18:
			axis += stick
	if bridge:
		axis += Vector2(bridge.oasisX,bridge.oasisZ)
	var velocity := Vector3(axis.x,0,axis.y).limit_length().rotated(Vector3.UP,camera.rotation.y)
	var previous: Vector3 = camera.position
	camera.position += velocity*minf(delta,0.1)*4.8
	camera.position = camera.position.clamp(Vector3(-5.7,1.7,-3.8),Vector3(5.7,1.7,8.2))
	if bridge and camera.position != previous:
		bridge.oasisPosition(camera.position.x,camera.position.z)
	closest = "home" if camera.position.x<=0 else "station"

func _input(event):
	if not bridge:
		return
	if event is InputEventMouseMotion and turning:
		camera.rotate_y(-event.relative.x*0.004)
	if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT:
		turning = event.pressed
		if turning:
			drag_start = event.position
			return
		if event.position.distance_to(drag_start)>7:
			return
		for id in gates:
			var center := camera.unproject_position(gates[id])
			var radius := center.distance_to(camera.unproject_position(gates[id]+Vector3.UP*1.95))
			if not camera.is_position_behind(gates[id]) and center.distance_to(event.position)<radius:
				bridge.oasisExit(id)
				return
	if (event is InputEventKey and event.pressed and not event.echo and event.keycode==KEY_E) or (event is InputEventJoypadButton and event.pressed and event.button_index==JOY_BUTTON_A):
		if closest:
			bridge.oasisExit(closest)
