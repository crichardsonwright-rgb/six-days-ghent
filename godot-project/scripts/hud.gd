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
var _btn: Button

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
		if mode == "race" and str(slow.lastQte.quality) == "missed": _flash = "MISSED CHANGE"; _flash_t = now
	queue_redraw()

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
	var evs: Array = slow.get("events", [])
	if evs.size() > 0:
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
	if mode == "title": _draw_title(W, H); return
	if f.size() < 16: return
	var per := int(st.get("per", 13)); var head := int(st.get("head", 32))
	_roster()
	var pid := int(f[4]); var oid := int(f[5])
	# ---- lap counter (compact) with the track map under it, top left
	var t := f[0]
	_panel(Rect2(18, 16, 236, 58))
	_txt(Vector2(30, 42), "LAP %d/%d" % [mini(int(f[1]) + 1, int(f[2])), int(f[2])], 24)
	_txt(Vector2(158, 40), "%d:%02d" % [int(maxf(t, 0)) / 60, int(maxf(t, 0)) % 60], 15, Color(0.8, 0.85, 0.95), HORIZONTAL_ALIGNMENT_RIGHT, 84)
	var ns := int(f[12]); var to := ns - int(f[1])
	var sp := ("sprint this lap" if to <= 1 else "sprint in %d" % to) if ns > 0 and f[3] < 0.5 else ""
	_txt(Vector2(30, 64), str(st.get("event", "Madison")).to_upper() + ("  ·  " + sp if sp != "" else ""), 12, Color(1, 0.82, 0.3))
	_draw_map(Rect2(18, 80, 236, 128), t, head, per)
	var rad_h := clampf(H - 382.0 - 216.0 - 10.0, 150.0, 300.0)
	if pid >= 0: _draw_radar(Rect2(18, 216, 124, rad_h), pid, head, per)
	# ---- rider list, right
	var table: Array = slow.get("table", [])
	if table.size() > 0:
		var x := W - 418.0; var y := 16.0; var rh := 25.0
		_panel(Rect2(x, y, 400, 34 + rh * table.size()))
		_txt(Vector2(x + 44, y + 22), "RIDER", 12, Color(0.65, 0.7, 0.8)); _txt(Vector2(x + 178, y + 22), "KM/H", 12, Color(0.65, 0.7, 0.8))
		_txt(Vector2(x + 228, y + 22), "LAPS", 12, Color(0.65, 0.7, 0.8)); _txt(Vector2(x + 274, y + 22), "PTS", 12, Color(0.65, 0.7, 0.8)); _txt(Vector2(x + 314, y + 22), "DOING", 12, Color(0.65, 0.7, 0.8))
		for i in table.size():
			var r: Dictionary = table[i]; var yy := y + 30 + rh * i
			if r.me: _panel(Rect2(x + 4, yy, 392, rh - 2), Color(1, 1, 1, 0.14), 5)
			var col := Color(1, 1, 1) if not r.out else Color(1, 1, 1, 0.35)
			_txt(Vector2(x + 10, yy + 18), str(i + 1), 13, Color(0.65, 0.7, 0.8))
			draw_circle(Vector2(x + 34, yy + 12), 7, Color.html(r.color))
			_txt(Vector2(x + 48, yy + 18), str(r.name), 15, col)
			_txt(Vector2(x + 172, yy + 18), "%.0f" % float(r.kmh), 15, col, HORIZONTAL_ALIGNMENT_RIGHT, 40)
			var lp := int(r.laps)
			_txt(Vector2(x + 226, yy + 18), ("+%d" % lp) if lp > 0 else str(lp), 15, Color(0.45, 0.9, 0.55) if lp > 0 else (Color(1, 0.5, 0.45) if lp < 0 else col), HORIZONTAL_ALIGNMENT_RIGHT, 34)
			_txt(Vector2(x + 268, yy + 18), str(int(r.pts)), 15, col, HORIZONTAL_ALIGNMENT_RIGHT, 34)
			_txt(Vector2(x + 314, yy + 18), "YOU" if r.me else str(r.status), 12, Color(1, 0.82, 0.3) if r.me else Color(0.7, 0.75, 0.85))
	# ---- my rider: upright bars down the left edge, status chips beside them; the middle of the screen stays clear
	if pid >= 0 and pid * per + head + per <= f.size():
		var k := head + pid * per
		var v := f[k + 2]; var fl := int(f[k + 4]); var eff := f[k + 6]; var res := f[k + 7]; var thr := f[k + 8]; var dr := f[k + 9]; var maxr := f[k + 11]
		var bh := 230.0; var bx := 30.0; var by := H - 118.0 - bh
		_panel(Rect2(14, by - 34, 172, bh + 138))
		_vbar(Rect2(bx, by, 26, bh), thr / 1.3, Color(0.35, 0.7, 1.0) if thr <= 1.0 else Color(1, 0.6, 0.2), "EFF", 1.0 / 1.3)
		_txt(Vector2(bx - 12, by - 12), "%d%%" % int(round(thr * 100)), 14, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, 50)
		_vbar(Rect2(bx + 42, by, 26, bh), eff, Color(0.95, 0.25, 0.2), "RED", -1.0)
		_vbar(Rect2(bx + 84, by, 26, bh), res / 100.0, Color(0.4, 0.85, 0.5), "TANK", maxr / 100.0)
		if oid >= 0 and oid != pid:
			var ko := head + oid * per
			_vbar(Rect2(bx + 126, by + bh * 0.4, 9, bh * 0.6), f[ko + 6], Color(0.95, 0.25, 0.2), "", -1.0)
			_vbar(Rect2(bx + 139, by + bh * 0.4, 9, bh * 0.6), f[ko + 7] / 100.0, Color(0.4, 0.85, 0.5), "", -1.0)
			_txt(Vector2(bx + 112, by + bh + 18), "MATE", 11, Color(0.65, 0.7, 0.8), HORIZONTAL_ALIGNMENT_CENTER, 50)
		# who is who: racing rider on top, partner under, with the distance to the change once it is called
		_panel(Rect2(200, H - 76, 292, 62))
		_badge(Vector2(212, H - 68), pid); _txt(Vector2(240, H - 52), _name(pid), 16); _txt(Vector2(400, H - 52), "RACING", 11, Color(0.45, 0.9, 0.55))
		if oid >= 0 and oid != pid:
			_badge(Vector2(212, H - 42), oid); _txt(Vector2(240, H - 26), _name(oid), 16, Color(0.85, 0.88, 0.95))
			var cd := f[23]
			if cd >= 0.0 and (f[15] > 0.5 or f[6] > 0.5): _txt(Vector2(366, H - 26), "CHANGE IN %d m" % int(round(cd)), 12, Color(0.5, 0.8, 1.0) if fmod(now, 0.6) < 0.45 else Color(1, 1, 1))
			elif cd >= 0.0: _txt(Vector2(400, H - 26), "%d m ahead" % int(round(cd)), 11, Color(0.65, 0.7, 0.8))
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
		if f[15] > 0.5: cy = _chip(cy, "change", "CHANGE CALLED", Color(0.5, 0.8, 1.0))
		if kick > 0.0: cy = _chip(cy, "sprint", "SLINGSHOT", Color(0.4, 0.75, 1.0))
		elif ch > 0.3: cy = _chip(cy, "sling", "SLINGSHOT READY  ·  pull out", Color(1, 0.82, 0.3) if fmod(now, 0.5) < 0.32 else Color.WHITE, minf(ch, 1.0))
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
		_txt(Vector2(qx, qy - 12), "HAND SLING: press X on the gold", 18, Color(1, 0.82, 0.3), HORIZONTAL_ALIGNMENT_CENTER, qw)
		_bar(Rect2(qx, qy, qw, 26), 0.0, Color.WHITE)
		var g0 := (f[9] - f[10]) / f[8]; var g1 := (f[9] + f[10]) / f[8]; var p0 := (f[9] - f[11]) / f[8]; var p1 := (f[9] + f[11]) / f[8]
		draw_rect(Rect2(qx + qw * g0, qy, qw * (g1 - g0), 26), Color(0.35, 0.8, 0.45)); draw_rect(Rect2(qx + qw * p0, qy, qw * (p1 - p0), 26), Color(1, 0.82, 0.3))
		draw_rect(Rect2(qx + qw * clampf(f[7] / f[8], 0, 1) - 3, qy - 8, 6, 42), Color.WHITE)
	if now - _flash_t < 1.6:
		var fc := Color(1, 0.82, 0.3) if _flash.begins_with("PERFECT") else (Color(0.45, 0.9, 0.55) if _flash.begins_with("GOOD") else Color(1, 0.5, 0.45))
		_txt(Vector2(0, H * 0.3), _flash, 40, fc, HORIZONTAL_ALIGNMENT_CENTER, W)
	_draw_combo(W, H, t)
	# ---- big events
	var evs: Array = slow.get("events", [])
	if evs.size() > 0 and mode == "race":
		var e: Dictionary = evs[evs.size() - 1]
		var age := t - float(e.t)
		if age >= 0.0 and age < 4.5:
			var a := clampf(4.5 - age, 0, 1)
			var tw := _font.get_string_size(str(e.text), HORIZONTAL_ALIGNMENT_LEFT, -1, 26).x + 48
			_panel(Rect2(W / 2 - tw / 2, 110, tw, 46), Color(0.85, 0.2, 0.15, 0.9 * a) if str(e.kind) == "crash" else Color(0.06, 0.08, 0.14, 0.88 * a), 23)
			_txt(Vector2(W / 2 - tw / 2, 142), str(e.text), 26, Color(1, 1, 1, a), HORIZONTAL_ALIGNMENT_CENTER, tw)
	if t < 0.0 and mode == "race":
		_txt(Vector2(0, H * 0.3), str(int(ceil(-t))), 120, Color(1, 1, 1, 0.95), HORIZONTAL_ALIGNMENT_CENTER, W)
		_txt(Vector2(0, H * 0.3 + 40), "rolling lap", 20, Color(0.8, 0.85, 0.95), HORIZONTAL_ALIGNMENT_CENTER, W)
	if mode == "paused":
		_panel(Rect2(W / 2 - 150, 16, 300, 46), Color(0.85, 0.6, 0.1, 0.92), 23)
		_txt(Vector2(W / 2 - 150, 48), "PAUSED", 26, Color(0.05, 0.05, 0.08), HORIZONTAL_ALIGNMENT_CENTER, 300)
		var keys := ["P or the button    carry on", "drag the mouse    look round", "C    camera: %s" % cam_name, "N    new race", "", "W / S    effort up / down", "A / D    steer down / up the track", "SPACE or SHIFT    sprint", "R    call a change", "X    hand sling", "click, then mouse    look round (right click re-centres)", "F    full screen"]
		_panel(Rect2(W - 418, H - 60 - keys.size() * 24, 400, keys.size() * 24 + 30))
		for i in keys.size(): _txt(Vector2(W - 400, H - 36 - (keys.size() - i) * 24 + 12), keys[i], 15, Color(1, 1, 1, 0.9))
	if mode == "results":
		draw_rect(Rect2(0, 0, W, H), Color(0, 0, 0, 0.6))
		var out := str(slow.get("over", ""))
		_txt(Vector2(0, 150), "RACE OVER" if out != "crash" else "CRASHED OUT", 56, Color(1, 0.82, 0.3), HORIZONTAL_ALIGNMENT_CENTER, W)
		for i in table.size():
			var r2: Dictionary = table[i]; var yy2 := 210.0 + 34 * i; var x0 := W / 2 - 300
			if r2.me: _panel(Rect2(x0 - 10, yy2 - 24, 620, 32), Color(1, 1, 1, 0.14), 6)
			_txt(Vector2(x0, yy2), str(i + 1), 22, Color(0.7, 0.75, 0.85)); draw_circle(Vector2(x0 + 50, yy2 - 8), 9, Color.html(r2.color))
			_txt(Vector2(x0 + 72, yy2), "%d  %s" % [int(r2.num), str(r2.name)], 22)
			_txt(Vector2(x0 + 400, yy2), "%+d laps" % int(r2.laps) if int(r2.laps) != 0 else "same lap", 20, Color(0.8, 0.85, 0.95)); _txt(Vector2(x0 + 530, yy2), "%d pts" % int(r2.pts), 20)
		_txt(Vector2(0, H - 80), "ENTER for another race", 24, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, W)

