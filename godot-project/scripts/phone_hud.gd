extends "res://scripts/hud.gd"
## The play view on a phone held sideways: layout A of the Christmas Day mock-ups. One card top left (laps, map, energy, speed, draft), a small radar
## top right, the thumb pad (or, with tilt steering, an effort strip) bottom left, Sprint and one Change / Sling button bottom right. Everything else
## comes up only when it has something to say. Touches are read here; main.gd takes p_steer, p_thr, p_sprint and p_look each frame.

signal key(k: int)
signal phone(what: String)      # "tilt", "sens", "centre", "buzz"
const AMB := Color(1, 0.72, 0.2)
const DIMT := Color(0.76, 0.79, 0.83)
const CARD := Color(0.04, 0.05, 0.08, 0.62)
var inl := 16.0
var inr := 16.0
var inb := 14.0
var tilt_mode := "off"
var tilt_sens := 20
var tilt_msg := ""
var tilt := 99.0                # 99: no tilt, the pad steers
var p_steer := 0.0
var p_thr := 0.0
var p_sprint := false
var p_look := Vector2.ZERO
var _ids := {}                  # which finger is on what: "pad", "spr", "look", "tap"
var _knob := Vector2.ZERO
var _aim := -1.0                # the effort asked for on the strip, until the rider gets there
var _look0 := Vector2.ZERO
var _drawer := false
var _taps: Array = []           # what can be tapped on the paused screens: [rect, callable]
var _tap_at := Vector2.ZERO
var _bar_off := -99.0           # when the sling bar last went away: a late tap must not call another change
var _bar_was := false
var _buzzed := false
var _pill_r := Rect2()          # where the last message at the top was drawn, for a lesson's card to ring

func _ready() -> void:
	super()
	combo_fs = 19; edge_w = 6.0; map_panel = false; combo_y = 0.2; radar_back = 6.0; radar_ahead = 14.0; radar_fs = 9

func _process(dt: float) -> void:
	super(dt)
	_btn.visible = false
	if mode != "race":
		for k in ["pad", "spr", "look"]: _ids.erase(k)
		p_steer = 0.0; p_thr = 0.0; p_sprint = false; p_look = Vector2.ZERO; _knob = Vector2.ZERO; _aim = -1.0; _drawer = false
	elif _aim >= 0.0 and f.size() >= 32:
		var cur := _throttle()
		if cur >= 0.0:
			var want := 1.002 if _aim == 1.0 else _aim      # 100% must really be reached, not 99.6%: the lessons ask for it
			p_thr = clampf((want - cur) * 12.0, -1.0, 1.0)
			if absf(want - cur) < 0.0015 or (_aim != 1.0 and absf(want - cur) < 0.006):
				p_thr = 0.0
				if not _ids.has("pad"): _aim = -1.0
	var bar := _bar_up()
	if _bar_was and not bar: _bar_off = now
	if not bar: _buzzed = false
	elif not _buzzed and f[7] >= f[9] - f[11]:
		_buzzed = true; phone.emit("buzz")
	_bar_was = bar

func _me() -> int:
	return int(st.get("head", 32)) + int(f[4]) * int(st.get("per", 13)) if f.size() >= 32 and int(f[4]) >= 0 else -1

func _throttle() -> float:
	var k := _me()
	return f[k + 8] if k >= 0 else -1.0

func _bar_up() -> bool: return mode == "race" and f.size() >= 32 and f[6] > 0.5 and f[8] > 0.0
func _tilting() -> bool: return tilt < 90.0

# ---- where things are ----
func _vs() -> Vector2: return get_viewport_rect().size
func _pad() -> Rect2: return Rect2(inl, _vs().y - inb - 124.0, 124, 124)
func _strip() -> Rect2: return Rect2(inl, _vs().y - inb - 146.0, 64, 146)
func _spr() -> Rect2: return Rect2(_vs().x - inr - 88.0, _vs().y - inb - 88.0, 88, 88)
func _act() -> Rect2:
	var s := 88.0 if _bar_up() else 62.0
	return Rect2(_vs().x - inr - (184.0 if s > 80.0 else 160.0), _vs().y - inb - s, s, s)
func _pause_r() -> Rect2: return Rect2(_vs().x - inr - 44.0, 10, 44, 44)
func _centre_r() -> Rect2: return Rect2(_vs().x - inr - 116.0, 10, 64, 44)
func _card_r() -> Rect2: return Rect2(inl, 10, 150, 166.0 + (17.0 if bool(st.get("elim", false)) else 0.0) + (16.0 if bool(st.get("tt", false)) else 0.0))
func _has_act() -> bool:
	if _bar_up(): return true
	return not bool(st.get("solo", false)) and not bool(st.get("tt", false)) and int(f[4]) >= 0

# ---- fingers ----
func _input(e: InputEvent) -> void:
	if e is InputEventScreenTouch:
		if e.pressed: _down(e.index, e.position)
		else: _up(e.index, e.position)
	elif e is InputEventScreenDrag: _move(e.index, e.position)

