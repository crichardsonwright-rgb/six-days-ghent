extends Control
## Everything on the play view: bars, rider list, lap counter, big-event pop-ups, the sling timing bar, title and results.

var st := {}            # static race info
var slow := {}          # table, events (a few times a second)
var f := PackedFloat32Array()
var mode := "title"     # title | race | paused | results
var web := true
var cam_name := ""
var _font: Font
var _flash_t := -99.0
var _flash := ""
var _last_qte_time := -99.0
var now := 0.0
signal pause_toggle
var net := {}           # two players: what the link says (main.gd hands it on)
var _jump := 1.0        # the jump store as drawn (eased between the five readings a second)
var _btn: Button
# headlines wait their turn, as in the app: each is held about 3 seconds, less when several are queued
var _toasts: Array = []
var _ev_n := -1
var _ev_t := -1e9
var _toast_at := -1.0

func _ready() -> void:
	_font = ThemeDB.fallback_font
	set_anchors_preset(Control.PRESET_FULL_RECT); mouse_filter = Control.MOUSE_FILTER_IGNORE
	_btn = Button.new(); _btn.text = "II"; _btn.position = Vector2(262, 16); _btn.size = Vector2(46, 46); _btn.focus_mode = Control.FOCUS_NONE
	_btn.add_theme_font_size_override("font_size", 20); _btn.tooltip_text = "Pause (P)"
	var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.04, 0.05, 0.08, 0.78); sb.set_corner_radius_all(10)
	var sh := sb.duplicate(); sh.bg_color = Color(0.2, 0.35, 0.6, 0.9)
	_btn.add_theme_stylebox_override("normal", sb); _btn.add_theme_stylebox_override("hover", sh); _btn.add_theme_stylebox_override("pressed", sh)
	_btn.pressed.connect(func() -> void: pause_toggle.emit())
	add_child(_btn)

func _process(dt: float) -> void:
	now += dt
	_btn.visible = mode == "race" or mode == "paused"; _btn.text = ">" if mode == "paused" else "II"
	if slow.has("lastQte") and slow.lastQte != null and float(slow.lastQte.time) != _last_qte_time:
		_last_qte_time = float(slow.lastQte.time)
		if mode == "race" and str(slow.lastQte.quality) == "missed": _flash = "MISSED" if bool(st.get("tt", false)) else "MISSED CHANGE"; _flash_t = now
	_headlines()
	queue_redraw()

func _headlines() -> void:
	if f.size() < 16: return
	var t := f[0]
	if t < _ev_t - 0.5: _toasts = []; _ev_n = -1; _toast_at = -1.0       # a new race
	_ev_t = t
	for e in slow.get("events", []):
		if not e.has("i"): continue
		var i := int(e.i)
		if i > _ev_n:
			_ev_n = i
			if t - float(e.t) < 6.0: _toasts.append(e)
		else:
			for k in _toasts.size():
				if int(_toasts[k].i) == i: _toasts[k] = e      # a headline that grew (two crashes at once)
	if mode != "race": return
	if _toasts.size() > 0 and _toast_at < 0.0: _toast_at = now
	var hold := 1.7 if _toasts.size() > 2 else 3.2
	if _toasts.size() > 0 and now - _toast_at > hold:
		_toasts.pop_front(); _toast_at = now if _toasts.size() > 0 else -1.0

func _fmt(sec: float) -> String:
	var v := int(maxf(sec, 0.0))
	return "%d:%02d" % [v / 60, v % 60]

func _ord(n: int) -> String:
	return str(n) + ("st" if n == 1 else ("nd" if n == 2 else ("rd" if n == 3 else "th")))

func _txt(p: Vector2, t: String, size: int, c := Color.WHITE, al := HORIZONTAL_ALIGNMENT_LEFT, w := -1.0) -> void:
	draw_string(_font, p, t, al, w, size, c)

func _panel(r: Rect2, c := Color(0.04, 0.05, 0.08, 0.72), rad := 10) -> void:
	var sb := StyleBoxFlat.new(); sb.bg_color = c; sb.set_corner_radius_all(rad)
	draw_style_box(sb, r)

func _bar(r: Rect2, frac: float, c: Color, back := Color(1, 1, 1, 0.12)) -> void:
	_panel(r, back, 5)
	if frac > 0.005: _panel(Rect2(r.position, Vector2(r.size.x * clampf(frac, 0, 1), r.size.y)), c, 5)

func _vbar(r: Rect2, frac: float, c: Color, label: String, mark: float) -> void:
	_panel(r, Color(1, 1, 1, 0.13), 5)
	var fr := clampf(frac, 0.0, 1.0)
	if fr > 0.01: _panel(Rect2(r.position.x, r.position.y + r.size.y * (1.0 - fr), r.size.x, r.size.y * fr), c, 5)
	if mark >= 0.0: draw_rect(Rect2(r.position.x - 4, r.position.y + r.size.y * (1.0 - mark) - 1, r.size.x + 8, 2), Color(1, 1, 1, 0.85))
	if label != "": _txt(Vector2(r.position.x - 12, r.end.y + 18), label, 11, Color(0.65, 0.7, 0.8), HORIZONTAL_ALIGNMENT_CENTER, r.size.x + 24)

## one status chip with a small drawn icon; returns the y for the next chip up
func _chip(y: float, icon: String, text: String, c: Color, fill := -1.0) -> float:
	var x := 200.0; var w := _font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 15).x + 58
	_panel(Rect2(x, y, w, 34), Color(0.04, 0.05, 0.08, 0.78), 17)
	if fill >= 0.0:
		_panel(Rect2(x + 40, y + 27, w - 58, 4), Color(1, 1, 1, 0.18), 2); _panel(Rect2(x + 40, y + 27, (w - 58) * fill, 4), c, 2)
	var o := Vector2(x + 22, y + 17)
	match icon:
		"wind":
			for i in 3: draw_line(o + Vector2(-10, -7 + i * 7), o + Vector2(10 - i * 5, -7 + i * 7), c, 2.5, true)
		"draft":
			for i in 2: draw_polyline(PackedVector2Array([o + Vector2(-9 + i * 9, -8), o + Vector2(-1 + i * 9, 0), o + Vector2(-9 + i * 9, 8)]), c, 2.5, true)
		"lead":
			draw_colored_polygon(PackedVector2Array([o + Vector2(0, -10), o + Vector2(10, 8), o + Vector2(0, 3), o + Vector2(-10, 8)]), c)
		"sprint":
			draw_colored_polygon(PackedVector2Array([o + Vector2(3, -11), o + Vector2(-7, 2), o + Vector2(-1, 2), o + Vector2(-4, 11), o + Vector2(7, -3), o + Vector2(1, -3)]), c)
		"sling":
			draw_arc(o + Vector2(-2, 0), 9.0, -1.2, 1.2, 10, c, 2.5, true); draw_line(o + Vector2(-9, 0), o + Vector2(9, 0), c, 2.5, true)
			draw_colored_polygon(PackedVector2Array([o + Vector2(12, 0), o + Vector2(5, -5), o + Vector2(5, 5)]), c)
		"dive":
			draw_line(o + Vector2(-9, -8), o + Vector2(4, 5), c, 3.0, true); draw_colored_polygon(PackedVector2Array([o + Vector2(9, 10), o + Vector2(-1, 7), o + Vector2(7, -1)]), c)
		"blown":
			draw_line(o + Vector2(-8, -8), o + Vector2(8, 8), c, 3.5, true); draw_line(o + Vector2(8, -8), o + Vector2(-8, 8), c, 3.5, true)
		"change":
			draw_arc(o, 8.5, 0.6, PI + 0.3, 12, c, 2.5, true); draw_arc(o, 8.5, PI + 0.9, TAU + 0.0, 12, c, 2.5, true)
			draw_colored_polygon(PackedVector2Array([o + Vector2(-12, -5), o + Vector2(-4, -5), o + Vector2(-8, 2)]), c); draw_colored_polygon(PackedVector2Array([o + Vector2(12, 5), o + Vector2(4, 5), o + Vector2(8, -2)]), c)
	_txt(Vector2(x + 42, y + 23), text, 15, c)
	return y - 40.0

var _rt: Array = []
var _rt_for: Dictionary = {}
func _roster() -> void:
	if _rt_for == st and _rt.size() > 0: return
	_rt = []; _rt_for = st
	for tm in st.get("teams", []):
		for rd in tm.riders: _rt.append({"num": int(tm.num), "color": Color.html(tm.color), "me": bool(tm.isPlayer), "name": str(rd.name), "type": str(rd.type)})

func _name(id: int) -> String:
	return _rt[id].name if id >= 0 and id < _rt.size() else ""

## S or R in a small box: sprinter or roller
func _badge(p: Vector2, id: int) -> void:
	if id < 0 or id >= _rt.size(): return
	var sprinter: bool = _rt[id].type == "S"
	_panel(Rect2(p, Vector2(20, 20)), Color(0.95, 0.6, 0.15) if sprinter else Color(0.3, 0.6, 0.95), 5)
	_txt(p + Vector2(0, 15), "S" if sprinter else "R", 13, Color(0.05, 0.05, 0.08), HORIZONTAL_ALIGNMENT_CENTER, 20)

