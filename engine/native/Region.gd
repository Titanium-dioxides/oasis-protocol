extends Node3D

var cubes: Array[Transform3D] = []
var colors: Array[Color] = []
var door_positions = {}

func box(x: float, y: float, z: float, w: float, h: float, d: float, color: Color):
    cubes.push_back(Transform3D(Basis.from_scale(Vector3(w,h,d)), Vector3(x,y,z)))
    colors.push_back(color)

func signboard(text: String, at: Vector3):
    var label = Label3D.new()
    label.text = text
    label.font_size = 48
    label.pixel_size = 0.0048
    label.modulate = Color("fff6cb")
    label.outline_size = 4
    label.position = at
    add_child(label)

func wall(x: float,z: float,w: float,d: float,h: float,color: Color):
    box(x,h/2,z,w,h,d,color)
    box(x,0.075,z,w+0.04,0.15,d+0.04,color.darkened(0.5))
    box(x,h-0.045,z,w+0.04,0.09,d+0.04,color.darkened(0.3))

func populate(tile: Dictionary,level: int):
    var w: float = tile.w
    var d: float = tile.d
    var h: float = tile.h
    var bath = level == 2
    if bath:
        water(w,d)
    var tint = [Color("ebd594"),Color("b1baae"),Color("edf9f9")][level]
    var floor_tint = [Color("ae9364"),Color("a2aca5"),Color("198590")][level]
    var step = 1.0 if bath else 2.0
    var imported = tile.blocks.any(func(b): return b.get("type") == "deck")
    if not imported:
        box(0,-0.07,0,w,0.11,d,floor_tint.darkened(0.32))
    for i in range(0 if imported else int(w/step)):
        for j in range(int(d/step)):
            box((i+0.5)*step-w/2,-0.022,(j+0.5)*step-d/2,step-0.018,0.044,step-0.018,
                floor_tint.lightened(0.036*((i+j)%2)))
    if not imported:
        box(0,h+0.05,0,w,0.1,d,Color("dedacd"))
    if imported:
        tint = Color("e7d2b6")
    elif tile.bounded:
        for s in [-1,1]:
            wall(s*(w/2+0.1),0,0.2,d,h,tint)
            wall(0,s*(d/2+0.1),w,0.2,h,tint)
        box(0,h-0.07,0,9.6,0.12,d,Color(2,2,1.8))
        for side in [-1,1]:
            for i in range(-2,3):
                box(side*(w/2-0.04),4.6,i*5,0.1,5.9,3.8,Color("457172"))
                box(side*(w/2-0.12),4.6,i*5,0.12,5.6,3.52,Color(1.4,1.7,1.8) if bath else Color("768982"))
                for k in [-1,0,1]:
                    box(side*(w/2-0.2),4.6+k*1.4,i*5,0.1,0.075,3.6,Color("496562"))
        if bath:
            for i in range(-6,7):
                box(0,0.01,i*2,1.9,0.1,1.85,Color("8ac5c2"))
        for i in range(-6,7):
            box(0,h-0.22,i*2,10,0.2,0.14,Color("304740"))
        signboard(tile.get("title","01     /     C O N C O U R S E" if level==1 else "02     /     B A T H S"), Vector3(0,4.2,-d/2+0.25))
        box(0,4.2,-d/2+0.1,4,0.65,0.16,Color("244541"))
    else:
        for i in range(-12,12):
            box(i,h-0.016,0,0.025,0.028,d,Color("7f775e"))
            box(0,h-0.016,i,w,0.028,0.025,Color("7f775e"))
        for i in range(-2,3):
            for j in range(-3,3):
                box(i*4,h-0.06,j*4+2,1.84,0.12,0.61,Color("777457"))
                for k in [-1,1]:
                    box(i*4,h-0.13,j*4+2+k*0.13,1.75,0.04,0.19,Color(2,2,1.6))
    for b in tile.blocks:
        if b.get("type") == "void":
            continue
        if b.get("type") == "deck":
            box(b.x,-b.h/2,b.z,b.w,b.h,b.d,Color("567c8c"))
        elif b.has("h"):
            box(b.x,b.get("base",0)+b.h*0.5,b.z,b.w,b.h,b.d,tint)
        elif b.type == "bench":
            box(b.x,0.24,b.z,b.w,0.48,b.d,Color("926448"))
        else:
            wall(b.x,b.z,b.w,b.d,h,tint)
    for door in tile.doors:
        var x: float = door.x
        var z: float = door.z
        door_positions[door.id] = Vector3(x,0,z)
        box(x,1.25,z+0.05,2.25,2.5,0.13,Color("283631"))
        for s in [-1,1]:
            box(x+s*0.52,1.2,z+0.14,1.02,2.4,0.06,Color("2e7164"))
            box(x+s*0.52,1.65,z+0.18,0.42,0.68,0.03,Color("dbf9d1"))
            box(x+s*0.14,1.07,z+0.22,0.06,0.38,0.06,Color("dab881"))
        box(x,2.78,z+0.075,2.42,0.44,0.1,Color("26443a"))
        signboard(door.get("label",door.get("title","")), Vector3(x,2.78,z+0.16))
    var batch = MultiMeshInstance3D.new()
    var mm = MultiMesh.new()
    mm.transform_format = MultiMesh.TRANSFORM_3D
    mm.use_colors = true
    var mesh = BoxMesh.new()
    mesh.size = Vector3.ONE
    var mat = StandardMaterial3D.new()
    mat.vertex_color_use_as_albedo = true
    mat.vertex_color_is_srgb = true
    mesh.material = mat
    mm.mesh = mesh
    mm.instance_count = cubes.size()
    for i in range(cubes.size()):
        mm.set_instance_transform(i,cubes[i])
        mm.set_instance_color(i,colors[i])
    batch.multimesh = mm
    add_child(batch)
    cubes.clear()
    colors.clear()

func water(w: float,d: float):
    var pool = MeshInstance3D.new()
    var plane = PlaneMesh.new()
    plane.size = Vector2(w,d)
    pool.mesh = plane
    pool.position.y = 0.12
    var shader = Shader.new()
    shader.code = """
        shader_type spatial;
        render_mode unshaded, cull_disabled;
        void fragment(){
            vec2 p = UV * 26.0;
            float a = sin(4.7*p.x + 3.4*p.y + TIME*0.87 + 2.0*sin(2.2*p.y));
            float b = cos(6.5*p.y - 2.9*p.x - TIME*0.56 + 1.3*sin(p.x*3.0+TIME));
            float c = sin(19.0*p.y + 1.8*a + b + TIME);
            float ripple = a*b + 0.32*c;
            float light = smoothstep(0.60,0.95,ripple);
            float glint = 1.0-smoothstep(0.0,1.6,abs(p.x-13.0+ripple*0.32));
            ALBEDO = mix(vec3(0.035,0.32,0.36),vec3(0.32,0.78,0.8),0.48+0.3*ripple)
                + vec3(0.4,0.49,0.5)*(light+glint*0.78);
            ALPHA = 0.52+light*0.32;
        }
    """
    var material = ShaderMaterial.new()
    material.shader = shader
    plane.material = material
    add_child(pool)