func _down(i: int, p: Vector2) -> void:
	if mode == "paused":
		_ids["tap"] = i; _tap_at = p; return
	if mode != "race" or f.size() < 32: return
	if _pause_r().grow(8).has_point(p):
		key.emit(KEY_P); return
	if _tilting() and _centre_r().grow(4).has_point(p):
		phone.emit("centre"); return
	if _spr().grow(12).has_point(p) and p.x > _act().end.x + 2.0:
		_ids["spr"] = i; p_sprint = true; return
	if _has_act() and _act().grow(12).has_point(p):
		_press_act(); return
	if _drawer:
		_drawer = false; return
	if _card_r().has_point(p):
		_drawer = true; return
	var pr := _strip() if _tilting() else _pad()
	if pr.grow(22).has_point(p) and not _ids.has("pad"):
		_ids["pad"] = i; _set_pad(p); return
	if not _ids.has("look"):
		_ids["look"] = i; _look0 = p

func _press_act() -> void:
	if _bar_up():
		key.emit(KEY_X); return
	if now - _bar_off < 1.2: return                                      # the bar has only just gone: that was a late sling, not a new change
	if f[15] > 0.5 and f[23] >= 0.0 and f[23] < 20.0: return             # the change is about to happen: an early sling must not call it off
	key.emit(KEY_R)

func _set_pad(p: Vector2) -> void:
	if _tilting():
		var s := _strip()
		_aim = clampf((s.end.y - p.y) / s.size.y, 0.0, 1.0) * 1.3
		if absf(_aim - 1.0) < 0.04: _aim = 1.0                            # settles on 100%
		p_steer = 0.0; return
	_aim = -1.0
	var d := (p - _pad().get_center()) / 62.0
	if d.length() > 1.0: d = d.normalized()
	_knob = d
	p_steer = signf(d.x) if absf(d.x) > 0.35 else 0.0                     # the app's own pad: steering on or off, effort by how far
	p_thr = -(d.y - signf(d.y) * 0.25) / 0.75 if absf(d.y) > 0.25 else 0.0

func _move(i: int, p: Vector2) -> void:
	if mode != "race": return
	if _ids.get("pad", -1) == i: _set_pad(p)
	elif _ids.get("look", -1) == i:
		var vs := _vs()
		p_look = Vector2(clampf((p.x - _look0.x) / (vs.x * 0.35), -1.0, 1.0) * deg_to_rad(150), clampf(-(p.y - _look0.y) / (vs.y * 0.5) * 0.5, -0.5, 0.4))

func _up(i: int, p: Vector2) -> void:
	if _ids.get("spr", -1) == i: _ids.erase("spr"); p_sprint = false
	if _ids.get("look", -1) == i: _ids.erase("look"); p_look = Vector2.ZERO
	if _ids.get("pad", -1) == i:
		_ids.erase("pad"); _knob = Vector2.ZERO; p_steer = 0.0
		if _aim < 0.0: p_thr = 0.0
	if _ids.get("tap", -1) == i:
		_ids.erase("tap")
		if mode != "paused": return
		for t in _taps:
			if t[0].grow(3).has_point(p) and t[0].grow(3).has_point(_tap_at):
				t[1].call(); return

# ---- drawing ----
static func pw(t: String) -> String:
	return t.replace("laptops", "devices").replace("laptop", "device").replace("clicks", "taps").replace("click ", "tap ").replace("Click ", "Tap ").replace("Press P to carry on", "Tap Carry on")

func _w(t: String, s: int) -> float: return _font.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, s).x
func _mid(r: Rect2, t: String, s: int, c := Color.WHITE) -> void: _txt(Vector2(r.position.x, r.get_center().y + s * 0.36), t, s, c, HORIZONTAL_ALIGNMENT_CENTER, r.size.x)
func _bold(p: Vector2, t: String, s: int, c := Color.WHITE, al := HORIZONTAL_ALIGNMENT_LEFT, w := -1.0) -> void:
	draw_string_outline(_font, p, t, al, w, s, 1, c); draw_string(_font, p, t, al, w, s, c)

func _round(r: Rect2, c: Color, edge: Color, ew := 2.0) -> void:
	draw_circle(r.get_center(), r.size.x / 2.0, c, true, -1.0, true); draw_arc(r.get_center(), r.size.x / 2.0 - ew / 2.0, 0.0, TAU, 48, edge, ew, true)

func _pill(y: float, t: String, s: int, c: Color, bg := Color(0.04, 0.05, 0.08, 0.7), mid := -1.0) -> float:
	var W := _vs().x; var sz := s; var lim := W - 2.0 * (inl + 160.0)
	while sz > 10 and _w(t, sz) > lim: sz -= 1
	var w := _w(t, sz) + 26.0; var h := sz + 11.0; var x := (W / 2 if mid < 0.0 else mid) - w / 2
	_pill_r = Rect2(x, y, w, h); _panel(_pill_r, bg, int(h / 2)); _bold(Vector2(x, y + h / 2 + sz * 0.36), t, sz, c, HORIZONTAL_ALIGNMENT_CENTER, w)
	return y + h + 5.0