## the track from above: a dot for every rider racing. Dots pulse when a headline is about them, and get a pulsing red ring once they are over half-way to a lap.
func _draw_map(r: Rect2, t: float, head: int, per: int) -> void:
	_panel(r)
	var sc := (r.size.x - 20.0) / (2.0 * (Geo.A + Geo.R_BEND + Geo.W))
	var c := r.get_center()
	var mid := PackedVector2Array()
	for i in 84: mid.append(c + Geo.plan(i * Geo.LAP / 83.0 if i < 83 else 0.0, Geo.R_BEND + Geo.W * 0.5) * sc)
	draw_polyline(mid, Color(0.78, 0.6, 0.38, 0.9), Geo.W * sc, true)
	draw_line(c + Geo.plan(0.0, Geo.R_BEND) * sc, c + Geo.plan(0.0, Geo.R_BEND + Geo.W) * sc, Color.WHITE, 2.0)
	var hot: Array = []
	if _toasts.size() > 0 and mode == "race": hot = _toasts[0].get("teams", [])
	else:
		var evs: Array = slow.get("events", [])
		if evs.size() > 0 and mode != "race":
			var e: Dictionary = evs[evs.size() - 1]
			if t - float(e.t) >= 0.0 and t - float(e.t) < 4.5: hot = e.get("teams", [])
	var beat := absf(sin(now * 7.0))
	var mine := -1
	for i in _rt.size():
		var k := head + i * per
		if k + per > f.size() or int(f[k + 3]) != 1: continue
		if _rt[i].me: mine = i; continue
		_dot(c + Geo.plan(f[k], Geo.R_BEND + f[k + 1] * Geo.W) * sc, _rt[i], f[k + 12], hot, beat)
	if mine >= 0:
		var k2 := head + mine * per
		_dot(c + Geo.plan(f[k2], Geo.R_BEND + f[k2 + 1] * Geo.W) * sc, _rt[mine], f[k2 + 12], hot, beat)

## the few metres round you, from above: who is where, the slipstream behind each rider, and whether you are boxed in
func _draw_radar(r: Rect2, pid: int, head: int, per: int) -> void:
	var back := 10.0; var ahead := 22.0; var pad := 8.0
	var py := r.size.y / (back + ahead); var px := r.size.x - 2.0 * pad
	var km := head + pid * per
	if km + per > f.size(): return
	var ms := f[km]; var x0 := r.position.x + pad
	_panel(r, Color(0.04, 0.05, 0.08, 0.78))
	var wood := Rect2(x0, r.position.y + 6, px, r.size.y - 12)
	draw_rect(wood, Color(0.69, 0.54, 0.35, 0.92))
	var y_of := func(d: float) -> float: return clampf(r.end.y - 6 - (d + back) * py, wood.position.y, wood.end.y)
	var d := -back
	while d < ahead:
		var sm := fposmod(ms + d, Geo.LAP)
		if Geo.bendness(sm) > 0.5: draw_rect(Rect2(x0, y_of.call(d + 1.0), px, py + 0.5), Color(0.16, 0.08, 0.0, 0.16))
		d += 1.0
	for ln in [[0.17, Color(0.75, 0.22, 0.17)], [0.45, Color(0.15, 0.39, 0.92)], [0.72, Color(1, 1, 1, 0.6)]]:
		draw_dashed_line(Vector2(x0 + ln[0] * px, wood.position.y), Vector2(x0 + ln[0] * px, wood.end.y), ln[1], 1.0, 5.0)
	var dl := fposmod(-ms, Geo.LAP); if dl > Geo.LAP / 2.0: dl -= Geo.LAP
	if dl > -back and dl < ahead: draw_line(Vector2(x0, y_of.call(dl)), Vector2(x0 + px, y_of.call(dl)), Color.WHITE, 3.0)
	var rel := func(i: int) -> float:
		var dd := fposmod(f[head + i * per] - ms, Geo.LAP)
		return dd - Geo.LAP if dd > Geo.LAP / 2.0 else dd
	# slipstream plumes: 9 m long, widening, strongest at the wheel
	for i in _rt.size():
		var k := head + i * per
		if k + per > f.size() or int(f[k + 3]) != 1: continue
		var dd: float = rel.call(i)
		if dd < -back - 2.0 or dd > ahead + 12.0: continue
		var x := x0 + f[k + 1] * px; var hw := 0.6 / Geo.W * px
		var ya: float = y_of.call(dd - 0.9); var yb: float = y_of.call(dd - 9.9)
		if yb - ya < 2.0: continue
		draw_polygon(PackedVector2Array([Vector2(x - hw * 0.45, ya), Vector2(x + hw * 0.45, ya), Vector2(x + hw, yb), Vector2(x - hw, yb)]), PackedColorArray([Color(1, 1, 1, 0.5), Color(1, 1, 1, 0.5), Color(1, 1, 1, 0.0), Color(1, 1, 1, 0.0)]))
	var bw := maxf(9.0, 0.55 / Geo.W * px); var bl := 1.8 * py
	for i in _rt.size():
		var k := head + i * per
		if k + per > f.size(): continue
		var role := int(f[k + 3])
		if role > 1: continue
		var dd: float = rel.call(i)
		if dd < -back + 0.9 or dd > ahead - 0.9: continue
		var box := Rect2(x0 + f[k + 1] * px - bw / 2, r.end.y - 6 - (dd + back) * py - bl / 2, bw, bl)
		var col: Color = _rt[i].color
		if role == 1:
			draw_rect(box, col)
			if i == pid:
				var fl := int(f[k + 4])
				var oc := Color(0.15, 0.39, 0.92) if f[22] > 0.0 else (Color(1, 0.2, 0.15) if fl & 8 else (Color(0.1, 0.6, 0.25) if f[k + 9] >= 0.08 else Color(0.85, 0.45, 0.05)))
				draw_rect(box.grow(2.5), oc, false, 3.0)
			else: draw_rect(box, Color(0, 0, 0, 0.6), false, 1.0)
		else:
			draw_rect(box, Color(0, 0, 0, 0.25)); draw_rect(box, col, false, 1.5)
		_txt(Vector2(box.position.x - 6, box.get_center().y + 4), str(_rt[i].num), 10, Color(0.05, 0.05, 0.05) if role == 1 and col.get_luminance() > 0.35 else Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, bw + 12)

func _dot(p: Vector2, who: Dictionary, prog: float, hot: Array, beat: float) -> void:
	var rad := 5.5 if who.me else 4.0
	var is_hot := hot.has(float(who.num)) or hot.has(who.num)
	if is_hot:
		rad += 2.5 * beat
		draw_arc(p, rad + 3.0 + 4.0 * beat, 0.0, TAU, 20, Color(who.color, 0.9 - 0.7 * beat), 2.0, true)
	if prog > 0.5: draw_arc(p, rad + 2.5 + 2.0 * beat, 0.0, TAU, 20, Color(1.0, 0.15, 0.1, 0.55 + 0.45 * beat), 2.5, true)
	draw_circle(p, rad + 1.2, Color(0.02, 0.02, 0.04) if not who.me else Color(0.1, 0.35, 0.95))
	draw_circle(p, rad, who.color)

func _edge(c: Color, alpha: float) -> void:
	var vs := get_viewport_rect().size
	for i in 9:
		var w := 16.0; var k := 1.0 - i / 9.0
		draw_rect(Rect2(i * w + w * 0.5, i * w + w * 0.5, vs.x - (2 * i + 1) * w, vs.y - (2 * i + 1) * w), Color(c, alpha * k * k), false, w)

func _streaks(c: Color, strength: float) -> void:
	var vs := get_viewport_rect().size; var ctr := vs * Vector2(0.5, 0.45)
	for i in 36:
		var a := i * TAU / 36.0 + sin(i * 12.9898) * 0.08
		var ph := fposmod(now * (2.2 + 0.9 * sin(i * 3.7)) + i * 0.37, 1.0)
		var d := Vector2(cos(a), sin(a)); var far := vs.length() * 0.62
		draw_line(ctr + d * far * (0.55 + 0.45 * ph), ctr + d * far * (0.55 + 0.45 * ph + 0.10), Color(c, 0.5 * strength * (1.0 - ph * 0.5)), 2.5, true)

