extends Node3D
## Six Days of Ghent, Godot front end. The race itself is run by the game's own engine (web/sim.js, untouched);
## this draws it, takes the controls and shows the HUD. In a browser the engine runs live. On the desktop, where
## there is no JavaScript, a recorded race is played back so the hall and riders can be looked at.

const CAMS := ["saddle", "chase", "TV"]
var web := OS.has_feature("web")
var riders: Array[Rider] = []
var st := {}
var slow := {}
var f := PackedFloat32Array()
var hud: Control
var menu: Control
var last_opts := {}
var cam: Camera3D
var mode := "title"
var cam_mode := 2
var look := Vector2.ZERO
var slow_t := 0.0
var done_t := 0.0
var tut_hold := false          # a lesson has stopped itself part-way with lines to read
var cockpit_id := -1
var orbit := 0.0
var rp_frames: Array[PackedFloat32Array] = []
var rp_slow: Array = []
var rp_fps := 30.0
var rp_t := 0.0
var shot := {}
var zone: MeshInstance3D
var zone_floor: MeshInstance3D
var chev: Array[MeshInstance3D] = []
var fov_kick := 0.0
## two players: what the link says (SD.net(), asked every frame), and what of it has been acted on
var net := {"mode": "solo"}
var net_raw := ""
var net_g := -1
var net_pz := 0
var phone := false         # held in the hand: phone_hud.gd and phone_menu.gd in place of the laptop HUD and menus (web/phone.js decides)
var ph_t := 0.0
var mgr := false           # opened by the Six-Day Manager for one race: no menus, and the result goes back to it (manager/app/race.js)
var net_auto := false      # the race was paused because the rival dropped out: it carries on by itself when they are back

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("="); if kv.size() == 2: shot[kv[0]] = kv[1]
	if web:
		JavaScriptBridge.eval(FileAccess.get_file_as_string("res://web/phone.js"), true)
		phone = int(JavaScriptBridge.eval("PH.on ? 1 : 0", true)) == 1
	elif shot.has("phone"): phone = true
	if phone: get_window().content_scale_size = Vector2i(760, 390)      # laid out in a phone's own points, not the laptop's 1600 x 900
	var track := Node3D.new(); track.set_script(load("res://scripts/track.gd")); add_child(track)
	cam = Camera3D.new(); cam.near = 0.08; cam.far = 260.0; cam.fov = 78.0; add_child(cam); cam.make_current()
	_build_cues()
	var layer := CanvasLayer.new(); add_child(layer)
	hud = Control.new(); hud.set_script(load("res://scripts/phone_hud.gd" if phone else "res://scripts/hud.gd")); layer.add_child(hud); hud.web = web
	hud.pause_toggle.connect(func() -> void: _key(KEY_P))
	menu = Control.new(); menu.set_script(load("res://scripts/phone_menu.gd" if phone else "res://scripts/menu.gd")); layer.add_child(menu)
	menu.start.connect(_start)
	menu.after.connect(_after)
	menu.load_save.connect(_load)
	menu.net_cmd.connect(_net_cmd)
	if phone: _phone_ready()
	if web:
		JavaScriptBridge.eval(FileAccess.get_file_as_string("res://web/sim.js"), true)
		JavaScriptBridge.eval(FileAccess.get_file_as_string("res://web/bridge.js"), true)
		var mi = JSON.parse_string(str(JavaScriptBridge.eval(_js("SD.menu()"), true)))
		if mi is Dictionary: menu.info = mi
		_prog_info()
		mgr = int(JavaScriptBridge.eval("window.MGR ? 1 : 0", true)) == 1
		_new_race({"autopilot": true, "laps": 40})
		# a test door: ...?start=points starts that event at once, without the menus
		var q := str(JavaScriptBridge.eval("new URLSearchParams(location.search).get('start') || ''", true))
		if q != "" and menu.info.events.has(q): _start({"event": q, "minutes": 5 if q == "madison" else 0, "night": 1, "startRider": str(menu.info.events[q].pick), "crashes": true})
	else:
		_load_replay()
	if shot.has("cam"): cam_mode = int(shot.cam); mode = str(shot.get("mode", "race")); rp_t = float(shot.get("t", "5"))
	if mode == "title": menu.show_step("" if mgr else str(shot.get("menu", "home")))
	elif mode == "results":
		if rp_slow.size() > 0 and rp_slow[rp_slow.size() - 1].get("result") is Dictionary: menu.set_result(rp_slow[rp_slow.size() - 1].result)
		menu.show_step("results")