func _draw_title(W: float, H: float) -> void:
	draw_rect(Rect2(0, H * 0.5 - 180, W, 360), Color(0.02, 0.03, 0.05, 0.62))
	_txt(Vector2(0, H * 0.5 - 70), "SIX DAYS OF GHENT", 96, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, W)
	_txt(Vector2(0, H * 0.5 - 20), "THE MADISON", 34, Color(1, 0.82, 0.3), HORIZONTAL_ALIGNMENT_CENTER, W)
	if web:
		_txt(Vector2(0, H * 0.5 + 60), "Press  1  for 20 laps   ·   2  for 40 laps   ·   3  for 60 laps", 26, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, W)
		_txt(Vector2(0, H * 0.5 + 104), "You ride team 7 in white. W/S effort, A/D steer, SPACE or SHIFT sprint, R call a change, X hand sling, mouse to look round. P shows the keys.", 17, Color(0.8, 0.85, 0.95), HORIZONTAL_ALIGNMENT_CENTER, W)
	else:
		_txt(Vector2(0, H * 0.5 + 60), "Desktop preview: a recorded race. ENTER for the saddle view, C to change camera.", 22, Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, W)
	_txt(Vector2(0, H * 0.5 + 150), "Godot build · the race engine underneath is the same one as the app", 14, Color(1, 1, 1, 0.5), HORIZONTAL_ALIGNMENT_CENTER, W)