## call-outs in the style of a fighting game: "SLIPSTREAM +4  +  PERFECT SLING +4  +  DROP IN +6", with a combo total
func _draw_combo(W: float, H: float, t: float) -> void:
	var cb: Dictionary = slow.get("combo", {})
	var its: Array = cb.get("items", [])
	if its.size() == 0 or mode != "race": return
	var last := float(cb.get("lastT", -99.0))
	if t - last > 3.2 or t < last: return
	var parts: Array[String] = []; var total := 0.0; var newest := -1e9
	for it in its:
		var v = it.get("v")
		parts.append(str(it.k) + ("" if v == null else (" +%d" % int(round(v)) if float(v) >= 0.0 else " -%d" % int(round(-float(v))))))
		if v != null: total += float(v)
		newest = maxf(newest, float(it.at))
	var fs := 34; var sep := "  +  "
	var width := func(sz: int) -> float:
		var w := 0.0
		for i in parts.size(): w += _font.get_string_size(parts[i], HORIZONTAL_ALIGNMENT_LEFT, -1, sz).x + (_font.get_string_size(sep, HORIZONTAL_ALIGNMENT_LEFT, -1, sz).x if i > 0 else 0.0)
		return w
	while width.call(fs) > W * 0.6 and fs > 16: fs -= 2
	var wd: float = width.call(fs)
	var combo := its.size() > 1 and not bool(cb.get("broken", false))
	var pop := 1.0 + 0.35 * maxf(0.0, 1.0 - (t - newest) / 0.22); var fade := clampf((3.2 - (t - last)) / 0.5, 0.0, 1.0)
	var ctr := Vector2(W / 2, H * 0.27)
	draw_set_transform(ctr, 0.0, Vector2(pop, pop))
	_panel(Rect2(-wd / 2 - 22, -fs - 8, wd + 44, (fs + 52) if combo else (fs + 26)), Color(0.03, 0.04, 0.07, 0.76 * fade), 12)
	var x := -wd / 2
	for i in parts.size():
		if i > 0:
			_txt(Vector2(x, 0), sep, fs, Color(0.9, 0.92, 0.95, fade)); x += _font.get_string_size(sep, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		var col := Color.html(str(its[i].col)); col.a = fade
		_txt(Vector2(x + 2, 2), parts[i], fs, Color(0, 0, 0, 0.5 * fade)); _txt(Vector2(x, 0), parts[i], fs, col)
		x += _font.get_string_size(parts[i], HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
	if combo: _txt(Vector2(-wd / 2, 30), "COMBO x%d   ·   %s%d km/h" % [its.size(), "+" if total >= 0.0 else "-", int(round(absf(total)))], 18, Color(0.99, 0.88, 0.28, fade), HORIZONTAL_ALIGNMENT_CENTER, wd)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func _draw() -> void:
	var vs := get_viewport_rect().size; var W := vs.x; var H := vs.y
	if mode == "title": return
	if f.size() < 16: return
	var per := int(st.get("per", 13)); var head := int(st.get("head", 32))
	_roster()
	var pid := int(f[4]); var oid := int(f[5])
	var solo := bool(st.get("solo", false))
	var table: Array = slow.get("table", [])
	var t := f[0]
	if mode == "results":
		if slow.get("tut") is Dictionary: _draw_tut_result(W, H, slow.tut)
		else: _draw_results(W, H)
		return
	# ---- lap counter (compact), the next sprint, then the track map, top left
	var timed := bool(slow.get("timed", false))
	var el = slow.get("elim")
	var ex := 26.0 if bool(st.get("elim", false)) else 0.0
	var blink := fmod(now, 0.5) < 0.25
	var tt = slow.get("tt")
	var is_tt := bool(st.get("tt", false))
	if is_tt:
		# a time trial: no laps or sprints to count. One panel in their place, in the app's words (ttText): what stage you are at, the figure that matters, and what to do
		_panel(Rect2(18, 16, 236, 134))
		_txt(Vector2(30, 37), str(st.get("event", "")).to_upper() + ("" if bool(st.get("crashes", true)) else "  ·  crashes off"), 12, Color(1, 0.82, 0.3))
		if tt is Dictionary:
			var big := str(tt.big); var ph := str(tt.phase)
			if ph == "windup" and pid >= 0 and head + pid * per + per <= f.size():
				var to_line := maxf(0.0, -f[head + pid * per + 5])      # the pacer's front wheel to the start line
				big = ("%.1f LAPS" % (to_line / Geo.LAP)) if to_line > Geo.LAP else "%d m" % int(round(to_line))
			elif ph == "timed" and float(tt.t0) >= 0.0: big = "%.2f s" % (t - float(tt.t0))
			_fit(Vector2(22, 60), str(tt.head), 12, Color(0.67, 0.7, 0.75), 228)
			_txt(Vector2(18, 102), big, 34, Color.html(str(tt.col)), HORIZONTAL_ALIGNMENT_CENTER, 236)
			_fit(Vector2(22, 134), str(tt.hint), 13, Color.html(str(tt.hcol)), 228)
	else:
		_panel(Rect2(18, 16, 236, 58))
		var tu = st.get("tut")
		var lap_txt := "LAP %d/%d" % [mini(int(f[1]) + 1, int(f[2])), int(f[2])]
		if timed: lap_txt = "LAP %d" % (int(f[1]) + 1)
		elif bool(st.get("elim", false)): lap_txt = "LAP %d" % (int(f[1]) + 1)       # an elimination has no set length
		elif int(st.get("minutes", 0)) > 0: lap_txt = "%d TO GO" % maxi(0, int(f[2]) - int(f[1]))
		if tu is Dictionary: lap_txt = "PRACTICE"      # a lesson: the race's own lap count means nothing here
		_txt(Vector2(30, 42), lap_txt, 24)
		_txt(Vector2(150, 40), (_fmt(float(slow.get("clock", 0.0)) - t) + " left") if timed else _fmt(t), 15, Color(0.8, 0.85, 0.95), HORIZONTAL_ALIGNMENT_RIGHT, 92)
		_txt(Vector2(30, 64), _tut_tag(tu) if tu is Dictionary else str(st.get("event", "Madison")).to_upper() + ("" if bool(st.get("crashes", true)) else "  ·  crashes off"), 12, Color(1, 0.82, 0.3))
		# the next sprint: what it is, and how far away. Amber inside two laps, flashing red inside one, green while it is on
		# eliminations: one more line in the box, for where you are on the road; everything under it moves down to make room
		_panel(Rect2(18, 80, 236, 70 + ex))
		if t < 0.0:
			_txt(Vector2(18, 99), "ROLLING START · 80% to the line", 12, Color(0.67, 0.7, 0.75), HORIZONTAL_ALIGNMENT_CENTER, 236)
			_txt(Vector2(18, 138), str(int(ceil(-t))), 34, Color(0.96, 0.62, 0.04), HORIZONTAL_ALIGNMENT_CENTER, 236)
		elif tu is Dictionary and bool(tu.get("quiet", false)):
			# a scripted lesson has no sprint coming: the box shows the one figure the lesson is about (a gap, a count, a window)
			var tw3 = slow.get("tut"); var bx = tw3.get("box") if tw3 is Dictionary else null
			if bx is Dictionary:
				_txt(Vector2(18, 99), str(bx.get("label", "")), 12, Color(0.67, 0.7, 0.75), HORIZONTAL_ALIGNMENT_CENTER, 236)
				_txt(Vector2(18, 138), str(bx.get("big", "")), 34, Color.html(str(bx.get("col", "#e6e9ee"))), HORIZONTAL_ALIGNMENT_CENTER, 236)
		else:
			var laps_to := f[29] / Geo.LAP if f.size() >= 32 else 0.0
			var live := f.size() >= 32 and f[30] > 0.5
			_txt(Vector2(18, 99), str(slow.get("spr", "")), 12, Color(0.67, 0.7, 0.75), HORIZONTAL_ALIGNMENT_CENTER, 236)
			var big := "SPRINT!" if live else (("%.1f LAPS" % laps_to) if laps_to > 1.0 else "%d m" % int(round(f[29])))
			var bc := Color(0.13, 0.77, 0.37) if live else ((Color(0.94, 0.27, 0.27) if blink else Color(0.99, 0.65, 0.65)) if laps_to <= 1.0 else (Color(0.96, 0.62, 0.04) if laps_to <= 2.0 else Color(0.9, 0.91, 0.93)))
			_txt(Vector2(18, 138), big, 34, bc, HORIZONTAL_ALIGNMENT_CENTER, 236)
			if el is Dictionary and mode == "race" and not bool(el.final) and int(el.p) > 0:
				var ep := int(el.p); var en := int(el.n); var last := ep == en
				var ec := (Color(0.94, 0.27, 0.27) if blink else Color(0.99, 0.65, 0.65)) if last else (Color(0.96, 0.62, 0.04) if ep >= en - 1 else Color(0.13, 0.77, 0.37))
				_txt(Vector2(18, 166), "YOU ARE LAST — MOVE UP" if last else "you are %d of %d" % [ep, en], 15, ec, HORIZONTAL_ALIGNMENT_CENTER, 236)
	_draw_map(Rect2(18, 156 + ex, 236, 128), t, head, per)
	var rad_h := clampf(H - 382.0 - 292.0 - 10.0 - ex, 150.0, 300.0)
	if pid >= 0: _draw_radar(Rect2(18, 292 + ex, 124, rad_h), pid, head, per)
	# ---- a tutorial lesson: the tasks, under the list on the right
	if slow.get("tut") is Dictionary and mode == "race":
		var n_rows: int = (slow.get("tt").times.size() if slow.get("tt") is Dictionary else (slow.get("road", []) as Array).size())
		_draw_tut(W, 16.0 + (34.0 if slow.get("tt") is Dictionary else 50.0) + 25.0 * n_rows + 12.0, slow.tut)
	# ---- the race in one line, top centre: where you are, how far in, and any move up the road
	var ln = slow.get("line")
	if ln is Dictionary and mode == "race":
		var lt := str(ln.txt)
		var lw := maxf(_font.get_string_size(str(ln.pos), HORIZONTAL_ALIGNMENT_LEFT, -1, 17).x, _font.get_string_size(lt, HORIZONTAL_ALIGNMENT_LEFT, -1, 17).x) + 40.0
		_panel(Rect2(W / 2 - lw / 2, 16, lw, 60 if lt != "" else 34), Color(0.04, 0.05, 0.08, 0.72), 12)
		_txt(Vector2(W / 2 - lw / 2, 39), str(ln.pos), 17, Color(0.78, 0.81, 0.85), HORIZONTAL_ALIGNMENT_CENTER, lw)
		if lt != "": _txt(Vector2(W / 2 - lw / 2, 64), lt, 17, Color.html(str(ln.col)), HORIZONTAL_ALIGNMENT_CENTER, lw)
		# two players: which team is yours (the app's banner under the top line)
		if bool(st.get("h2h", false)):
			var bt := "HEAD TO HEAD · you ride team %d" % int(st.get("player", 7))
			if int(st.get("turn", 0)) > 0:      # a time trial: you take turns
				if bool(st.get("watch", false)): bt = "HEAD TO HEAD · watching team %d's run · %s" % [int(st.get("riding", 0)), "you ride next" if int(st.turn) == 1 else "you have ridden"]
				else: bt = "HEAD TO HEAD · your run (team %d) · %s" % [int(st.get("own", 7)), "your rival rides next" if int(st.turn) == 1 else "your rival has ridden"]
			var bw := _font.get_string_size(bt, HORIZONTAL_ALIGNMENT_LEFT, -1, 13).x + 24.0; var by := 82.0 if lt != "" else 56.0
			_panel(Rect2(W / 2 - bw / 2, by, bw, 22), Color(0.13, 0.77, 0.37, 0.85), 6)
			_txt(Vector2(W / 2 - bw / 2, by + 16), bt, 13, Color(0.07, 0.07, 0.07), HORIZONTAL_ALIGNMENT_CENTER, bw)
			# nothing heard from the other laptop for a second: say so, so a stutter is not a mystery
			if bool(net.get("lag", false)):
				var lg := "LINK SLOW · waiting for the host" if str(net.get("mode", "")) == "guest" else "LINK SLOW · your rival's rider is holding its line"
				var lw2 := _font.get_string_size(lg, HORIZONTAL_ALIGNMENT_LEFT, -1, 13).x + 24.0
				_panel(Rect2(W / 2 - lw2 / 2, by + 26, lw2, 22), Color(0.96, 0.62, 0.04, 0.9), 6)
				_txt(Vector2(W / 2 - lw2 / 2, by + 42), lg, 13, Color(0.07, 0.07, 0.07), HORIZONTAL_ALIGNMENT_CENTER, lw2)
	# ---- who is where, right: the order on the road, with each team's rank and what it is doing
	var road: Array = slow.get("road", [])
	if is_tt:
		# a time trial: nobody else is on the track, so the list is the times to beat (the app's drawTT)
		var times: Array = tt.times if tt is Dictionary else []
		var x := W - 438.0; var y := 16.0; var rh := 25.0; var hc := Color(0.55, 0.59, 0.65)
		_panel(Rect2(x, y, 420, 34 + rh * times.size()))
		_txt(Vector2(x + 12, y + 22), "TIMES TO BEAT", 12, hc)
		for i in times.size():
			var r: Dictionary = times[i]; var yy := y + 30 + rh * i
			draw_circle(Vector2(x + 20, yy + 12), 6.5, Color.html(r.color)); draw_arc(Vector2(x + 20, yy + 12), 6.5, 0.0, TAU, 16, Color(0, 0, 0, 0.5), 1.0, true)
			_txt(Vector2(x + 34, yy + 18), str(r.name), 15, Color(0.9, 0.91, 0.93))
			_txt(Vector2(x + 328, yy + 18), str(r.time), 15, Color(0.9, 0.91, 0.93), HORIZONTAL_ALIGNMENT_RIGHT, 80)
	elif road.size() > 0:
		var x := W - 438.0; var y := 16.0; var rh := 25.0; var hc := Color(0.55, 0.59, 0.65)
		_panel(Rect2(x, y, 420, 50 + rh * road.size()))
		# two heading lines: what the order of the rows means, then a heading for each column (NO. is the number on the rider's back, RACE the standing in the race)
		_txt(Vector2(x + 12, y + 18), "ORDER ON THE ROAD · front first", 12, Color(0.78, 0.81, 0.85)); _txt(Vector2(x + 208, y + 18), "RACE = standing", 12, hc, HORIZONTAL_ALIGNMENT_RIGHT, 200)
		_txt(Vector2(x + 22, y + 38), "NO.", 12, hc, HORIZONTAL_ALIGNMENT_RIGHT, 28); _txt(Vector2(x + 56, y + 38), "RIDER", 12, hc); _txt(Vector2(x + 142, y + 38), "KM/H", 12, hc, HORIZONTAL_ALIGNMENT_RIGHT, 40)
		_txt(Vector2(x + 186, y + 38), "LAPS", 12, hc, HORIZONTAL_ALIGNMENT_RIGHT, 40); _txt(Vector2(x + 226, y + 38), "PTS", 12, hc, HORIZONTAL_ALIGNMENT_RIGHT, 36); _txt(Vector2(x + 274, y + 38), "RACE", 12, hc); _txt(Vector2(x + 312, y + 38), "STATUS", 12, hc)
		for i in road.size():
			var r: Dictionary = road[i]; var yy := y + 46 + rh * i
			if r.me: _panel(Rect2(x + 4, yy, 412, rh - 2), Color(0.23, 0.51, 0.96, 0.3), 5)
			var riding := bool(r.riding)
			draw_circle(Vector2(x + 20, yy + 12), 6.5, Color.html(r.color)); draw_arc(Vector2(x + 20, yy + 12), 6.5, 0.0, TAU, 16, Color(0, 0, 0, 0.5), 1.0, true)
			_txt(Vector2(x + 22, yy + 18), str(int(r.get("num", 0))), 15, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, 28)
			_txt(Vector2(x + 56, yy + 18), str(r.name).left(11), 15, Color(0.9, 0.91, 0.93) if riding else hc, HORIZONTAL_ALIGNMENT_LEFT, 104)
			_txt(Vector2(x + 142, yy + 18), ("%.0f" % float(r.kmh)) if riding else "–", 15, Color(0.78, 0.81, 0.85), HORIZONTAL_ALIGNMENT_RIGHT, 40)
			var lp := int(r.laps)
			_txt(Vector2(x + 186, yy + 18), ("+%d" % lp) if lp > 0 else str(lp), 15, Color(0.29, 0.87, 0.5) if lp > 0 else (Color(0.97, 0.44, 0.44) if lp < 0 else Color(0.78, 0.81, 0.85)), HORIZONTAL_ALIGNMENT_RIGHT, 40)
			_txt(Vector2(x + 226, yy + 18), str(int(r.pts)), 15, Color(0.9, 0.91, 0.93), HORIZONTAL_ALIGNMENT_RIGHT, 36)
			_txt(Vector2(x + 274, yy + 18), _ord(int(r.rank)), 13, hc)
			var sx := str(r.status); var sc := hc
			if sx.contains("attack") or sx.contains("move") or sx.contains("across") or sx.contains("away"): sc = Color(0.98, 0.75, 0.14)
			elif sx.contains("conceded"): sc = Color(0.29, 0.87, 0.5)
			elif sx.contains("chasing"): sc = Color(0.58, 0.77, 0.99)
			elif sx.contains("down") or sx.contains("out") or sx.contains("blown") or sx.contains("dropped") or sx.contains("elim"): sc = Color(0.97, 0.44, 0.44)
			_txt(Vector2(x + 312, yy + 18), "YOU" if r.me else sx.left(13), 13, Color(1, 0.82, 0.3) if r.me else sc)
	# ---- my rider: upright bars down the left edge, status chips beside them; the middle of the screen stays clear
	if pid >= 0 and pid * per + head + per <= f.size():
		var k := head + pid * per
		var v := f[k + 2]; var fl := int(f[k + 4]); var eff := f[k + 6]; var res := f[k + 7]; var thr := f[k + 8]; var dr := f[k + 9]; var maxr := f[k + 11]
		var bh := 230.0; var bx := 30.0; var by := H - 118.0 - bh
		_panel(Rect2(14, by - 34, 172, bh + 138))
		_vbar(Rect2(bx, by, 26, bh), thr / 1.3, Color(0.35, 0.7, 1.0) if thr <= 1.0 else Color(1, 0.6, 0.2), "EFF", 1.0 / 1.3)
		_txt(Vector2(bx - 12, by - 12), "%d%%" % int(round(thr * 100)), 14, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, 50)
		# blown: the red bar throbs between the app's two reds (#ef4444 and #fca5a5, which the app blinks every 200 ms) inside a pulsing red halo, and says so
		var beat := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * TAU * 2.5)
		var red := Color(0.95, 0.25, 0.2)
		if fl & 2:
			red = Color.html("#ef4444").lerp(Color.html("#fca5a5"), beat)
			_panel(Rect2(bx + 42, by, 26, bh).grow(3.0 + 3.0 * beat), Color(0.94, 0.27, 0.27, 0.2 + 0.35 * beat), 8)
		_vbar(Rect2(bx + 42, by, 26, bh), eff, red, "RED", -1.0)
		# the jump store (the two-part sprint, on trial): a gold cap on the red bar, because it is what empties first. Grey while it is shut
		# after being emptied, filling again as it comes back. No bar of its own, to keep the corner quiet
		var jp = slow.get("jump")
		if jp is Dictionary:
			var locked := bool(jp.get("lock", false))
			_jump = lerpf(_jump, float(jp.get("v", 1.0)), 0.3)
			var cap := Rect2(bx + 42, by - 22, 26, 16)
			_panel(cap, Color(1, 1, 1, 0.13), 4)
			if _jump > 0.02: _panel(Rect2(cap.position.x, cap.position.y + cap.size.y * (1.0 - _jump), cap.size.x, cap.size.y * _jump), Color(0.55, 0.57, 0.62) if locked else Color(1.0, 0.8, 0.2), 4)
			if locked: draw_rect(cap, Color(0.94, 0.27, 0.27, 0.9), false, 1.5)
		if fl & 2:
			draw_rect(Rect2(bx + 24, by + bh + 4, 62, 18), Color(0.04, 0.05, 0.08, 1.0))
			_txt(Vector2(bx + 30, by + bh + 18), "BLOWN", 11, Color.html("#fca5a5").lerp(Color.html("#ef4444"), beat), HORIZONTAL_ALIGNMENT_CENTER, 50)
		_vbar(Rect2(bx + 84, by, 26, bh), res / 100.0, Color(0.4, 0.85, 0.5), "TANK", maxr / 100.0)
		if oid >= 0 and oid != pid:
			var ko := head + oid * per
			_vbar(Rect2(bx + 126, by + bh * 0.4, 9, bh * 0.6), f[ko + 6], Color.html("#ef4444").lerp(Color.html("#fca5a5"), beat) if int(f[ko + 4]) & 2 else Color(0.95, 0.25, 0.2), "", -1.0)
			_vbar(Rect2(bx + 139, by + bh * 0.4, 9, bh * 0.6), f[ko + 7] / 100.0, Color(0.4, 0.85, 0.5), "", -1.0)
			_txt(Vector2(bx + 112, by + bh + 18), "MATE", 11, Color(0.65, 0.7, 0.8), HORIZONTAL_ALIGNMENT_CENTER, 50)
		# who is who: racing rider on top, partner under, with the distance to the change once it is called
		var ty := 26.0 if solo else 0.0        # a one-rider event: just you, nobody waiting in the relay lane
		_panel(Rect2(200, H - 76 + ty, 292, 62 - ty))
		_badge(Vector2(212, H - 68 + ty), pid); _txt(Vector2(240, H - 52 + ty), _name(pid), 16); _txt(Vector2(400, H - 52 + ty), "RACING", 11, Color(0.45, 0.9, 0.55))
		if oid >= 0 and oid != pid:
			_badge(Vector2(212, H - 42), oid); _txt(Vector2(240, H - 26), _name(oid), 16, Color(0.85, 0.88, 0.95))
			var cd := f[23]
			if cd >= 0.0 and (f[15] > 0.5 or f[6] > 0.5): _txt(Vector2(366, H - 26), "CHANGE IN %d m" % int(round(cd)), 12, Color(0.5, 0.8, 1.0) if fmod(now, 0.6) < 0.45 else Color(1, 1, 1))
			elif cd >= 0.0: _txt(Vector2(400, H - 26), "%d m ahead" % int(round(cd)), 11, Color(0.65, 0.7, 0.8))
			elif is_tt and tt is Dictionary and bool(tt.follow): _txt(Vector2(384, H - 26), "on your wheel", 11, Color(0.65, 0.7, 0.8))
		_txt(Vector2(26, H - 34), "%.0f" % (v * 3.6), 50); _txt(Vector2(122, H - 34), "km/h", 14, Color(0.7, 0.75, 0.85))
		# status chips
		var cy := H - 118.0
		var ch := f[k + 10]; var kick := f[22]
		if fl & 4: cy = _chip(cy, "lead", "LEADING", Color(1, 0.82, 0.3))
		elif dr > 0.03: cy = _chip(cy, "draft", "DRAFT %d%%" % int(round(dr * 100)), Color(0.45, 0.9, 0.55))
		else: cy = _chip(cy, "wind", "IN THE WIND", Color(1, 0.6, 0.45))
		if fl & 1: cy = _chip(cy, "sprint", "SPRINT", Color(1, 0.85, 0.2))
		if fl & 2: cy = _chip(cy, "blown", "BLOWN", Color(1, 0.3, 0.25))
		if fl & 8: cy = _chip(cy, "blown", "BOXED IN", Color(1, 0.55, 0.2))
		if f[15] > 0.5 and not solo: cy = _chip(cy, "change", "CHANGE CALLED", Color(0.5, 0.8, 1.0))
		if kick > 0.0: cy = _chip(cy, "sprint", "SLINGSHOT", Color(0.4, 0.75, 1.0))
		elif ch > 0.3: cy = _chip(cy, "sling", "SLINGSHOT READY  ·  pull out", Color(0.3, 0.62, 1.0).lerp(Color(0.72, 0.9, 1.0), 0.5 + 0.5 * sin(now * 6.6)), minf(ch, 1.0))      # blue, pulsing in time with the edge of the view
		elif ch > 0.04: cy = _chip(cy, "sling", "WINDING UP", Color(0.4, 0.75, 1.0), minf(ch, 1.0))
		if f[27] > 0.0 and f[28] * 3.6 >= 2.0: cy = _chip(cy, "dive", "DROP IN  +%d" % int(round(f[28] * 3.6)), Color(0.98, 0.75, 0.14))
		# the edge of your vision: blue while a slingshot is wound up, streaks while a kick or a dive is on
		if kick <= 0.0 and ch >= 0.15 and t >= 0.0: _edge(Color(0.3, 0.55, 1.0), (0.2 + 0.4 * minf(1.0, ch)) * (0.72 + 0.28 * sin(now * 6.6)))
		if kick > 0.0: _streaks(Color(0.6, 0.8, 1.0), clampf(kick / 2.5, 0.0, 1.0))
		elif f[27] > 0.0 and f[28] * 3.6 >= 2.0: _streaks(Color(1.0, 0.85, 0.4), 0.6)
	# ---- sling timing bar
	if f[6] > 0.5 and f[8] > 0.0:
		var qw := 520.0; var qx := W / 2 - qw / 2; var qy := H * 0.36
		_panel(Rect2(qx - 16, qy - 40, qw + 32, 84), Color(0.04, 0.05, 0.08, 0.85))
		_txt(Vector2(qx, qy - 12), "RELEASE — press X as you reach the line" if is_tt else "HAND SLING: press X on the gold", 18, Color(1, 0.82, 0.3), HORIZONTAL_ALIGNMENT_CENTER, qw)
		_bar(Rect2(qx, qy, qw, 26), 0.0, Color.WHITE)
		var g0 := (f[9] - f[10]) / f[8]; var g1 := (f[9] + f[10]) / f[8]; var p0 := (f[9] - f[11]) / f[8]; var p1 := (f[9] + f[11]) / f[8]
		draw_rect(Rect2(qx + qw * g0, qy, qw * (g1 - g0), 26), Color(0.35, 0.8, 0.45)); draw_rect(Rect2(qx + qw * p0, qy, qw * (p1 - p0), 26), Color(1, 0.82, 0.3))
		draw_rect(Rect2(qx + qw * clampf(f[7] / f[8], 0, 1) - 3, qy - 8, 6, 42), Color.WHITE)
	if now - _flash_t < 1.6:
		var fc := Color(1, 0.82, 0.3) if _flash.begins_with("PERFECT") else (Color(0.45, 0.9, 0.55) if _flash.begins_with("GOOD") else Color(1, 0.5, 0.45))
		_txt(Vector2(0, H * 0.3), _flash, 40, fc, HORIZONTAL_ALIGNMENT_CENTER, W)
	_draw_combo(W, H, t)
	# ---- big events, one at a time, in the colour of their kind
	if _toasts.size() > 0 and mode == "race":
		var e: Dictionary = _toasts[0]
		var a := clampf((now - _toast_at) / 0.18, 0.0, 1.0)
		var es := 26
		while _font.get_string_size(str(e.text), HORIZONTAL_ALIGNMENT_LEFT, -1, es).x > W * 0.56 and es > 15: es -= 1
		var tw := _font.get_string_size(str(e.text), HORIZONTAL_ALIGNMENT_LEFT, -1, es).x + 56
		var kc: Color = {"lap": Color(0.29, 0.87, 0.5), "crash": Color(0.97, 0.44, 0.44), "counter": Color(0.98, 0.75, 0.14), "attack": Color(0.98, 0.75, 0.14), "sprint": Color(0.58, 0.77, 0.99)}.get(str(e.kind), Color(0.9, 0.91, 0.93))
		var crash := str(e.kind) == "crash"
		_panel(Rect2(W / 2 - tw / 2, 110, tw, 46), Color(0.85, 0.2, 0.15, 0.9 * a) if crash else Color(0.06, 0.08, 0.14, 0.88 * a), 23)
		_txt(Vector2(W / 2 - tw / 2, 126 + es * 0.62), str(e.text), es, Color(1, 1, 1, a) if crash else Color(kc, a), HORIZONTAL_ALIGNMENT_CENTER, tw)
	if t < 0.0 and mode == "race":
		_txt(Vector2(0, H * 0.3), str(int(ceil(-t))), 120, Color(1, 1, 1, 0.95), HORIZONTAL_ALIGNMENT_CENTER, W)
		_txt(Vector2(0, H * 0.3 + 40), "ROLLING START · everyone at 80% until the line", 20, Color(0.8, 0.85, 0.95), HORIZONTAL_ALIGNMENT_CENTER, W)
		var tus = st.get("tut")
		if tus is Dictionary and str(tus.get("sit", "")) != "":
			var sl := "Situation: " + str(tus.sit); var sw := _font.get_string_size(sl, HORIZONTAL_ALIGNMENT_LEFT, -1, 22).x + 44.0
			_panel(Rect2(W / 2 - sw / 2, H * 0.3 + 62, sw, 40), Color(0.04, 0.05, 0.08, 0.8), 20)
			_txt(Vector2(W / 2 - sw / 2, H * 0.3 + 90), sl, 22, Color(1, 0.82, 0.3), HORIZONTAL_ALIGNMENT_CENTER, sw)
	if mode == "paused":
		_panel(Rect2(W / 2 - 150, 16, 300, 46), Color(0.85, 0.6, 0.1, 0.92), 23)
		_txt(Vector2(W / 2 - 150, 48), "PAUSED", 26, Color(0.05, 0.05, 0.08), HORIZONTAL_ALIGNMENT_CENTER, 300)
		if bool(st.get("prog", false)):
			_panel(Rect2(W / 2 - 290, 70, 580, 34), Color(0.04, 0.05, 0.08, 0.85), 12)
			_txt(Vector2(W / 2 - 290, 93), "Quitting now keeps your progress up to the start of this event.", 15, Color(0.9, 0.91, 0.93), HORIZONTAL_ALIGNMENT_CENTER, 580)
		if st.get("tut") is Dictionary:
			var tw4 = slow.get("tut")
			if tw4 is Dictionary and tw4.get("hold") is Dictionary: _draw_hold(W, H, tw4.hold)
			else: _draw_brief(W, H, st.tut, t)
			return
		var keys := ["P or the button    carry on", "drag the mouse    look round", "C    camera: %s" % cam_name, "T    restart this event", "N    quit to the main menu", "", "W / S    effort up / down", "A / D    steer down / up the track", "SPACE or SHIFT    sprint"]
		if bool(st.get("jump", false)): keys.append("the gold cap on RED is your jump: it empties first, then no sprint for a minute")
		if bool(st.get("h2h", false)):
			# two players: either can pause and carry on, only the host can restart; and why it is paused, if the link has gone
			var guest := str(net.get("mode", "")) == "guest"
			keys[3] = "N    leave the race (unlinks the two laptops)" if guest else "T    restart this event"
			keys[4] = "" if guest else "N    quit to the Multiplayer screen"
			if guest: keys.remove_at(4)
			var why := str(net.get("status", "")) if str(net.get("kind", "")) == "red" else "Paused for both of you. Either of you can carry on with P."
			_panel(Rect2(W / 2 - 330, 70, 660, 34), Color(0.04, 0.05, 0.08, 0.85), 12)
			_txt(Vector2(W / 2 - 330, 93), why, 15, Color(0.97, 0.44, 0.44) if str(net.get("kind", "")) == "red" else Color(0.9, 0.91, 0.93), HORIZONTAL_ALIGNMENT_CENTER, 660)
		if is_tt: keys.append("X    release your rider as you reach the line")
		elif not solo: keys.append_array(["R    call a change", "X    hand sling"])
		keys.append_array(["click, then mouse    look round (right click re-centres)", "F    full screen"])
		_panel(Rect2(W - 478, H - 60 - keys.size() * 24, 460, keys.size() * 24 + 30), Color(0.04, 0.05, 0.08, 0.92))
		for i in keys.size(): _txt(Vector2(W - 460, H - 36 - (keys.size() - i) * 24 + 12), keys[i], 15, Color(1, 1, 1, 0.9))

## a programme's results: the race on the left, the classification on the right, set close so that what comes next (menu.gd) fits under them.
## The app has the same things one under the other on a page that scrolls. A loaded save has no race: just the classification.
func _draw_results_six(W: float, H: float, res: Dictionary) -> void:
	var six: Dictionary = res.six; var hub := bool(six.hub)
	var grey := Color(0.55, 0.59, 0.65); var amber := Color(1, 0.82, 0.3); var soft := Color(0.86, 0.88, 0.92)
	var cw := 1480.0; var xl := W / 2 - cw / 2 + 30; var colw := 690.0; var xr := xl + colw + 40; var y := 14.0; var rh := 24.0
	var st: Array = six.stRows; var rows: Array = res.rows
	_panel(Rect2(xl - 30, y, cw, 76 if hub else 566), Color(0.07, 0.085, 0.115, 0.95), 18)
	_txt(Vector2(xl, y + 40), str(res.title), 30)
	if hub:
		_txt(Vector2(xl + 220, y + 38), str(six.hubHead), 20, amber)
		_panel(Rect2(xl - 30, y + 86, cw, 400), Color(0.07, 0.085, 0.115, 0.95), 18)
	else:
		_txt(Vector2(xl, y + 68), str(res.event), 19, amber)
		_txt(Vector2(xl, y + 94), str(res.mine), 17)
		var ty := y + 122; var tc: bool = res.timeCol; var bare := bool(res.get("bare", false))
		_txt(Vector2(xl, ty), "#", 12, grey); _txt(Vector2(xl + 36, ty), "TEAM", 12, grey)
		if not bare: _txt(Vector2(xl + 340, ty), "TIME" if tc else "LAPS IN RACE", 12, grey, HORIZONTAL_ALIGNMENT_RIGHT, 120)
		if not tc and not bare: _txt(Vector2(xl + 460, ty), "RACE POINTS", 12, grey, HORIZONTAL_ALIGNMENT_RIGHT, 100)
		_txt(Vector2(xl + 560, ty), "TO OVERALL", 12, grey, HORIZONTAL_ALIGNMENT_RIGHT, 120)
		for i in rows.size():
			var r: Dictionary = rows[i]; var yy := ty + 8 + rh * i; var by := yy + 18
			if r.me: _panel(Rect2(xl - 10, yy, colw, rh - 2), Color(0.23, 0.51, 0.96, 0.3), 5)
			_txt(Vector2(xl, by), str(int(r.pos)), 16, grey); draw_circle(Vector2(xl + 44, by - 6), 6.5, Color.html(r.color))
			_txt(Vector2(xl + 58, by), "%d  %s" % [int(r.num), str(r.name)], 16)
			if not bare:
				_txt(Vector2(xl + 340, by), str(r.a), 16, soft, HORIZONTAL_ALIGNMENT_RIGHT, 120)
				_txt(Vector2(xl + 460, by), str(r.b), 16, soft, HORIZONTAL_ALIGNMENT_RIGHT, 100)
			_txt(Vector2(xl + 560, by), str(r.c), 16, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, 120)
		var ry := ty + 8 + rh * rows.size() + 30
		_txt(Vector2(xl, ry), "Your riders", 19, amber)
		_txt(Vector2(xl + 150, ry), "TANK AT THE START", 12, grey, HORIZONTAL_ALIGNMENT_RIGHT, 300); _txt(Vector2(xl + 480, ry), "LEFT AT THE END", 12, grey, HORIZONTAL_ALIGNMENT_RIGHT, 200)
		var rr: Array = res.riders
		for i in rr.size():
			var q: Dictionary = rr[i]; var qy := ry + 26 + 23 * i
			_txt(Vector2(xl, qy), str(q.name), 16); _txt(Vector2(xl + 150, qy), str(q.start), 16, soft, HORIZONTAL_ALIGNMENT_RIGHT, 300); _txt(Vector2(xl + 480, qy), str(q.end), 16, soft, HORIZONTAL_ALIGNMENT_RIGHT, 200)
		_txt(Vector2(xl, ry + 26 + 23 * rr.size() + 2), str(res.note), 13, grey)
	# the classification
	var sx := xl if hub else xr; var sy := y + 122 if hub else y + 68
	_txt(Vector2(sx, sy), str(six.stTitle), 19, amber)
	var hy := (y + 122 if not hub else sy + 30)
	_txt(Vector2(sx, hy), "#", 12, grey); _txt(Vector2(sx + 36, hy), "TEAM", 12, grey)
	_txt(Vector2(sx + 440, hy), "LAPS", 12, grey, HORIZONTAL_ALIGNMENT_RIGHT, 80); _txt(Vector2(sx + 560, hy), "POINTS", 12, grey, HORIZONTAL_ALIGNMENT_RIGHT, 100)
	for i in st.size():
		var r2: Dictionary = st[i]; var yy2 := hy + 8 + rh * i; var by2 := yy2 + 18
		if r2.me: _panel(Rect2(sx - 10, yy2, colw, rh - 2), Color(0.23, 0.51, 0.96, 0.3), 5)
		_txt(Vector2(sx, by2), str(int(r2.pos)), 16, grey); draw_circle(Vector2(sx + 44, by2 - 6), 6.5, Color.html(r2.color))
		_txt(Vector2(sx + 58, by2), "%d  %s" % [int(r2.num), str(r2.name)], 16)
		_txt(Vector2(sx + 440, by2), str(r2.laps), 16, soft, HORIZONTAL_ALIGNMENT_RIGHT, 80)
		_txt(Vector2(sx + 560, by2), str(r2.pts), 16, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, 100)
	var ny := hy + 8 + rh * st.size() + 22
	if hub:
		_txt(Vector2(xr, sy + 60), str(six.stNote), 13, grey); _txt(Vector2(xr, sy + 88), str(six.tanks), 15, soft)
	else:
		_txt(Vector2(sx, ny), str(six.stNote), 13, grey); _txt(Vector2(sx, ny + 26), str(six.tanks), 15, soft)

## one centred line that is made smaller until it fits the width
func _fit(pos: Vector2, text: String, size: int, col: Color, width: float) -> void:
	var sz := size
	while sz > 8 and _font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, sz).x > width: sz -= 1
	_txt(pos, text, sz, col, HORIZONTAL_ALIGNMENT_CENTER, width)