## ---- on a phone ----
## the engine's words with the keys turned into buttons ("press X" is "tap Sling")
func _js(call: String) -> String: return "PH.w(%s)" % call if phone else call

func _phone_ready() -> void:
	hud.key.connect(_key); hud.phone.connect(_phone_do); menu.phone_set.connect(_phone_set)
	# a phone's screen has far more dots than its graphics can fill in 3D at speed: the picture is drawn smaller and the HUD stays sharp
	var vp := get_viewport(); vp.scaling_3d_scale = clampf(1280.0 / maxf(1.0, get_window().size.x), 0.35, 1.0); vp.msaa_3d = Viewport.MSAA_2X
	RenderingServer.directional_shadow_atlas_set_size(2048, true)
	_phone_poll()

## the edges to keep clear of (a notch, rounded corners) and what tilt is doing: asked twice a second
func _phone_poll() -> void:
	var i = JSON.parse_string(str(JavaScriptBridge.eval("PH.info()", true))) if web else {"l": 44, "r": 44, "b": 0, "w": 844, "tilt": str(shot.get("tilt", "off")), "sens": 20, "msg": ""}
	if not (i is Dictionary): return
	var k := get_viewport().get_visible_rect().size.x / maxf(1.0, float(i.w))
	hud.inl = maxf(16.0, float(i.l) * k); hud.inr = maxf(16.0, float(i.r) * k); hud.inb = 14.0 + float(i.b) * k * 0.5
	hud.tilt_mode = str(i.tilt); hud.tilt_sens = int(i.sens); hud.tilt_msg = str(i.msg)
	menu.inl = hud.inl; menu.inr = hud.inr; menu.tilt = str(i.tilt); menu.sens = str(int(i.sens))

func _phone_set(k: String, v: String) -> void:
	if web: JavaScriptBridge.eval("PH.set(%s,%s)" % [JSON.stringify(k), JSON.stringify(v)], true)
	_phone_poll()

func _phone_do(what: String) -> void:
	match what:
		"tilt": _phone_set("tilt", {"off": "on", "on": "rev", "rev": "off"}.get(hud.tilt_mode, "off"))
		"sens": _phone_set("sens", {28: "20", 20: "13", 13: "28"}.get(hud.tilt_sens, "20"))
		"centre", "buzz":
			if web: JavaScriptBridge.eval("PH.%s()" % what, true)

## the programmes, and whether one is saved: asked for whenever the menus come up
func _prog_info() -> void:
	if not web: return
	var pi = JSON.parse_string(str(JavaScriptBridge.eval("SD.prog()", true)))
	if pi is Dictionary: menu.prog = pi

## "Load saved race": the app's "Saved race" screen, the standings and what comes next, over the title race
func _load() -> void:
	if not web: return
	var r = JSON.parse_string(str(JavaScriptBridge.eval("SD.progLoad()", true)))
	if not (r is Dictionary):
		_to_title(); return
	last_opts = {"prog": true, "startRider": "R"}
	mode = "results"; cam_mode = 2; slow = {"result": r}; menu.set_result(r); menu.show_step("results")

func _new_race(opts: Dictionary) -> void:
	var s = JavaScriptBridge.eval(_js("SD.create(%s)" % JSON.stringify(JSON.stringify(opts))), true)
	_setup(JSON.parse_string(str(s)))