func _hbar(y: float, label: String, frac: float, c: Color, mate := -1.0, mate_c := Color.WHITE, mark := -1.0) -> void:
	var x := inl + 48.0; var w := 62.0
	_txt(Vector2(inl + 10, y + 9), label, 11, Color(0.9, 0.92, 0.95))
	_bar(Rect2(x, y + 1, w, 7), frac, c, Color(1, 1, 1, 0.2))
	if mark >= 0.0: draw_rect(Rect2(x + w * mark - 1, y - 1, 2, 11), Color.WHITE)
	if mate >= 0.0:
		draw_rect(Rect2(x, y + 10, w, 3), Color(1, 1, 1, 0.16)); draw_rect(Rect2(x, y + 10, w * clampf(mate, 0, 1), 3), mate_c)

func _draw() -> void:
	var vs := _vs(); var W := vs.x; var H := vs.y
	if mode == "title" or f.size() < 32: return
	if mode == "results":
		draw_rect(Rect2(0, 0, W, H), Color(0, 0, 0, 0.62)); return
	_roster()
	var per := int(st.get("per", 13)); var head := int(st.get("head", 32)); var pid := int(f[4]); var t := f[0]
	var tw = slow.get("tut"); var tu = st.get("tut"); var is_tt := bool(st.get("tt", false))
	# the edge of the view first, so that nothing is under it
	if pid >= 0 and mode == "race":
		var ch := f[head + pid * per + 10]; var kick := f[22]
		if kick <= 0.0 and ch >= 0.15 and t >= 0.0: _edge(Color(0.3, 0.55, 1.0), (0.2 + 0.4 * minf(1.0, ch)) * (0.72 + 0.28 * sin(now * 6.6)))
		if kick > 0.0: _streaks(Color(0.6, 0.8, 1.0), clampf(kick / 2.5, 0.0, 1.0))
		elif f[27] > 0.0 and f[28] * 3.6 >= 2.0: _streaks(Color(1.0, 0.85, 0.4), 0.6)
	_draw_card(t, head, per, pid)
	if pid >= 0: _draw_radar(Rect2(W - inr - 66, 62, 66, 112), pid, head, per)
	if mode == "paused":
		_taps = []
		if tw is Dictionary and tw.get("hold") is Dictionary: _hold_card(W, H, tw.hold)
		elif tu is Dictionary: _brief_card(W, H, tu, t)
		else: _pause_card(W, H)
		return
	_draw_controls(pid)
	if pid >= 0: _draw_chip(head + pid * per)
	# top centre: a move up the road, then a headline; each only while there is one
	var y := 10.0
	var ln = slow.get("line")
	if ln is Dictionary and str(ln.txt) != "": y = _pill(y, str(ln.txt), 13, Color.html(str(ln.col)))
	if bool(st.get("h2h", false)):
		var bt := ""
		if int(st.get("turn", 0)) > 0: bt = ("Watching team %d's run" % int(st.get("riding", 0))) if bool(st.get("watch", false)) else "Your run"
		elif t < 8.0: bt = "Head to head · you ride team %d" % int(st.get("player", 7))
		if bt != "": y = _pill(y, bt, 11, Color(0.5, 0.95, 0.65))
		if bool(net.get("lag", false)): y = _pill(y, "Link slow", 11, Color(0.07, 0.07, 0.07), Color(0.96, 0.62, 0.04, 0.9))
	if tw is Dictionary: y = _task(y, tw)
	if _toasts.size() > 0 and not _bar_up():
		var e: Dictionary = _toasts[0]
		var kc: Color = {"lap": Color(0.29, 0.87, 0.5), "crash": Color.WHITE, "counter": AMB, "attack": AMB, "sprint": Color(0.65, 0.82, 1.0)}.get(str(e.kind), Color.WHITE)
		_pill(y, str(e.text), 14, kc, Color(0.8, 0.18, 0.14, 0.9) if str(e.kind) == "crash" else Color(0.05, 0.07, 0.12, 0.82))
	if _bar_up(): _sling_bar(W, maxf(y, 44.0), is_tt)
	elif now - _flash_t < 1.6: _bold(Vector2(0, H * 0.34), _flash, 24, Color(1, 0.5, 0.45), HORIZONTAL_ALIGNMENT_CENTER, W)
	combo_y = 0.42 if tw is Dictionary else 0.2      # in a lesson the task has the top of the screen
	_draw_combo(W, H, t)
	if t < 0.0:
		_bold(Vector2(0, H * 0.42), str(int(ceil(-t))), 64, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, W)
		_pill(H * 0.42 + 10, "Situation: " + str(tu.sit) if tu is Dictionary and str(tu.get("sit", "")) != "" else "Rolling start · 80% until the line", 13, Color(0.9, 0.93, 1.0))
	if _drawer: _draw_drawer(H)