## the result of the event, set out as the app's results screen: where you finished, the table, your riders
func _draw_results(W: float, H: float) -> void:
	draw_rect(Rect2(0, 0, W, H), Color(0, 0, 0, 0.62))
	var res = slow.get("result")
	if not (res is Dictionary): return
	if res.get("six") is Dictionary:
		_draw_results_six(W, H, res); return
	var rows: Array = res.rows; var rh := 30.0 if rows.size() <= 12 else 26.0
	var cw := 860.0; var x0 := W / 2 - cw / 2; var ch := 172.0 + rh * rows.size() + 86.0 + 26.0 * (res.riders as Array).size() + 44.0; var y := maxf(18.0, (H - 100.0 - ch) / 2)
	_panel(Rect2(x0 - 30, y, cw + 60, ch), Color(0.07, 0.085, 0.115, 0.95), 18)
	var grey := Color(0.55, 0.59, 0.65)
	_txt(Vector2(x0, y + 54), str(res.title), 40)
	_txt(Vector2(x0, y + 90), str(res.event), 22, Color(1, 0.82, 0.3))
	_txt(Vector2(x0, y + 124), str(res.mine), 20)
	var ty := y + 160; var tc: bool = res.timeCol
	_txt(Vector2(x0, ty), "#", 13, grey); _txt(Vector2(x0 + 44, ty), "TEAM", 13, grey)
	var bare := bool(res.get("bare", false))      # an elimination scores no laps or points: those two columns are left out
	if not bare: _txt(Vector2(x0 + 470, ty), "TIME" if tc else "LAPS IN RACE", 13, grey, HORIZONTAL_ALIGNMENT_RIGHT, 120)
	if not tc and not bare: _txt(Vector2(x0 + 600, ty), "RACE POINTS", 13, grey, HORIZONTAL_ALIGNMENT_RIGHT, 110)
	_txt(Vector2(x0 + 720, ty), "TO OVERALL", 13, grey, HORIZONTAL_ALIGNMENT_RIGHT, 140)
	for i in rows.size():
		var r: Dictionary = rows[i]; var yy := ty + 12 + rh * i
		if r.me: _panel(Rect2(x0 - 12, yy, cw + 24, rh - 2), Color(0.23, 0.51, 0.96, 0.3), 6)
		var by := yy + rh * 0.5 + 7
		_txt(Vector2(x0, by), str(int(r.pos)), 19, grey); draw_circle(Vector2(x0 + 54, by - 7), 8, Color.html(r.color))
		_txt(Vector2(x0 + 72, by), "%d  %s" % [int(r.num), str(r.name)], 19)
		if not bare:
			_txt(Vector2(x0 + 470, by), str(r.a), 19, Color(0.86, 0.88, 0.92), HORIZONTAL_ALIGNMENT_RIGHT, 120)
			_txt(Vector2(x0 + 600, by), str(r.b), 19, Color(0.86, 0.88, 0.92), HORIZONTAL_ALIGNMENT_RIGHT, 110)
		_txt(Vector2(x0 + 720, by), str(r.c), 19, Color.WHITE, HORIZONTAL_ALIGNMENT_RIGHT, 140)
	var ry := ty + 12 + rh * rows.size() + 34
	_txt(Vector2(x0, ry), "Your riders", 22, Color(1, 0.82, 0.3))
	_txt(Vector2(x0, ry + 26), "RIDER", 13, grey); _txt(Vector2(x0 + 420, ry + 26), "TANK AT THE START", 13, grey, HORIZONTAL_ALIGNMENT_RIGHT, 200); _txt(Vector2(x0 + 660, ry + 26), "LEFT AT THE END", 13, grey, HORIZONTAL_ALIGNMENT_RIGHT, 200)
	var rr: Array = res.riders
	for i in rr.size():
		var q: Dictionary = rr[i]; var qy := ry + 52 + 26 * i
		_txt(Vector2(x0, qy), str(q.name), 18); _txt(Vector2(x0 + 420, qy), str(q.start), 18, Color(0.86, 0.88, 0.92), HORIZONTAL_ALIGNMENT_RIGHT, 200); _txt(Vector2(x0 + 660, qy), str(q.end), 18, Color(0.86, 0.88, 0.92), HORIZONTAL_ALIGNMENT_RIGHT, 200)
	_txt(Vector2(x0, ry + 52 + 26 * rr.size() + 6), str(res.note), 15, grey)