func _load_replay() -> void:
	var fa := FileAccess.open("res://replay/replay.bin", FileAccess.READ)
	if fa == null: return
	var sl := fa.get_32(); var n := fa.get_32(); var fb := fa.get_32(); rp_fps = float(fa.get_32())
	var stat := fa.get_buffer(sl).get_string_from_utf8()
	for i in n: rp_frames.append(fa.get_buffer(fb).to_float32_array())
	rp_slow = JSON.parse_string(FileAccess.get_file_as_string("res://replay/replay_slow.json"))
	_setup(JSON.parse_string(stat))

func _setup(s: Dictionary) -> void:
	st = s
	for r in riders: r.queue_free()
	riders.clear(); cockpit_id = -1; f = PackedFloat32Array(); slow = {}
	for t in st.teams:
		for rd in t.riders:
			var r := Rider.new(); r.team_color = Color.html(t.color); r.number = int(t.num); r.is_player = t.isPlayer
			add_child(r); r.build(); r.visible = false; riders.append(r)
	hud.st = st

func _tick(dt: float, steer: float, thr: float, sprint: bool) -> void:
	if web:
		var r = JavaScriptBridge.eval("SD.tick(%f,%f,%f,%d,1)" % [dt, steer, thr, 1 if sprint else 0], true)
		if r is PackedByteArray: f = r.to_float32_array()
		slow_t -= dt
		if slow_t <= 0.0:
			slow_t = 0.2
			var j = JSON.parse_string(str(JavaScriptBridge.eval(_js("SD.slow()"), true)))
			if j is Dictionary: slow = j
	elif rp_frames.size() > 0:
		rp_t += dt
		if shot.has("out"): rp_t = float(shot.get("t", "5")) + int(shot.get("n", 0)) * 0.001
		var i := int(rp_t * rp_fps) % rp_frames.size()
		f = rp_frames[i]; slow = rp_slow[mini(i / 8, rp_slow.size() - 1)]

## ---- two players ----
func _is_guest() -> bool: return str(net.get("mode", "solo")) == "guest"
func _is_h2h() -> bool: return bool(st.get("h2h", false))
func _is_tut() -> bool: return st.get("tut") is Dictionary

func _net_cmd(what: String, arg: String) -> void:
	if not web: return
	JavaScriptBridge.eval("SD.netCmd(%s,%s)" % [JSON.stringify(what), JSON.stringify(arg)], true)

## back to the Multiplayer screen, over the title race
func _to_mp() -> void:
	_to_title(); menu.show_step("mp")

## Ask the bridge how the link stands and follow it. The host: a pause or resume asked for by the guest, and a pause if the guest drops.
## The guest: its screen follows the host's (race, pause, results, back to the Multiplayer screen), drawn from what the host sends.
func _net_poll() -> void:
	var raw := str(JavaScriptBridge.eval("SD.net(%s)" % JSON.stringify(mode), true))
	if raw == net_raw: return
	net_raw = raw
	var j = JSON.parse_string(raw)
	if not (j is Dictionary): return
	var was := str(net.get("mode", "solo")); net = j
	menu.set_net(net); hud.net = net
	var m := str(net.mode)
	if m == "solo":
		if was != "solo" and mode != "title" and _is_h2h(): _to_mp()      # the link has gone altogether
		return
	if m == "host":
		if int(net.pz) != net_pz:
			net_pz = int(net.pz)
			if str(net.pzw) == "pause" and mode == "race" and _is_h2h():
				mode = "paused"; net_auto = false; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			elif str(net.pzw) == "resume" and mode == "paused" and _is_h2h() and bool(net.linked):
				mode = "race"; net_auto = false
		if mode == "race" and _is_h2h() and not bool(net.linked):
			mode = "paused"; net_auto = true; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		elif mode == "paused" and net_auto and _is_h2h() and bool(net.linked):
			mode = "race"; net_auto = false
		return
	# the guest
	if not bool(net.on):
		if mode != "title": _to_mp()
		return
	var scr := str(net.scr)
	if int(net.g) != net_g or mode == "title":
		net_g = int(net.g)
		var s = JSON.parse_string(str(JavaScriptBridge.eval(_js("SD.netStat()"), true)))
		if not (s is Dictionary) or not s.has("teams"): return
		_setup(s); last_opts = {}; menu.show_step("")
		mode = "race"; cam_mode = 2 if bool(st.get("watch", false)) else 0; done_t = 0.0; look = Vector2.ZERO; slow_t = 0.0
	if scr == "race" and mode == "paused": mode = "race"
	elif scr == "pause" and mode == "race":
		mode = "paused"; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if scr == "results" and mode != "results":
		mode = "results"; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		var sj = JSON.parse_string(str(JavaScriptBridge.eval(_js("SD.slow()"), true)))
		if sj is Dictionary: slow = sj
		var rs = slow.get("result")
		var res: Dictionary = rs if rs is Dictionary else {}
		if slow.get("tut") is Dictionary: res = {"tut": slow.tut}
		res["mp"] = "guest"; menu.set_result(res); menu.show_step("results")