func _draw_card(t: float, head: int, per: int, pid: int) -> void:
	var r := _card_r(); var x := r.position.x; var is_tt := bool(st.get("tt", false)); var blink := fmod(now, 0.5) < 0.25
	_panel(r, CARD, 12)
	var left := ""; var right := ""; var rc := Color(0.9, 0.92, 0.95); var y := 0.0
	if is_tt:
		var tt = slow.get("tt")
		if tt is Dictionary:
			var big := str(tt.big)
			if str(tt.phase) == "windup" and pid >= 0:
				var to_line := maxf(0.0, -f[head + pid * per + 5]); big = ("%.1f laps" % (to_line / Geo.LAP)) if to_line > Geo.LAP else "%d m" % int(round(to_line))
			elif str(tt.phase) == "timed" and float(tt.t0) >= 0.0: big = "%.2f s" % (t - float(tt.t0))
			_bold(Vector2(x, 30), big, 18, Color.html(str(tt.col)), HORIZONTAL_ALIGNMENT_CENTER, r.size.x)
			_fit(Vector2(x + 6, 45), str(tt.hint).replace("PRESS X", "TAP RELEASE"), 11, Color.html(str(tt.hcol)), r.size.x - 12)
		y = 16.0
	else:
		var tu = st.get("tut"); var laps_to := f[29] / Geo.LAP
		if bool(slow.get("timed", false)): left = _fmt(float(slow.get("clock", 0.0)) - t) + " left"
		elif bool(st.get("elim", false)): left = "Lap %d" % (int(f[1]) + 1)
		elif int(st.get("minutes", 0)) > 0: left = "%d to go" % maxi(0, int(f[2]) - int(f[1]))
		else: left = "%d/%d" % [mini(int(f[1]) + 1, int(f[2])), int(f[2])]
		if tu is Dictionary and bool(tu.get("quiet", false)):
			left = "Practice"; var tw = slow.get("tut"); var bx = tw.get("box") if tw is Dictionary else null
			if bx is Dictionary: left = str(bx.get("label", "")).capitalize(); right = str(bx.get("big", "")); rc = Color.html(str(bx.get("col", "#e6e9ee")))
		else:
			if tu is Dictionary: left = "Practice"
			if f[30] > 0.5: right = "Sprint!"; rc = Color(0.3, 0.9, 0.5)
			else:
				var what := "line" if str(slow.get("spr", "")).begins_with("THE FINISH") else ("cut" if bool(st.get("elim", false)) else "sprint")
				right = ("%.1f to %s" % [laps_to, what]) if laps_to > 1.0 else "%d m to %s" % [int(round(f[29])), what]
				if laps_to <= 1.0: rc = Color(1, 0.36, 0.33) if blink else Color(1, 0.7, 0.68)
				elif laps_to <= 2.0: rc = AMB
		var sz := 13
		while sz > 9 and _w(left, sz) + _w(right, sz) > r.size.x - 26.0: sz -= 1
		_bold(Vector2(x + 10, 27), left, sz); _bold(Vector2(x + 10, 27), right, sz, rc, HORIZONTAL_ALIGNMENT_RIGHT, r.size.x - 20)
	_draw_map(Rect2(x + 2, 30 + y, r.size.x - 4, 74), t, head, per)
	y += 106.0
	var k := head + pid * per if pid >= 0 else -1; var oid := int(f[5]); var ko := head + oid * per if oid >= 0 and oid != pid else -1
	if k < 0:
		_txt(Vector2(x, y + 30), "Out of the race", 13, DIMT, HORIZONTAL_ALIGNMENT_CENTER, r.size.x); return
	var beat := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * TAU * 2.5); var fl := int(f[k + 4])
	var red := Color(0.95, 0.25, 0.2)
	if fl & 2:
		red = Color.html("#ef4444").lerp(Color.html("#fca5a5"), beat); _panel(Rect2(inl + 48, y + 16, 62, 7).grow(2.0 + 2.0 * beat), Color(0.94, 0.27, 0.27, 0.25 + 0.35 * beat), 5)
	var thr := f[k + 8]; var spr := (fl & 1) != 0 and (fl & 2) == 0
	_hbar(y, "Effort", 1.0 if spr else thr / 1.3, Color(1, 0.36, 0.3) if spr else (Color(0.35, 0.7, 1.0) if thr <= 1.005 else Color(1, 0.6, 0.2)), -1.0, Color.WHITE, 1.0 / 1.3)
	_txt(Vector2(x + 10, y + 9), "Sprint" if spr else "%d%%" % int(round(thr * 100)), 11, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, r.size.x - 20)
	_hbar(y + 15, "Red", f[k + 6], red, f[ko + 6] if ko >= 0 else -1.0, Color(0.95, 0.35, 0.3, 0.85))
	_txt(Vector2(x + 10, y + 24), "Blown" if fl & 2 else "%d%%" % int(round(f[k + 6] * 100)), 11, Color(1, 0.72, 0.7) if fl & 2 else Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, r.size.x - 20)
	_hbar(y + 30, "Tank", f[k + 7] / 100.0, Color(0.4, 0.85, 0.5), f[ko + 7] / 100.0 if ko >= 0 else -1.0, Color(0.4, 0.85, 0.5, 0.85))
	_txt(Vector2(x + 10, y + 39), "%d%%" % int(round(f[k + 7])), 11, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, r.size.x - 20)
	y += 62.0
	_bold(Vector2(x + 10, y), "%.0f" % (f[k + 2] * 3.6), 18); _txt(Vector2(x + 35, y), "km/h", 10, DIMT)
	var dr := f[k + 9]; var ds := "Leading" if fl & 4 else ("Draft %d%%" % int(round(dr * 100)) if dr > 0.03 else "In the wind")
	_bold(Vector2(x + 10, y), ds, 12, AMB if fl & 4 else (Color(0.45, 0.92, 0.55) if dr > 0.03 else Color(1, 0.63, 0.49)), HORIZONTAL_ALIGNMENT_RIGHT, r.size.x - 20)
	var el = slow.get("elim")
	if el is Dictionary and not bool(el.final) and int(el.p) > 0:
		var last := int(el.p) == int(el.n)
		_bold(Vector2(x, y + 17), "Last: move up" if last else "You are %d of %d" % [int(el.p), int(el.n)], 12, (Color(1, 0.36, 0.33) if blink else Color(1, 0.7, 0.68)) if last else (AMB if int(el.p) >= int(el.n) - 1 else Color(0.3, 0.9, 0.5)), HORIZONTAL_ALIGNMENT_CENTER, r.size.x)