## ---- the tutorial ----
func _wrap_h(text: String, size: int, width: float) -> float:
	return _font.get_multiline_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, width, size).y

## wrapped text from its top left corner; returns the height it took
func _para(pos: Vector2, text: String, size: int, col: Color, width: float) -> float:
	draw_multiline_string(_font, pos + Vector2(0, _font.get_ascent(size)), text, HORIZONTAL_ALIGNMENT_LEFT, width, size, -1, col)
	return _wrap_h(text, size, width)

## the tasks of the lesson: done ones ticked in green, the one in hand in white with how far along it is, the rest dim
func _draw_tut(W: float, y0: float, tw: Dictionary) -> void:
	var x := W - 438.0; var wd := 420.0; var tx := x + 42.0; var twd := wd - 56.0
	var tasks: Array = tw.get("tasks", []); var k := int(tw.get("k", 0)); var over = tw.get("over")
	var prog := str(tw.get("prog", "")); var msg := str(tw.get("msg", "")); var note := str(tw.get("note", ""))
	# a lesson in steps: only the tasks met so far, so the list is never a wall of things to remember
	if bool(tw.get("stepped", false)): tasks = tasks.slice(0, (k + 1) if f.size() > 0 and f[0] > 0.0 else 0)
	var h := 38.0
	for i in tasks.size():
		h += _wrap_h(str(tasks[i]), 15, twd) + 8.0
		if i == k and prog != "" and over == null: h += 22.0
	if msg != "" and over == null: h += _wrap_h(msg, 14, wd - 28.0) + 10.0
	if over != null: h += 34.0 + (_wrap_h(note, 14, wd - 28.0) + 6.0 if note != "" else 0.0)
	var waiting: bool = over != null and str(tw.get("rival", "")) == "riding"
	if waiting: h += 24.0
	_panel(Rect2(x, y0, wd, h + 8.0), Color(0.04, 0.05, 0.08, 0.82))
	_txt(Vector2(x + 14, y0 + 24), "%s  ·  %s" % [_tut_tag(tw), str(tw.get("title", "")).to_upper()], 12, Color(1, 0.82, 0.3))
	var y := y0 + 38.0
	for i in tasks.size():
		var done := i < k; var cur := i == k and over == null
		var bx := Rect2(x + 14, y + 2, 16, 16)
		if done:
			draw_rect(bx, Color(0.13, 0.77, 0.37)); draw_polyline(PackedVector2Array([bx.position + Vector2(3, 8), bx.position + Vector2(7, 12), bx.position + Vector2(13, 4)]), Color(0.04, 0.05, 0.08), 2.5, true)
		else: draw_rect(bx, Color.WHITE if cur else Color(1, 1, 1, 0.3), false, 2.0)
		y += _para(Vector2(tx, y), str(tasks[i]), 15, Color(0.53, 0.94, 0.67) if done else (Color.WHITE if cur else Color(0.6, 0.64, 0.7)), twd) + 8.0
		if cur and prog != "":
			_txt(Vector2(tx, y + 12), prog, 14, Color(0.98, 0.75, 0.14)); y += 22.0
	if msg != "" and over == null: y += _para(Vector2(x + 14, y + 2), msg, 14, Color(0.58, 0.77, 0.99), wd - 28.0) + 10.0
	if over != null:
		var good := str(over) == "done"
		_txt(Vector2(x + 14, y + 24), "LESSON COMPLETE" if good else "NOT THIS TIME", 20, Color(0.29, 0.87, 0.5) if good else Color(0.98, 0.75, 0.14)); y += 34.0
		if note != "": y += _para(Vector2(x + 14, y), note, 14, Color(0.9, 0.91, 0.93), wd - 28.0) + 6.0
		if waiting: _txt(Vector2(x + 14, y + 16), "waiting for your rival to finish  ·  P then N to leave", 13, Color(0.65, 0.7, 0.8))