func _process(dt: float) -> void:
	if web: _net_poll()
	if phone:
		ph_t -= dt
		if ph_t <= 0.0: ph_t = 0.5; _phone_poll()
	if mgr and mode == "title" and int(JavaScriptBridge.eval("MGR.go()", true)) == 1: _start({"mgr": true})
	var racing := mode == "race"
	var steer := 0.0; var thr := 0.0; var sprint := false
	if racing:
		steer = (1.0 if Input.is_physical_key_pressed(KEY_D) else 0.0) - (1.0 if Input.is_physical_key_pressed(KEY_A) else 0.0)
		thr = (1.0 if Input.is_physical_key_pressed(KEY_W) else 0.0) - (1.0 if Input.is_physical_key_pressed(KEY_S) else 0.0)
		sprint = Input.is_physical_key_pressed(KEY_SPACE) or Input.is_physical_key_pressed(KEY_SHIFT)
		if phone:
			hud.tilt = float(JavaScriptBridge.eval("PH.steer()", true)) if web else (0.3 if shot.get("tilt", "") == "on" else 99.0)
			steer = clampf(steer + hud.p_steer + (hud.tilt if hud.tilt < 90.0 else 0.0), -1.0, 1.0); thr = clampf(thr + hud.p_thr, -1.0, 1.0); sprint = sprint or hud.p_sprint
			look = look.lerp(hud.p_look, 1.0 - exp(-dt * 10.0))
	if (mode != "paused" and mode != "results") or f.size() < 16: _tick(dt, steer, thr, sprint)
	if f.size() < 16: return
	var head := int(st.get("head", 16)); var per := int(st.get("per", 12))
	for i in riders.size():
		var k := head + i * per
		if k + per > f.size(): break
		riders[i].update_state(f[k], f[k + 1], f[k + 2], int(f[k + 3]), (int(f[k + 4]) & 1) == 1, dt if mode != "paused" else 0.0)
	var pid := int(f[4]); if pid < 0: pid = int(f[5])
	if pid < 0 and head >= 32 and mode != "title": pid = int(f[31])      # a one-rider event with your rider down: stay with them
	if mode == "title" or pid < 0 or pid >= riders.size(): _cam_title(dt)
	else: _cam_follow(riders[pid], pid, dt)
	_update_cues(pid, dt)
	if racing and web and _is_tut() and not _is_guest():
		# a lesson is over when its tasks are done (or cannot be); in a linked game, when both players' are
		var tw = slow.get("tut")
		if tw is Dictionary and tw.get("hold") is Dictionary:
			# a pause in the middle of a lesson, with a few lines to read: the bridge has stopped the race, and Enter or P carries on
			mode = "paused"; tut_hold = true; racing = false; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		if tw is Dictionary and tw.get("over") != null and str(tw.get("rival", "")) != "riding":
			done_t += dt
			if done_t > 2.5:
				mode = "results"; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE; slow_t = 0.0; _tick(0.0, 0.0, 0.0, false)
				var tr := {"tut": slow.get("tut", tw)}
				if _is_h2h(): tr["mp"] = "host"
				menu.set_result(tr); menu.show_step("results")
	elif racing and f[3] > 0.5 and web and not _is_guest():      # the guest's results come up when the host's do
		done_t += dt
		if int(st.get("turn", 0)) == 1:
			# a head to head time trial, and the host's run is over: after a look at the time, the guest's run, with this screen watching from the TV camera
			if done_t > 4.0:
				var o2 := last_opts.duplicate(); o2["turn"] = 2
				_new_race(o2); cam_mode = 2 if bool(st.get("watch", false)) else 0; done_t = 0.0; look = Vector2.ZERO; slow_t = 0.0
		elif mgr and done_t > 2.0:
			mode = "over"; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE; JavaScriptBridge.eval("MGR.done()", true)
		elif done_t > 2.0:
			mode = "results"; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE; slow_t = 0.0; _tick(0.0, 0.0, 0.0, false)
			var rs = slow.get("result")
			var res: Dictionary = rs if rs is Dictionary else {}
			if _is_h2h(): res["mp"] = "host"
			menu.set_result(res); menu.show_step("results")
	hud.f = f; hud.slow = slow; hud.mode = mode; hud.cam_name = CAMS[cam_mode]
	if shot.has("out"):
		shot["n"] = int(shot.get("n", 0)) + 1
		if shot.n == 40:
			await RenderingServer.frame_post_draw
			get_viewport().get_texture().get_image().save_png(shot.out); get_tree().quit()