func _draw_controls(pid: int) -> void:
	var pz := _pause_r(); _round(pz, Color(0.04, 0.05, 0.08, 0.5), Color(1, 1, 1, 0.5), 1.0)
	for dx in [-5.0, 2.0]: draw_rect(Rect2(pz.get_center() + Vector2(dx, -7), Vector2(3.5, 14)), Color.WHITE)
	if pid < 0: return
	if _tilting():
		var c := _centre_r(); _panel(c, Color(0.04, 0.05, 0.08, 0.6), 22); _bold(Vector2(c.position.x, 30), "Centre", 12, Color(1, 0.82, 0.48), HORIZONTAL_ALIGNMENT_CENTER, c.size.x)
		var cx := c.get_center().x      # how far the phone is tipped, under the word
		draw_line(Vector2(cx - 22, 42), Vector2(cx + 22, 42), Color(1, 1, 1, 0.45), 2.0); draw_circle(Vector2(cx + 22 * tilt, 42), 4.0, AMB, true, -1.0, true)
		var s := _strip(); var thr := maxf(0.0, _throttle())
		_panel(s, Color(0.04, 0.05, 0.08, 0.45), 16); var fh := s.size.y * clampf(thr / 1.3, 0.0, 1.0)
		_panel(Rect2(s.position.x, s.end.y - fh, s.size.x, fh), Color(0.2, 0.49, 0.84, 0.75) if thr <= 1.005 else Color(0.9, 0.5, 0.12, 0.8), 16)
		draw_rect(Rect2(s.position.x, s.end.y - s.size.y / 1.3 - 1, s.size.x, 2), Color.WHITE)
		var sb := StyleBoxFlat.new(); sb.bg_color = Color(0, 0, 0, 0); sb.set_corner_radius_all(16); sb.set_border_width_all(2); sb.border_color = Color(1, 1, 1, 0.9 if _ids.has("pad") else 0.6); draw_style_box(sb, s)
		if _aim >= 0.0: draw_rect(Rect2(s.position.x + 6, s.end.y - s.size.y * _aim / 1.3 - 1.5, s.size.x - 12, 3), AMB)
		_mid(s, "%d%%" % int(round(thr * 100)), 17); _txt(Vector2(s.position.x, s.end.y - 9), "Effort", 11, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, s.size.x)
	else:
		var p := _pad(); var o := p.get_center(); _round(p, Color(0.04, 0.05, 0.08, 0.28), Color(1, 1, 1, 0.8 if _ids.has("pad") else 0.5))
		var a := Color(1, 1, 1, 0.65)
		_txt(Vector2(p.position.x, p.position.y + 20), "+", 17, a, HORIZONTAL_ALIGNMENT_CENTER, 124); _txt(Vector2(p.position.x, p.end.y - 7), "–", 17, a, HORIZONTAL_ALIGNMENT_CENTER, 124)
		for sg in [-1.0, 1.0]: draw_polyline(PackedVector2Array([o + Vector2(sg * 47, -5), o + Vector2(sg * 52, 0), o + Vector2(sg * 47, 5)]), a, 2.0, true)
		draw_circle(o + _knob * 40.0, 22.0, Color(1, 1, 1, 0.38), true, -1.0, true); draw_arc(o + _knob * 40.0, 21.0, 0.0, TAU, 32, Color.WHITE, 2.0, true)
	var sp := _spr(); _round(sp, Color(0.92, 0.2, 0.16, 0.95) if p_sprint else Color(0.65, 0.09, 0.09, 0.74), Color.WHITE); _bold(Vector2(sp.position.x, sp.get_center().y + 5), "Sprint", 14, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, sp.size.x)
	if not _has_act(): return
	var r := _act(); var c0 := r.get_center().y
	if _bar_up():
		_round(r, Color(0.06, 0.47, 0.22, 0.95), Color(1, 0.82, 0.3), 4.0); _bold(Vector2(r.position.x, c0 + 6), "Release" if bool(st.get("tt", false)) else "Sling", 17, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, r.size.x)
	elif f[15] > 0.5:
		_round(r, Color(0.15, 0.39, 0.92, 0.95), Color.WHITE); _bold(Vector2(r.position.x, c0 - 2), "Change", 11, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, r.size.x)
		_bold(Vector2(r.position.x, c0 + 13), "%d m" % int(round(maxf(0.0, f[23]))), 13, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, r.size.x)
	else:
		_round(r, Color(0.08, 0.22, 0.55, 0.76), Color.WHITE); _bold(Vector2(r.position.x, c0 + 4), "Change", 12, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, r.size.x)