## "LESSON 2 OF 6" or "TACTICS 2 OF 5": which lesson of its set
func _tut_tag(tu: Dictionary) -> String:
	return "%s %d OF %d" % ["TACTICS" if str(tu.get("sect", "basics")) == "tactics" else "LESSON", int(tu.get("no", int(tu.get("i", 0)) + 1)), int(tu.get("n", 6))]

## where a named part of the screen is, for a lesson's card to point at. The same figures as _draw uses
func _tut_rect(what: String, W: float, H: float) -> Rect2:
	var bh := 230.0; var bx := 30.0; var by := H - 118.0 - bh
	match what:
		"effort": return Rect2(bx - 10, by - 30, 46, bh + 56)
		"red": return Rect2(bx + 32, by - 30, 46, bh + 56)
		"tank": return Rect2(bx + 74, by - 30, 46, bh + 56)
		"speed": return Rect2(16, H - 86, 166, 62)
		"chips": return Rect2(194, H - 124, 250, 46)
		"box": return Rect2(12, 10, 248, 146)
		"map": return Rect2(12, 150, 248, 140)
		"radar": return Rect2(12, 286, 136, clampf(H - 382.0 - 292.0 - 10.0, 150.0, 300.0) + 12)
		"news": return Rect2(W / 2 - 350, 102, 700, 62)
		"top": return Rect2(W / 2 - 270, 10, 540, 72)
		"table": return Rect2(W - 444, 10, 432, 62 + 25.0 * (slow.get("road", []) as Array).size())
	return Rect2()

