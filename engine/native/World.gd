extends Node3D

const Region = preload("res://Region.gd")
const PROFILE = "oasis-engine-view/1.7.0"
const SPATIAL = "oasis-spatial/1.6.1"
const TITLES = ["初始空间", "交汇层", "静水浴场"]
var url = "http://127.0.0.1:4173"
var request = HTTPRequest.new()
var camera = Camera3D.new()
var hint = Label.new()
var title = Label.new()
var status = Label.new()
var env = Environment.new()
var regions = {}
var peers = {}
var session = ""
var frame = ""
var known = ""
var level = -1
var seq = 0
var last_ack = -1
var offline = false
var independent = false
var claiming = false
var claim_test = false
var claim_field: LineEdit
var claim_id = ""
var claim_code = ""
var yaw = 0.0
var pitch = 0.0
var timer = 0.0
var busy = false
var near_door = ""
var queued = ""
var target = Vector3.ZERO
var verify = false
var stage = 0
var pictures = ""
var elapsed = 0.0
var closing = false
var start_level = 0
var rebased = false

func hud(label: Label, at: Vector2, size: int):
    label.position = at
    label.add_theme_font_size_override("font_size",size)
    label.add_theme_color_override("font_color", Color("fff8dd"))
    label.add_theme_constant_override("outline_size",5)
    label.add_theme_color_override("font_outline_color",Color(0.09,0.09,0.06,0.6))
    add_child(label)

func _ready():
    get_tree().auto_accept_quit = false
    for arg in OS.get_cmdline_user_args():
        if arg.begins_with("--server="):
            url = arg.trim_prefix("--server=").trim_suffix("/")
        if arg.begins_with("--pictures="):
            pictures = arg.trim_prefix("--pictures=")
        if arg == "--claim" or arg == "--claim-test":
            claiming = true
            claim_test = arg == "--claim-test"
        if arg == "--verify":
            verify = true
        if arg == "--concourse":
            start_level = 1
    add_child(request)
    request.timeout = 5
    request.max_redirects = 0
    request.request_completed.connect(receive)
    add_child(camera)
    camera.fov = 72
    camera.near = 0.045
    env.background_mode = Environment.BG_COLOR
    env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    env.ambient_light_color = Color.WHITE
    env.ambient_light_energy = 0.64
    env.fog_enabled = true
    env.fog_density = 0.037
    camera.environment = env
    var light = DirectionalLight3D.new()
    light.rotation_degrees = Vector3(-56,35,0)
    light.light_energy = 0.55
    add_child(light)
    hud(title,Vector2(37,29),24)
    hud(hint,Vector2(37,590),21)
    hud(status,Vector2(37,646),16)
    var dot = Label.new()
    hud(dot,Vector2(571,341),20)
    dot.text = "·"
    title.text = "OASIS     /     1.9.0"
    status.text = "正在连接 " + url
    if offline:
        set_process(false)
    elif claiming:
        status.text = "在网页门前打开菜单，选择切换到 Godot，粘贴交接码并按回车。"
        claim_field = LineEdit.new()
        claim_field.position = Vector2(274,315)
        claim_field.size = Vector2(604,56)
        claim_field.placeholder_text = "一次性交接码"
        claim_field.max_length = 32
        claim_field.secret = true
        add_child(claim_field)
        claim_field.text_submitted.connect(redeem)
        claim_field.grab_focus()
        if claim_test:
            redeem(OS.read_string_from_stdin().strip_edges())
    else:
        send("enter",Vector2.ZERO)

func _notification(what):
    if what == NOTIFICATION_WM_CLOSE_REQUEST:
        closing = true
        if not busy:
            finish()

func finish():
    if session == "":
        get_tree().quit()
    else:
        send("leave",Vector2.ZERO)

func _input(event):
    if event is InputEventMouseMotion and (event.button_mask & MOUSE_BUTTON_MASK_LEFT):
        yaw = wrapf(yaw-event.relative.x*0.004,-PI,PI)
        pitch = clampf(pitch-event.relative.y*0.004,-1.3,1.3)
    if event is InputEventKey and event.pressed and not event.echo:
        if event.keycode == KEY_E and near_door != "":
            queued = "use"
        if event.keycode == KEY_M and not independent:
            queued = "assist"
        if event.keycode == KEY_ESCAPE:
            closing = true

func redeem(value: String):
    if busy or value.length() != 32:
        return
    claim_code = value
    claim_field.clear()
    send("redeem",Vector2.ZERO)
    claim_code = ""