## one short-lived word beside the card: the slingshot, or boxed in (a drop-in has its own call-out)
func _draw_chip(k: int) -> void:
	var ch := f[k + 10]; var kick := f[22]; var t := ""; var c := Color.WHITE; var bg := Color(0.04, 0.05, 0.08, 0.8)
	if kick > 0.0: t = "Slingshot"; c = Color(0.6, 0.85, 1.0)
	elif ch > 0.3: t = "Slingshot ready · pull out"; bg = Color(0.07, 0.24, 0.6, 0.92).lerp(Color(0.15, 0.42, 0.95, 0.95), 0.5 + 0.5 * sin(now * 6.6))
	elif int(f[k + 4]) & 8: t = "Boxed in"; c = Color(1, 0.65, 0.35)
	elif ch > 0.04: t = "Winding up"; c = Color(0.55, 0.8, 1.0)
	if t == "": return
	var y := _card_r().end.y + 8.0; var w := _w(t, 13) + 26.0
	_panel(Rect2(inl, y, w, 26), bg, 13); _bold(Vector2(inl + 13, y + 17), t, 13, c)
	if ch > 0.04 and kick <= 0.0 and (t.begins_with("Winding") or t.begins_with("Slingshot r")): draw_rect(Rect2(inl + 13, y + 21, (w - 26) * minf(ch, 1.0), 2), c)

func _sling_bar(W: float, y: float, is_tt: bool) -> void:
	var qw := 320.0; var x := W / 2 - qw / 2
	_panel(Rect2(x - 14, y, qw + 28, 64), Color(0.04, 0.05, 0.08, 0.86), 12)
	_bold(Vector2(x, y + 20), "Tap Release as you reach the line" if is_tt else "Hand sling: tap Sling on the gold", 14, Color(1, 0.82, 0.3), HORIZONTAL_ALIGNMENT_CENTER, qw)
	var b := Rect2(x, y + 30, qw, 24); _panel(b, Color(1, 1, 1, 0.18), 5); var q := func(v: float) -> float: return x + qw * clampf(v / f[8], 0.0, 1.0)
	draw_rect(Rect2(q.call(f[9] - f[10]), b.position.y, q.call(f[9] + f[10]) - q.call(f[9] - f[10]), 24), Color(0.35, 0.8, 0.45))
	draw_rect(Rect2(q.call(f[9] - f[11]), b.position.y, q.call(f[9] + f[11]) - q.call(f[9] - f[11]), 24), Color(1, 0.82, 0.3))
	draw_rect(Rect2(q.call(f[7]) - 2.5, b.position.y - 5, 5, 34), Color.WHITE)

## the lesson's task in hand, top centre
func _task(y: float, tw: Dictionary) -> float:
	var over = tw.get("over"); var tasks: Array = tw.get("tasks", []); var k := int(tw.get("k", 0)); var W := _vs().x
	if f[0] <= 0.0: return y
	var a := ""; var b := ""; var c := Color.WHITE
	if over != null: a = "Lesson complete" if str(over) == "done" else "Not this time"; c = Color(0.4, 0.92, 0.55) if str(over) == "done" else AMB; b = str(tw.get("note", ""))
	elif k < tasks.size(): a = str(tasks[k]); b = str(tw.get("prog", ""))
	if over == null and str(tw.get("msg", "")) != "": b += (" · " if b != "" else "") + str(tw.msg)
	if a == "": return y
	var wd := minf(380.0, W - 2.0 * (inl + 160.0)); var h := _wrap_h(a, 13, wd - 24) + (_wrap_h(b, 12, wd - 24) + 3.0 if b != "" else 0.0) + 14.0
	_panel(Rect2(W / 2 - wd / 2, y, wd, h), Color(0.04, 0.05, 0.08, 0.72), 10)
	var yy := y + 6.0; yy += _para(Vector2(W / 2 - wd / 2 + 12, yy), a, 13, c, wd - 24) + 3.0
	if b != "": _para(Vector2(W / 2 - wd / 2 + 12, yy), b, 12, AMB, wd - 24)
	return y + h + 5.0