## a pause the lesson makes itself: either one step of a lesson in steps (which step, its lines, what it points at on the screen, and the task
## that follows), or a stop part-way through an older lesson (what just happened, and what comes next)
func _draw_hold(W: float, H: float, hd: Dictionary) -> void:
	var stp = hd.get("step"); var stepped: bool = stp is Array and (stp as Array).size() == 2
	var wd := 720.0 if stepped else 860.0; var x := W / 2 - wd / 2; var inner := wd - 68.0
	var text: Array = hd.get("text", []); var tasks: Array = hd.get("tasks", []); var foot := str(hd.get("foot", "")); var task := str(hd.get("task", ""))
	var point := str(hd.get("point", "")); var news := str(hd.get("news", ""))
	var h := 92.0
	for p in text: h += _wrap_h(str(p), 18, inner) + 12.0
	if tasks.size() > 0:
		h += 40.0
		for i in tasks.size(): h += _wrap_h("%d.  %s" % [i + 1, str(tasks[i])], 16, inner) + 6.0
	if task != "": h += 36.0 + _wrap_h(task, 18, inner) + 8.0
	if foot != "": h += _wrap_h(foot, 15, inner) + 10.0
	h += 62.0
	var y0 := maxf(190.0 if point == "news" else 112.0, (H - h) / 2.0)
	# what the step is about: the update it talks of is put back up, and the part of the screen is ringed, with a line to it from the card
	if news != "":
		var nw := _font.get_string_size(news, HORIZONTAL_ALIGNMENT_LEFT, -1, 26).x + 56
		_panel(Rect2(W / 2 - nw / 2, 110, nw, 46), Color(0.06, 0.08, 0.14, 0.92), 23)
		_txt(Vector2(W / 2 - nw / 2, 126 + 26 * 0.62), news, 26, Color(0.98, 0.75, 0.14), HORIZONTAL_ALIGNMENT_CENTER, nw)
	var pr := _tut_rect(point, W, H)
	if pr.size.x > 0.0:
		var beat := 0.5 + 0.5 * sin(Time.get_ticks_msec() / 1000.0 * TAU * 1.1)
		var pc := Color(1.0, 0.82, 0.3)
		draw_rect(pr.grow(4.0 + 5.0 * beat), Color(pc, 0.25 + 0.2 * beat), false, 10.0)
		draw_rect(pr.grow(2.0), pc, false, 3.0)
		# the line runs from the edge of the card nearest the ring to the nearest point of the ring
		var card := Rect2(x, y0, wd, h); var pcn := pr.get_center()
		var from := Vector2(clampf(pcn.x, card.position.x, card.end.x), clampf(pcn.y, card.position.y, card.end.y))
		var to := Vector2(clampf(from.x, pr.position.x, pr.end.x), clampf(from.y, pr.position.y, pr.end.y))
		if from.distance_to(to) > 24.0:
			var dir := (to - from).normalized(); var tip := to - dir * 8.0; var nrm := Vector2(-dir.y, dir.x)
			draw_line(from, tip - dir * 14.0, pc, 4.0, true)
			draw_colored_polygon(PackedVector2Array([tip, tip - dir * 22.0 + nrm * 11.0, tip - dir * 22.0 - nrm * 11.0]), pc)
	_panel(Rect2(x, y0, wd, h), Color(0.07, 0.085, 0.115, 0.96), 18)
	if stepped: _txt(Vector2(x + 34, y0 + 30), "STEP %d OF %d" % [int(stp[0]), int(stp[1])], 13, Color(1, 0.82, 0.3))
	_txt(Vector2(x + 34, y0 + 66), str(hd.get("title", "")), 32 if stepped else 34, Color.WHITE if stepped else Color(0.29, 0.87, 0.5))
	var y := y0 + 92.0
	for p in text: y += _para(Vector2(x + 34, y), str(p), 18, Color(0.86, 0.88, 0.92), inner) + 12.0
	if tasks.size() > 0:
		_txt(Vector2(x + 34, y + 26), "What to do next", 20, Color(1, 0.82, 0.3)); y += 40.0
		for i in tasks.size(): y += _para(Vector2(x + 34, y), "%d.  %s" % [i + 1, str(tasks[i])], 16, Color.WHITE, inner) + 6.0
	if task != "":
		_txt(Vector2(x + 34, y + 24), "Your turn", 18, Color(1, 0.82, 0.3)); y += 36.0
		y += _para(Vector2(x + 34, y), task, 18, Color.WHITE, inner) + 8.0
	if foot != "": y += _para(Vector2(x + 34, y + 4), foot, 15, Color(0.58, 0.77, 0.99), inner) + 10.0
	_panel(Rect2(x + 34, y + 14, 300, 30), Color(0.15, 0.39, 0.92), 8)
	_txt(Vector2(x + 34, y + 35), ("ENTER to try it" if task != "" else "ENTER for the next step") if stepped else "ENTER or P to carry on", 15, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, 300)
	_txt(Vector2(x + 350, y + 35), "T start again  ·  N leave", 14, Color(0.6, 0.64, 0.7))