func send(op: String, axis: Vector2):
    var body = {"op":op,"sdk":PROFILE,"version":SPATIAL}
    if op == "redeem":
        body.code = claim_code
        body.engine = "godot"
    elif op == "enter":
        body.level = start_level
        body.engine = "godot"
    else:
        seq += 1
        body.merge({"session":session,"seq":seq,"frame":frame,"known":known,
            "x":axis.x,"z":axis.y,"yaw":yaw,"door":near_door})
    var headers = ["Content-Type: application/json","Origin: "+url]
    busy = true
    var err = request.request(url+"/spatial",headers,HTTPClient.METHOD_POST,JSON.stringify(body))
    if err != OK:
        failed("网络不可用")

func failed(why: String):
    busy = false
    timer = 1.8
    status.text = why+"   /   "+url
    if verify or claim_test:
        printerr(why)
        get_tree().quit(2)
    elif closing:
        get_tree().quit()

func picture(index: int):
    if pictures == "" or DisplayServer.get_name() == "headless":
        return
    await RenderingServer.frame_post_draw
    get_viewport().get_texture().get_image().save_png(pictures+"/level-"+str(index)+".png")

func receive(result, code, _headers, bytes):
    busy = false
    if result != HTTPRequest.RESULT_SUCCESS:
        failed("正在重连")
        return
    var data = JSON.parse_string(bytes.get_string_from_utf8())
    if not data is Dictionary:
        failed("响应格式无效")
        return
    if code != 200:
        if data.get("error") == "SPACE_EXPIRED":
            session = ""
            known = ""
            frame = ""
            seq = 0
            last_ack = -1
        failed(str(data.get("error","HTTP "+str(code))))
        return
    if data.get("left",false):
        if claim_test:
            print("OASIS_HANDOVER_OK")
        if verify:
            print("OASIS_NATIVE_OK 0 / 1 / 2 / 1 / 0 / continuous / leave")
        get_tree().quit()
        return
    if claiming:
        if not data.has("session") or data.get("engine") != "godot" or not data.has("traveller"):
            failed("无效的交接响应")
            return
        claiming = false
        claim_field.hide()
        claim_id = data.traveller
    apply_snapshot(data)
    if claim_test:
        var identified = data.get("identified",false)
        var expected = ["oasis/compass"] if identified else ["oasis/compass","oasis/archive-pass"]
        if data.traveller != claim_id or data.world != "oasis/afterglow" or data.assets != expected:
            failed("Unexpected destination")
        elif identified and (data.self.get("name") != "远汐" or data.self.get("tint") != "#627cc2" or data.has("wallet")):
            failed("Unexpected identity disclosure")
        elif data.self.z < 5.2:
            if identified:
                print("OASIS_PLAYER_OK")
            closing = true