func _glow(c: Color, a: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new(); m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; m.albedo_color = Color(c, a)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; m.cull_mode = BaseMaterial3D.CULL_DISABLED; return m

## the pass box behind the partner, and the slipstream arrows on the boards behind the wheel you are following
func _build_cues() -> void:
	zone = MeshInstance3D.new(); zone.mesh = BoxMesh.new(); zone.material_override = _glow(Color.GREEN, 0.2); zone.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(zone)
	zone_floor = MeshInstance3D.new(); zone_floor.mesh = BoxMesh.new(); zone_floor.material_override = _glow(Color.GREEN, 0.45); zone_floor.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(zone_floor)
	var v := PackedVector3Array(); var w := 0.42
	# a chevron lying flat, pointing forward (-Z)
	for q in [[Vector3(-w, 0, 0.22), Vector3(0, 0, -0.22), Vector3(0, 0, 0.02)], [Vector3(-w, 0, 0.22), Vector3(0, 0, 0.02), Vector3(-w, 0, 0.46)], [Vector3(w, 0, 0.22), Vector3(0, 0, 0.02), Vector3(0, 0, -0.22)], [Vector3(w, 0, 0.22), Vector3(w, 0, 0.46), Vector3(0, 0, 0.02)]]:
		v.append_array(PackedVector3Array(q))
	var arr := []; arr.resize(Mesh.ARRAY_MAX); arr[Mesh.ARRAY_VERTEX] = v
	var nn := PackedVector3Array(); nn.resize(v.size()); nn.fill(Vector3.UP); arr[Mesh.ARRAY_NORMAL] = nn
	var cm := ArrayMesh.new(); cm.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	for i in 8:
		var c := MeshInstance3D.new(); c.mesh = cm; c.material_override = _glow(Color(0.35, 0.65, 1.0), 0.6); c.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; c.visible = false
		add_child(c); chev.append(c)
	zone.visible = false; zone_floor.visible = false

func _surface_basis(s: float, h: float) -> Basis:
	var fw := Geo.forward(s, h); var n := Geo.normal(s, h); var right := fw.cross(n).normalized()
	return Basis(right, n, -fw)

func _update_cues(pid: int, dt: float) -> void:
	var show := mode == "race" and f.size() >= 32 and int(st.get("head", 32)) >= 32
	var on := show and f[16] > 0.5
	zone.visible = on; zone_floor.visible = on
	if on:
		var s0 := f[17]; var s1 := f[18]; var h0 := f[19]; var h1 := f[20]; var sm := (s0 + s1) * 0.5; var hm := (h0 + h1) * 0.5
		var col: Color = [Color(0.98, 0.75, 0.14), Color(0.29, 0.87, 0.5), Color(0.38, 0.65, 0.98)][clampi(int(f[21]), 0, 2)]
		var b := _surface_basis(sm, hm); var o := Geo.pos3(sm, hm); var wid := maxf(0.5, (h1 - h0) * Geo.W); var len := maxf(1.0, s1 - s0)
		zone.global_transform = Transform3D(b.scaled_local(Vector3(wid, 1.0, len)), o + b.y * 1.25)
		zone_floor.global_transform = Transform3D(b.scaled_local(Vector3(wid, 0.03, len)), o + b.y * 0.04)
		var pulse := 0.16 + 0.08 * sin(Time.get_ticks_msec() / 130.0)
		(zone.material_override as StandardMaterial3D).albedo_color = Color(col, pulse)
		(zone_floor.material_override as StandardMaterial3D).albedo_color = Color(col, 0.5)
	# slipstream arrows: they light one by one as the slingshot winds up, and turn gold when it is ready
	var head := int(st.get("head", 32)); var per := int(st.get("per", 13))
	var wheel := int(f[24]) if show else -1
	var charge := 0.0; var kick := f[22] if show else 0.0
	if show and pid >= 0 and head + pid * per + per <= f.size(): charge = f[head + pid * per + 10]
	var dive := clampf(f[28] * 3.6 / 8.0, 0.0, 1.0) if show and f[27] > 0.0 and f[28] * 3.6 >= 2.0 else 0.0
	# the view opens out on a slingshot and closes in on a drop-in
	fov_kick = lerpf(fov_kick, 9.0 * clampf(kick / 2.5, 0.0, 1.0) - 9.0 * dive, 1.0 - exp(-dt * 6.0))
	var lit := wheel >= 0 and wheel < riders.size() and kick <= 0.0 and charge > 0.04
	for i in chev.size():
		chev[i].visible = lit
		if not lit: continue
		var kw := head + wheel * per; var ws := f[kw]; var wh := f[kw + 1]
		# a lane of arrows on the outside of the wheel ahead: where to pull out
		var n := i % 4; var side := 1.0 if i < 4 else -1.0
		var s := ws + 0.1 + n * 1.3; var hh := clampf(wh + side * 0.8 / Geo.W, 0.02, 0.97)
		var b2 := _surface_basis(s, hh)
		chev[i].global_transform = Transform3D(b2.scaled_local(Vector3(1.5, 1.0, 1.5)), Geo.pos3(s, hh) + b2.y * 0.06)
		var filled := charge * 4.0 >= float(n) + 0.5
		var ready := charge > 0.3
		var c2 := Color(0.0, 0.85, 1.0) if ready else Color(0.1, 0.35, 1.0)
		var a2 := (0.95 if filled else 0.22) * (0.7 + 0.3 * sin(Time.get_ticks_msec() / 90.0 - n * 0.9) if ready else 1.0)
		(chev[i].material_override as StandardMaterial3D).albedo_color = Color(c2, a2)

func _set_cockpit(id: int) -> void:
	if id == cockpit_id: return
	if cockpit_id >= 0 and cockpit_id < riders.size(): riders[cockpit_id].set_cockpit(false)
	cockpit_id = id
	if id >= 0: riders[id].set_cockpit(true)

func _cam_title(dt: float) -> void:
	_set_cockpit(-1)
	orbit += dt * 0.07
	var target := Vector3.ZERO
	if riders.size() > 0 and f.size() >= 16:
		var lead := 0; var best := -1e9
		for i in riders.size():
			var k := int(st.get("head", 32)) + i * int(st.get("per", 13))
			if int(f[k + 3]) == 1 and f[k + 5] > best: best = f[k + 5]; lead = i
		target = riders[lead].global_position
	var p := Vector3(cos(orbit) * 7.0, 12.0, sin(orbit) * 3.0)
	cam.fov = 42.0
	cam.global_position = p
	var want := Basis.looking_at((target + Vector3.UP * 0.8 - p).normalized(), Vector3.UP)
	cam.global_basis = cam.global_basis.slerp(want, 1.0 - exp(-dt * 4.0)).orthonormalized() if dt > 0.0 else want

func _cam_follow(r: Rider, id: int, dt: float) -> void:
	var T := r.global_transform; var fw := -T.basis.z; var up := T.basis.y
	if cam_mode == 0:
		_set_cockpit(id)
		var cup := up.lerp(Vector3.UP, 0.35).normalized()
		var right := fw.cross(cup).normalized(); cup = right.cross(fw).normalized()
		var b := Basis(right, cup, -fw)
		b = b * Basis(Vector3.UP, -look.x) * Basis(Vector3.RIGHT, look.y - 0.24)
		cam.fov = 82.0 + fov_kick
		cam.global_transform = Transform3D(b, T * Rider.P(0.06, 1.46, 0.0))
	elif cam_mode == 1:
		_set_cockpit(-1)
		var want := T.origin - fw * 5.2 + Vector3.UP * 2.3 + up * 0.6
		cam.global_position = cam.global_position.lerp(want, 1.0 - exp(-dt * 8.0)) if cam.global_position.distance_to(want) < 12.0 else want
		cam.fov = 62.0
		cam.look_at(T.origin + fw * 4.0 + Vector3.UP * 0.9, Vector3.UP)
	else:
		_set_cockpit(-1)
		var p := Vector3(clampf(T.origin.x * 0.25, -6, 6), 7.5, 0.0)
		cam.global_position = p; cam.fov = 30.0
		cam.look_at(T.origin + Vector3.UP * 0.9, Vector3.UP)

func _start(opts: Dictionary) -> void:
	if opts.has("h2h") and not (str(net.get("mode", "solo")) == "host" and bool(net.get("linked", false))): return      # only a host with a rival linked can start
	last_opts = opts
	if phone and web: JavaScriptBridge.eval("PH.go()", true)
	if web: _new_race(opts)
	if opts.has("prog"): last_opts = {"prog": true, "startRider": opts.get("startRider", "R")}      # a restart carries on with the programme in hand
	menu.show_step("")
	mode = "race"; cam_mode = 2 if bool(st.get("watch", false)) else 0; done_t = 0.0; look = Vector2.ZERO; slow_t = 0.0; net_auto = false
	tut_hold = false
	if _is_tut():      # a lesson starts held, with its few lines to read; Enter or P sets it going (in a linked game, for both)
		_tick(0.0, 0.0, 0.0, false); mode = "paused"; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE

## back to the list the lesson in hand came from
func _tut_list() -> void:
	var i := int(last_opts.get("tut", 0))
	_to_title(); menu.show_step(menu.tut_step(i))

## the buttons under the results
func _after(what: String) -> void:
	if what == "again" and not last_opts.is_empty(): _start(last_opts); return
	if what == "next":
		_start({"prog": true, "startRider": menu.next_rider}); return
	if what == "lessons":      # back to the list of lessons (a linked host stays linked; its rival goes back to the Multiplayer screen)
		_tut_list(); return
	if what == "tutnext" and last_opts.has("tut"):
		var o3 := last_opts.duplicate(); o3["tut"] = int(o3.tut) + 1
		_start(o3); return
	if what == "mp" or what == "leave":      # two players: the host back to its settings (still linked); the guest unlinks
		if what == "leave": _net_cmd("leave", "")
		_to_mp(); return
	if what == "quit" and web: JavaScriptBridge.eval("SD.progQuit(true)", true)      # "Save and quit", or "Main menu" once the programme is over
	_to_title()
	if what == "pick": menu.show_step("event")

func _unhandled_input(e: InputEvent) -> void:
	if phone and e is InputEventMouse: return      # fingers are read in phone_hud.gd
	if e is InputEventMouseMotion and (Input.mouse_mode == Input.MOUSE_MODE_CAPTURED or (mode == "paused" and (e.button_mask & MOUSE_BUTTON_MASK_LEFT) != 0)):
		look.x = clampf(look.x + e.relative.x * 0.0035, deg_to_rad(-150), deg_to_rad(150))
		look.y = clampf(look.y - e.relative.y * 0.0030, deg_to_rad(-45), deg_to_rad(35))
	elif e is InputEventMouseButton and e.pressed and mode == "race":
		if e.button_index == MOUSE_BUTTON_LEFT and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED: Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		elif e.button_index == MOUSE_BUTTON_RIGHT: look = Vector2.ZERO
	elif e is InputEventKey and e.pressed and not e.echo:
		_key(e.physical_keycode)

func _to_title() -> void:
	mode = "title"; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if web:
		_new_race({"autopilot": true, "laps": 40})
	_prog_info()
	menu.show_step("home")

func _key(k: int) -> void:
	if k == KEY_F:
		var w := get_window()
		w.mode = Window.MODE_WINDOWED if w.mode == Window.MODE_FULLSCREEN else Window.MODE_FULLSCREEN
		return
	match mode:
		"title":
			if k == KEY_ESCAPE or (k == KEY_BACKSPACE and menu.step != "mp"): menu.back()      # not Backspace on the Multiplayer screen: it has a box to type in
		"paused":
			if k == KEY_P or k == KEY_ESCAPE or (_is_tut() and (k == KEY_ENTER or k == KEY_KP_ENTER)):
				if _is_guest(): _net_cmd("resume", "")      # the guest asks; its screen follows the host's
				elif not (_is_h2h() and not bool(net.get("linked", false))):      # no carrying on while the rival is away
					if tut_hold:      # the lesson's own pause: tell the bridge to carry on (what comes next, a cut to a later moment say, happens there)
						var more = JavaScriptBridge.eval("SD.tutGo() ? 1 : 0", true); slow_t = 0.0
						var j2 = JSON.parse_string(str(JavaScriptBridge.eval(_js("SD.slow()"), true)))
						if j2 is Dictionary: slow = j2
						if more != null and int(more) == 1: return      # a step that was only to read: the next card is up already, and the race stays still
						tut_hold = false
						var tw2 = slow.get("tut")
						if tw2 is Dictionary: tw2["hold"] = null
					mode = "race"; net_auto = false
					if phone and web: JavaScriptBridge.eval("PH.centre()", true)
			elif k == KEY_N and mgr: JavaScriptBridge.eval("MGR.quit()", true)
			elif k == KEY_N:
				if _is_tut() and not _is_guest():
					_tut_list(); return
				if _is_h2h():
					if _is_guest(): _net_cmd("leave", "")
					_to_mp(); return
				if web and bool(st.get("prog", false)): JavaScriptBridge.eval("SD.progQuit(false)", true)      # the save made when this event started stands
				_to_title()
			elif k == KEY_T and not mgr and not last_opts.is_empty() and not _is_guest(): _start(last_opts)
			elif k == KEY_C: cam_mode = (cam_mode + 1) % CAMS.size()
			elif k == KEY_V: look = Vector2.ZERO
		"race":
			if (k == KEY_P or k == KEY_ESCAPE) and f.size() > 3 and f[3] < 0.5:      # not once the race is over: the result is already being paid in
				if _is_guest(): _net_cmd("pause", "")
				else:
					mode = "paused"; net_auto = false; Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
			elif k == KEY_C: cam_mode = (cam_mode + 1) % CAMS.size()
			elif k == KEY_V: look = Vector2.ZERO
			elif k == KEY_X and web: JavaScriptBridge.eval("SD.press('sling')", true)
			elif k == KEY_R and web: JavaScriptBridge.eval("SD.press('call')", true)