## the lesson's few lines to read, shown before it starts and whenever it is paused
func _draw_brief(W: float, H: float, tu: Dictionary, t: float) -> void:
	var wd := 860.0; var x := W / 2 - wd / 2; var inner := wd - 68.0
	var text: Array = tu.get("text", []); var tasks: Array = tu.get("tasks", [])
	var h := 104.0
	for p in text: h += _wrap_h(str(p), 18, inner) + 12.0
	h += 40.0
	for i in tasks.size(): h += _wrap_h("%d.  %s" % [i + 1, str(tasks[i])], 16, inner) + 6.0
	h += 78.0
	var y0 := maxf(112.0, (H - h) / 2.0)
	_panel(Rect2(x, y0, wd, h), Color(0.07, 0.085, 0.115, 0.95), 18)
	_txt(Vector2(x + 34, y0 + 40), "TUTORIAL  ·  %s" % _tut_tag(tu), 13, Color(1, 0.82, 0.3))
	_txt(Vector2(x + 34, y0 + 80), str(tu.get("title", "")), 34)
	var y := y0 + 104.0
	for p in text: y += _para(Vector2(x + 34, y), str(p), 18, Color(0.86, 0.88, 0.92), inner) + 12.0
	var nst := int(tu.get("steps", 0))
	_txt(Vector2(x + 34, y + 26), "%d short steps. Each one stops to explain, then you try it." % nst if nst > 0 else "What to do", 20, Color(1, 0.82, 0.3)); y += 40.0
	for i in tasks.size(): y += _para(Vector2(x + 34, y), "%d.  %s" % [i + 1, str(tasks[i])], 16, Color.WHITE, inner) + 6.0
	if str(tu.get("sit", "")) != "": _txt(Vector2(x + 430, y + 28), "You start " + str(tu.sit), 14, Color(1, 0.82, 0.3))
	_txt(Vector2(x + 34, y + 28), str(tu.get("keys", "")), 14, Color(0.6, 0.64, 0.7))
	var go := "ENTER or P to start" if t < -4.9 else "ENTER or P to carry on"
	_panel(Rect2(x + 34, y + 40, 300, 30), Color(0.15, 0.39, 0.92), 8)
	_txt(Vector2(x + 34, y + 61), go, 15, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, 300)
	_txt(Vector2(x + 350, y + 61), "T start again  ·  N leave  ·  C camera: %s" % cam_name, 14, Color(0.6, 0.64, 0.7))

## how the lesson went, in place of a results card
func _draw_tut_result(W: float, H: float, tw: Dictionary) -> void:
	var wd := 820.0; var x := W / 2 - wd / 2; var inner := wd - 68.0
	var good := str(tw.get("over", "")) == "done"; var note := str(tw.get("note", "")); var fb: Array = tw.get("fb", [])
	var nx = tw.get("next")
	var last := "Next:  %s" % str(nx) if nx != null else "That was the last lesson. You are ready to race."
	var h := 132.0 + (_wrap_h(note, 18, inner) + 14.0 if note != "" else 0.0)
	for l in fb: h += _wrap_h(str(l), 17, inner) + 10.0
	h += 52.0
	var y0 := maxf(60.0, (H - h) / 2.0 - 40.0)
	_panel(Rect2(x, y0, wd, h), Color(0.07, 0.085, 0.115, 0.95), 18)
	_txt(Vector2(x + 34, y0 + 40), "TUTORIAL  ·  %s  ·  %s" % [_tut_tag(tw), str(tw.get("title", "")).to_upper()], 13, Color(1, 0.82, 0.3))
	_txt(Vector2(x + 34, y0 + 92), "Lesson complete" if good else "Not this time", 40, Color(0.29, 0.87, 0.5) if good else Color(0.98, 0.75, 0.14))
	var y := y0 + 118.0
	if note != "": y += _para(Vector2(x + 34, y), note, 18, Color.WHITE, inner) + 14.0
	for l in fb: y += _para(Vector2(x + 34, y), str(l), 17, Color(0.86, 0.88, 0.92), inner) + 10.0
	_txt(Vector2(x + 34, y + 30), last, 17, Color(0.58, 0.77, 0.99))