func apply_snapshot(data: Dictionary):
    if data.get("sdk") != PROFILE or data.get("version") != SPATIAL:
        failed("需要 OASIS Engine SDK 1.7.0 宿主")
        return false
    if not data.has("seq") or int(data.seq) <= last_ack:
        return false
    if not data.has_all(["frame","sceneId","self","peers","level","near","hint"]):
        failed("快照缺少字段")
        return false
    if (data.sceneId != known or frame != data.frame) and not data.has("regions"):
        known = ""
        failed("请求补发场景")
        return false
    last_ack = int(data.seq)
    session = data.get("session",session)
    var entered = frame != data.frame
    var changed = known != data.sceneId
    independent = data.has("world")
    level = int(data.level)
    frame = data.frame
    var shift = Vector3.ZERO
    if entered:
        rebased = false
        queued = ""
        for tile in regions.values():
            tile.queue_free()
        regions.clear()
    if changed or entered:
        var keep = {}
        for r in data.regions:
            var origin = Vector3(r.x,0,r.z)
            if regions.has(r.key):
                shift = origin - regions[r.key].position
            else:
                var tile = Region.new()
                add_child(tile)
                if data.has("world"):
                    r["title"] = data.title
                tile.populate(r,level)
                regions[r.key] = tile
            regions[r.key].position = origin
            keep[r.key] = true
        for key in regions.keys():
            if not keep.has(key):
                regions[key].queue_free()
                regions.erase(key)
        known = data.sceneId
        if not entered and not shift.is_zero_approx():
            camera.position += shift
            rebased = true
        if verify and regions.size() != (9 if level == 0 else 1):
            failed("Wrong region count")
            return false
    target = Vector3(data.self.x,1.63,data.self.z)
    if entered:
        yaw = data.self.yaw
        pitch = 0
        camera.position = target
        env.fog_light_color = Color("c8b687") if level==0 else Color("b1cfcd")
        env.fog_density = [0.043,0.018,0.023][level]
        env.background_color = env.fog_light_color
        title.text = "OASIS     /     LEVEL 0%d     %s" % [level,TITLES[level]]
        if data.has("world"):
            title.text = "OASIS     /     "+data.title+"     ·     "+data.instance
            if data.self.has("name"):
                title.text += "     /     "+data.self.name
        print("LEVEL ",level,"  regions ",regions.size())
    var visible_ids = {}
    for p in data.peers:
        if not peers.has(p.id):
            var avatar = MeshInstance3D.new()
            avatar.mesh = CapsuleMesh.new()
            avatar.mesh.radius = 0.25
            avatar.mesh.height = 1.8
            var mat = StandardMaterial3D.new()
            mat.albedo_color = Color(p.get("tint","38504b"))
            avatar.material_override = mat
            add_child(avatar)
            if p.has("name"):
                var tag = Label3D.new()
                tag.text = p.name
                tag.font_size = 32
                tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
                tag.position.y = 1.2
                avatar.add_child(tag)
            peers[p.id] = avatar
        peers[p.id].position = Vector3(p.x,0.9,p.z)
        peers[p.id].rotation.y = p.yaw
        visible_ids[p.id] = true
    for key in peers.keys():
        if not visible_ids.has(key):
            peers[key].queue_free()
            peers.erase(key)
    near_door = data.near
    hint.text = ("E    进入 "+str(data.hint)) if near_door != "" else ""
    if near_door == "" and not verify:
        if level == 0 and not rebased:
            hint.text = "出生点左前方有一扇绿门    /    找到 LEVEL 01"
        elif level == 1:
            hint.text = "沿长椅之间的走道直行    /    LEVEL 02 静水浴场"
        elif level == 2:
            hint.text = "沿水中的浅色小径直行    /    返回 LEVEL 01"
    if data.has("world"):
        if near_door == "":
            hint.text = "沿门牌指引前进    /    已携带 %d 项授权资产" % data.assets.size()
        status.text = "WASD 移动     鼠标拖动环视     E 进入     Esc 离开      /      附近 %d 人" % peers.size()
    if data.has("href"):
        hint.text = "请在浏览器打开创作者中心    "+url+"/creator/"
    if not data.has("world"):
        status.text = "WASD 移动     鼠标拖动环视     E 进入     M 辅助穿越     Esc 离开      /      附近 %d 人" % peers.size()
    if entered and (not verify or stage <= 2):
        picture(level)
    return true

func autopilot() -> Vector2:
    if stage == 0:
        if target.x > -5.7:
            return Vector2.LEFT
        if near_door == "concourse":
            queued = "use"
            stage = 1
        else:
            return Vector2.UP
    elif stage == 1 and level == 1:
        if near_door == "baths":
            queued = "use"
            stage = 2
        else:
            return Vector2.UP
    elif stage == 2 and level == 2:
        if near_door == "concourse":
            queued = "use"
            stage = 3
        else:
            return Vector2.UP
    elif stage == 3 and level == 1:
        queued = "assist"
        stage = 4
    elif stage == 4 and level == 0:
        if rebased:
            closing = true
        else:
            return Vector2.UP
    return Vector2.ZERO

func _process(dt):
    elapsed += dt
    if claim_test and elapsed > 10:
        failed("Handover timeout")
        return
    if verify and elapsed > 80:
        failed("Navigation timeout at "+str(stage))
        return
    camera.rotation = Vector3(pitch,yaw,0)
    camera.position = camera.position.lerp(target,1-exp(-dt*17))
    timer -= dt
    if busy:
        return
    if closing:
        finish()
        return
    if claiming:
        return
    if timer > 0:
        return
    timer = 0.09
    if session == "":
        send("enter",Vector2.ZERO)
        return
    var x = int(Input.is_key_pressed(KEY_D))-int(Input.is_key_pressed(KEY_A))
    var z = int(Input.is_key_pressed(KEY_S))-int(Input.is_key_pressed(KEY_W))
    var v = Vector3(x,0,z).limit_length().rotated(Vector3.UP,yaw) if get_window().has_focus() else Vector3.ZERO
    var axis = autopilot() if verify else Vector2(v.x,v.z)
    if claim_test:
        axis = Vector2.UP
    if queued == "use" and near_door == "":
        queued = ""
    send(queued if queued != "" else "step",axis)
    queued = ""