## the rider list, opened by tapping the card and closed by tapping anywhere on it
func _draw_drawer(H: float) -> void:
	var wd := inl + 416.0; draw_rect(Rect2(0, 0, wd, H), Color(0.03, 0.04, 0.065, 0.93))
	var x := inl; var hc := Color(0.67, 0.7, 0.75); var tt = slow.get("tt")
	if tt is Dictionary:
		_bold(Vector2(x, 30), "Times to beat", 15); _txt(Vector2(x, 30), "tap to close", 11, hc, HORIZONTAL_ALIGNMENT_RIGHT, 400)
		for i in tt.times.size():
			var r: Dictionary = tt.times[i]; var y: float = 62.0 + 26.0 * i
			draw_circle(Vector2(x + 7, y - 5), 5.0, Color.html(r.color)); _txt(Vector2(x + 20, y), str(r.name), 13); _txt(Vector2(x + 300, y), str(r.time), 13, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, 100)
		return
	var road: Array = slow.get("road", []); var rh := minf(26.0, (H - 62.0) / maxf(1.0, road.size()))
	_bold(Vector2(x, 26), "Order on the road, front first", 14); _txt(Vector2(x, 26), "tap to close", 11, hc, HORIZONTAL_ALIGNMENT_RIGHT, 400)
	var cols := [["No.", 18, 24, true], ["Rider", 52, 90, false], ["km/h", 140, 34, true], ["Laps", 180, 34, true], ["Pts", 218, 32, true], ["Race", 262, 40, false], ["Status", 304, 100, false]]
	for c in cols: _txt(Vector2(x + c[1], 46), c[0], 11, hc, HORIZONTAL_ALIGNMENT_RIGHT if c[3] else HORIZONTAL_ALIGNMENT_LEFT, c[2])
	for i in road.size():
		var r: Dictionary = road[i]; var y := 52.0 + rh * i; var by := y + rh / 2 + 5.0
		if r.me: _panel(Rect2(x - 4, y, 408, rh - 1), Color(0.23, 0.51, 0.96, 0.4), 4)
		draw_circle(Vector2(x + 8, by - 5), 5.0, Color.html(r.color))
		var lp := int(r.laps); var sx := "YOU" if r.me else str(r.status); var sc := Color(0.78, 0.81, 0.85)
		if r.me or sx.contains("attack") or sx.contains("move") or sx.contains("across") or sx.contains("away"): sc = AMB
		elif sx.contains("chas"): sc = Color(0.65, 0.8, 1.0)
		elif sx.contains("conceded"): sc = Color(0.4, 0.9, 0.55)
		elif sx.contains("down") or sx.contains("out") or sx.contains("blown") or sx.contains("dropped") or sx.contains("elim"): sc = Color(1, 0.6, 0.58)
		var vals := [str(int(r.num)), str(r.name).left(11), ("%.0f" % float(r.kmh)) if r.riding else "–", ("+%d" % lp) if lp > 0 else str(lp), str(int(r.pts)), _ord(int(r.rank)), sx.left(14)]
		for j in 7: _txt(Vector2(x + cols[j][1], by), vals[j], 13, sc if j == 6 else Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT if cols[j][3] else HORIZONTAL_ALIGNMENT_LEFT, cols[j][2])

# ---- paused, and the lesson cards ----
func _tap(r: Rect2, t: String, cb: Callable, primary := false) -> void:
	_panel(r, Color(0.15, 0.39, 0.92) if primary else Color(0.13, 0.165, 0.21), 10); _bold(Vector2(r.position.x, r.get_center().y + 5), t, 14, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, r.size.x); _taps.append([r, cb])

func _k(k: int) -> Callable: return func() -> void: key.emit(k)

func _pause_card(W: float, H: float) -> void:
	var h2h := bool(st.get("h2h", false)); var guest := str(net.get("mode", "")) == "guest"
	var x := inl + 164.0; var wd := minf(W - inr - 80.0 - x, 460.0); var note := ""
	if h2h: note = pw(str(net.get("status", ""))) if str(net.get("kind", "")) == "red" else "Paused for both of you. Either of you can carry on."
	elif bool(st.get("prog", false)): note = "Quitting now keeps your progress up to the start of this event."
	if tilt_msg != "": note += ("  " if note != "" else "") + tilt_msg
	var nh := _wrap_h(note, 12, wd - 32) + 8.0 if note != "" else 0.0
	var ht := 50.0 + nh + 4 * 52.0 + 8.0; var y := maxf(8.0, (H - ht) / 2)
	_panel(Rect2(x, y, wd, ht), Color(0.07, 0.085, 0.115, 0.95), 16); _bold(Vector2(x + 16, y + 32), "Paused", 21)
	if note != "": _para(Vector2(x + 16, y + 44), note, 12, DIMT, wd - 32)
	var yy := y + 48.0 + nh; var hw := (wd - 40.0) / 2; var x2 := x + 24.0 + hw
	_tap(Rect2(x + 16, yy, wd - 32, 44), "Carry on", _k(KEY_P), true); yy += 52.0
	_tap(Rect2(x + 16, yy, hw, 44), "View: " + cam_name, _k(KEY_C))
	_tap(Rect2(x2, yy, hw, 44), "Tilt: " + {"off": "off", "on": "on", "rev": "on, reversed"}.get(tilt_mode, "off"), func() -> void: phone.emit("tilt")); yy += 52.0
	_tap(Rect2(x + 16, yy, hw, 44), "Tilt sensitivity: " + {28: "low", 20: "medium", 13: "high"}.get(tilt_sens, "medium"), func() -> void: phone.emit("sens"))
	if not guest: _tap(Rect2(x2, yy, hw, 44), "Restart event", _k(KEY_T))
	yy += 52.0; _tap(Rect2(x + 16, yy, wd - 32, 44), "Leave the race" if guest else ("Quit to Multiplayer" if h2h else "Quit to main menu"), _k(KEY_N))

## text set as large as fits the room there is
func _sheet(x: float, y0: float, wd: float, room: float, parts: Array) -> void:
	var by := 15; var tot := 0.0
	while true:
		tot = 0.0
		for p in parts: tot += _wrap_h(p[0], by + p[1], wd - 32) + 5.0
		if tot <= room or by <= 10: break
		by -= 1
	var y := y0
	for p in parts: y += _para(Vector2(x + 16, y), p[0], by + p[1], p[2], wd - 32) + 5.0

func _sheet_card(W: float, H: float, y: float, parts: Array, go: String) -> Rect2:
	var x := inl + 164.0; var wd := minf(W - inr - 76.0 - x, 540.0); var need := 0.0
	for p in parts: need += _wrap_h(p[0], 15 + p[1], wd - 32) + 5.0
	var ht := minf(H - y - 8.0, need + 78.0); var r := Rect2(x, maxf(y, (H - ht) / 2), wd, ht)
	_panel(r, Color(0.07, 0.085, 0.115, 0.96), 16); _sheet(x, r.position.y + 12, wd, ht - 78.0, parts)
	var by := r.end.y - 54.0; var bw := (wd - 48.0) / 4
	_tap(Rect2(x + 16, by, bw * 2, 44), go, _k(KEY_ENTER), true); _tap(Rect2(x + 24 + bw * 2, by, bw, 44), "Restart", _k(KEY_T)); _tap(Rect2(x + 32 + bw * 3, by, bw, 44), "Leave", _k(KEY_N))
	return r

func _hold_card(W: float, H: float, hd: Dictionary) -> void:
	var stp = hd.get("step"); var stepped: bool = stp is Array and (stp as Array).size() == 2; var parts: Array = []; var point := str(hd.get("point", "")); var news := str(hd.get("news", ""))
	if stepped: parts.append(["Step %d of %d" % [int(stp[0]), int(stp[1])], -3, AMB])
	parts.append([str(hd.get("title", "")), 5, Color.WHITE])
	for p in hd.get("text", []): parts.append([str(p), -1, Color(0.86, 0.88, 0.92)])
	var i := 1
	for p in hd.get("tasks", []): parts.append(["%d.  %s" % [i, str(p)], -1, Color.WHITE]); i += 1
	var task := str(hd.get("task", ""))
	if task != "": parts.append(["Your turn: " + task, -1, AMB])
	if str(hd.get("foot", "")) != "": parts.append([str(hd.foot).replace("Enter", "Carry on").replace("ENTER", "Carry on"), -2, Color(0.65, 0.8, 1.0)])
	var top := 10.0; _pill_r = Rect2()
	if news != "": top = _pill(10.0, news, 14, AMB) + 8.0
	elif point == "top":
		var ln = slow.get("line")
		if ln is Dictionary and str(ln.txt) != "": top = _pill(10.0, str(ln.txt), 13, Color.html(str(ln.col))) + 8.0
	var card := _sheet_card(W, H, top, parts, ("Try it" if task != "" else "Next step") if stepped else "Carry on")
	var pr := _tut_rect(point, W, H)
	if point in ["news", "top"]: pr = _pill_r.grow(4.0) if _pill_r.size.x > 0.0 else Rect2()
	elif point == "chips" and " ".join(PackedStringArray(hd.get("text", []))).to_lower().contains("slingshot"): pr = Rect2(inl, _card_r().end.y + 6.0, 150, 30)      # the slingshot's message comes up under the card
	if pr.size.x <= 0.0: return
	var beat := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * TAU * 1.1); var pc := Color(1.0, 0.82, 0.3)
	draw_rect(pr.grow(2.0 + 3.0 * beat), Color(pc, 0.3), false, 5.0); draw_rect(pr, pc, false, 2.0)
	if point in ["news", "top"]: return
	var from := Vector2(card.position.x if pr.end.x < card.position.x else card.end.x, clampf(pr.get_center().y, card.position.y + 10, card.end.y - 10)); var to := Vector2(pr.end.x if pr.end.x < card.position.x else pr.position.x, pr.get_center().y)
	if pr.position.x < card.position.x: to.x = _card_r().end.x      # to the edge of the card on the left, not across its words
	draw_line(from, to, pc, 3.0, true)

func _brief_card(W: float, H: float, tu: Dictionary, t: float) -> void:
	var parts: Array = [[_tut_tag(tu).capitalize().replace(" Of ", " of "), -3, AMB], [str(tu.get("title", "")), 6, Color.WHITE]]
	for p in tu.get("text", []): parts.append([str(p), -1, Color(0.86, 0.88, 0.92)])
	var n := int(tu.get("steps", 0)); var i := 1
	parts.append(["%d short steps. Each one stops to explain, then you try it." % n if n > 0 else "What to do", -1, AMB])
	for p in tu.get("tasks", []): parts.append(["%d.  %s" % [i, str(p)], -2, Color.WHITE]); i += 1
	if str(tu.get("keys", "")) != "": parts.append([str(tu.keys), -3, DIMT])
	_sheet_card(W, H, 10.0, parts, "Start" if t < -4.9 else "Carry on")

func _tut_rect(what: String, W: float, H: float) -> Rect2:
	var x := inl
	match what:
		"effort": return Rect2(x + 4, 103, 142, 15)
		"red": return Rect2(x + 4, 118, 142, 17)
		"tank": return Rect2(x + 4, 133, 142, 17)
		"speed": return Rect2(x + 4, 151, 60, 22)
		"chips": return Rect2(x + 64, 151, 84, 22)
		"box": return Rect2(x + 2, 12, 146, 22)
		"map", "table": return Rect2(x + 2, 32, 146, 72)
		"radar": return Rect2(W - inr - 68, 60, 70, 116)
		"news", "top": return Rect2(W / 2 - 170, 6, 340, 32)
	return Rect2()
