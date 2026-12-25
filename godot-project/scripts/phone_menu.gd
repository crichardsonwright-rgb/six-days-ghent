extends "res://scripts/menu.gd"
## The menus on a phone: the same screens as menu.gd, set smaller, on a card that scrolls under the thumb with its Start button always in sight.
## The results are laid out here too (on a laptop hud.gd draws them), so that a long classification can be scrolled.

signal phone_set(k: String, v: String)
const PH := preload("res://scripts/phone_hud.gd")
const TOUCH_HELP := "Left thumb: effort and steering. Right thumb: Sprint, Change and Sling. Drag the view to look round. Tap the map for the rider list."
var inl := 16.0
var inr := 16.0
var tilt := "off"
var sens := "20"
var _scroll: ScrollContainer
var _pin: VBoxContainer         # what stays in sight under the scrolling part
var _res := {}
var _show_next := false
var _up := false

func _ready() -> void:
	super()
	var sb: StyleBoxFlat = _card.get_theme_stylebox("panel").duplicate(); sb.set_content_margin_all(12); sb.set_corner_radius_all(14); _card.add_theme_stylebox_override("panel", sb)
	_card.remove_child(_box)
	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", 8); _card.add_child(v)
	_scroll = ScrollContainer.new(); _scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED; _scroll.scroll_deadzone = 10; v.add_child(_scroll)
	var inner := VBoxContainer.new(); inner.size_flags_horizontal = Control.SIZE_EXPAND_FILL; inner.add_theme_constant_override("separation", 8)
	var pad := MarginContainer.new(); pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL; pad.add_theme_constant_override("margin_right", 12); _scroll.add_child(pad); pad.add_child(inner)      # clear of the scroll bar
	_box.add_theme_constant_override("separation", 8); inner.add_child(_box)
	_next.get_parent().remove_child(_next); inner.add_child(_next)
	_pin = VBoxContainer.new(); v.add_child(_pin)
	_bar.get_parent().remove_child(_bar); v.add_child(_bar)
	_up = true; show_step("")

func _process(_dt: float) -> void:
	if not _card.visible: return
	var vs := get_viewport_rect().size; var cw := _cw()
	_card.custom_minimum_size.x = cw
	var under := 0.0
	for c in [_pin, _bar]:
		if c.visible: under += c.get_combined_minimum_size().y + 8.0
	var inner := _scroll.get_child(0) as Control
	_scroll.custom_minimum_size = Vector2(cw - 24.0, minf(inner.get_combined_minimum_size().y, vs.y - 40.0 - under))

func _cw() -> float: return minf(get_viewport_rect().size.x - 2.0 * maxf(inl, inr), 860.0)

func _size(s: int) -> int: return {40: 21, 34: 20, 24: 15, 20: 14, 18: 13, 17: 13, 16: 12, 15: 12, 14: 12, 13: 11}.get(s, 12)
func _words(t: String) -> String:
	if t.begins_with("W / S effort"): return TOUCH_HELP
	return PH.pw(t).replace("   F for full screen.", "")

func _label(text: String, size: int, c := Color.WHITE, wrap := false) -> Label: return super(_words(text), _size(size), c, wrap)

func _btn(text: String, cb: Callable, primary := false) -> Button:
	var b := super(text, cb, primary); b.add_theme_font_size_override("font_size", 14); b.custom_minimum_size = Vector2(0, 44); return b

func _skin(b: Button, primary := false, rad := 12, pad := 16) -> void:
	super(b, primary, 10, mini(pad, 11)); b.add_theme_stylebox_override("focus", StyleBoxEmpty.new()); b.mouse_filter = Control.MOUSE_FILTER_PASS      # so a drag that starts on a button still scrolls

func _grab(_c: Variant) -> void: pass      # nothing needs the keyboard's focus here

## a row of settings: the choices beside the words if there is room, otherwise under them
func _setrow(title: String, small: String, key: String, opts: Array, cur: String) -> Control:
	var row := super(title, small, key, opts, cur); var seg: Control = row.get_child(1); var wd := 0.0
	for b in seg.get_children():
		b.add_theme_font_size_override("font_size", 13); b.custom_minimum_size.x = 44; wd += maxf(44.0, b.get_theme_font("font").get_string_size(b.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 13).x + 24.0) + 6.0
	if wd < _cw() * 0.62: return row
	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", 6); var left := row.get_child(0); row.remove_child(left); v.add_child(left)
	var fl := HFlowContainer.new(); fl.add_theme_constant_override("h_separation", 6); fl.add_theme_constant_override("v_separation", 6); v.add_child(fl)
	for b in seg.get_children():
		seg.remove_child(b); fl.add_child(b)
	row.queue_free(); return v

func show_step(s: String) -> void:
	if not _up:
		super(s); return
	for c in _pin.get_children():
		_pin.remove_child(c); c.queue_free()
	super(s)
	var res := s == "results"
	_foot.visible = false; _card.visible = s != ""; _bar.visible = res; _next.visible = res and _show_next
	if res:
		_results()
		if _show_next and _next.get_child_count() > 2:      # who rides next stays in sight, above the buttons
			var row := _next.get_child(2); _next.remove_child(row); _pin.add_child(row)
	if s == "setup" or s == "mp" or s == "home":
		var foot: Control = _box.get_child(_box.get_child_count() - 1) if s != "home" else null
		if s == "setup" or (s == "mp" and foot is HBoxContainer):      # Start stays in sight
			_box.remove_child(foot)
			for t in _tilt_rows(): _box.add_child(t)
			_pin.add_child(foot)
			for b in foot.get_children():
				if b is Button: b.custom_minimum_size = Vector2(130, 46)
		elif s == "home":
			for t in _tilt_rows(): _box.add_child(t)
	if s == "mp": _mp_touch()
	for g in _box.get_children():
		if g is GridContainer: _tiles(g.get_children(), g.columns)
		elif g is Button: _tiles([g], 1)
	_pin.visible = _pin.get_child_count() > 0
	_scroll.scroll_vertical = 0

func _tilt_rows() -> Array:
	var a := _setrow("Tilt steering", "Tip the phone like a steering wheel. Your thumb then only sets effort", "ph_tilt", [["off", "Off"], ["on", "On"], ["rev", "On, reversed"]], tilt)
	var b := _setrow("Tilt sensitivity", "How far you tip for full steer", "ph_sens", [["28", "Low"], ["20", "Medium"], ["13", "High"]], sens)
	for x in a.get_child(1).get_children(): x.pressed.connect(func() -> void: phone_set.emit("tilt", str(wiz.ph_tilt)); b.visible = tilt != "off")
	for x in b.get_child(1).get_children(): x.pressed.connect(func() -> void: phone_set.emit("sens", str(wiz.ph_sens)))
	b.visible = tilt != "off"
	return [a, b]

## every tile in a row as tall as its longest needs
func _tiles(bs: Array, cols: int) -> void:
	var w := (_cw() - 36.0 - 14.0 * (cols - 1)) / cols - 32.0; var hs: Array = []
	for b in bs:
		var m: MarginContainer = null
		for c in b.get_children():
			if c is MarginContainer: m = c
		if m == null:
			hs.append(0.0); continue
		for sd in ["left", "right"]: m.add_theme_constant_override("margin_" + sd, 12)
		for sd in ["top", "bottom"]: m.add_theme_constant_override("margin_" + sd, 9)
		var h := 20.0
		for l in m.get_child(0).get_children():
			h += l.get_theme_font("font").get_multiline_string_size(l.text, HORIZONTAL_ALIGNMENT_LEFT, w, l.get_theme_font_size("font_size")).y + 5.0
		hs.append(h)
	for i in bs.size():
		if hs[i] <= 0.0: continue
		var r0 := i / cols * cols; var top := 56.0
		for j in range(r0, mini(r0 + cols, bs.size())): top = maxf(top, hs[j])
		bs[i].custom_minimum_size.y = ceilf(top)

## the Multiplayer screen: the code is asked for in the phone's own box, which brings up its keyboard
func _mp_touch() -> void:
	for row in _box.get_children():
		for c in row.get_children():
			if c is LineEdit:
				c.virtual_keyboard_enabled = false; c.custom_minimum_size = Vector2(80, 44); c.add_theme_font_size_override("font_size", 16); c.mouse_filter = Control.MOUSE_FILTER_PASS
				c.gui_input.connect(func(e: InputEvent) -> void:
					if e is InputEventMouseButton and not e.pressed and str(net.get("mode", "solo")) == "solo" and OS.has_feature("web"):
						var code := str(JavaScriptBridge.eval("PH.code()", true))
						if code != "":
							c.text = code; net_cmd.emit("join", code))
				for o in row.get_children():
					if o is Button: o.custom_minimum_size.x = 76
					elif o is Label and o.custom_minimum_size.x > 100: o.custom_minimum_size.x = 70

func set_net(n: Dictionary) -> void:
	n["status"] = _words(str(n.get("status", ""))); super(n)

# ---- results ----
func set_result(res: Dictionary) -> void:
	super(res); _res = res; _show_next = res.get("six") is Dictionary

func _table(heads: Array, rows: Array) -> GridContainer:      # heads: [title, right-aligned]; rows: [me, colour, cells]
	var g := GridContainer.new(); g.columns = heads.size() + 1; g.add_theme_constant_override("h_separation", 9); g.add_theme_constant_override("v_separation", 1); g.size_flags_horizontal = Control.SIZE_EXPAND_FILL; g.mouse_filter = Control.MOUSE_FILTER_IGNORE
	g.add_child(Control.new())
	for h in heads:
		var l := _label(h[0], 13, DIM); l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT if h[1] else HORIZONTAL_ALIGNMENT_LEFT; g.add_child(l)
	for r in rows:
		var dot := ColorRect.new(); dot.color = Color.html(str(r[1])); dot.custom_minimum_size = Vector2(9, 9); dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER; dot.mouse_filter = Control.MOUSE_FILTER_IGNORE; g.add_child(dot)
		for i in heads.size():
			var l := _label(str(r[2][i]), 16, Color(1, 0.82, 0.3) if r[0] else Color(0.9, 0.92, 0.95)); l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT if heads[i][1] else HORIZONTAL_ALIGNMENT_LEFT
			if i == 1:
				l.size_flags_horizontal = Control.SIZE_EXPAND_FILL; l.clip_text = true
			g.add_child(l)
	return g

func _results() -> void:
	var tw = _res.get("tut")
	if tw is Dictionary:
		var good := str(tw.get("over", "")) == "done"
		_box.add_child(_label(str(tw.get("title", "")), 15, AMBER)); _box.add_child(_label("Lesson complete" if good else "Not this time", 40, Color(0.29, 0.87, 0.5) if good else AMBER))
		if str(tw.get("note", "")) != "": _box.add_child(_label(str(tw.note), 20, Color.WHITE, true))
		for l in tw.get("fb", []): _box.add_child(_label(str(l), 17, Color(0.86, 0.88, 0.92), true))
		_box.add_child(_label("Next:  %s" % str(tw.next) if tw.get("next") != null else "That was the last lesson. You are ready to race.", 17, Color(0.65, 0.8, 1.0))); return
	if not _res.has("title"): return
	var six = _res.get("six"); var hub: bool = six is Dictionary and bool(six.hub)
	_box.add_child(_label(str(_res.title), 40))
	var cols := HBoxContainer.new(); cols.add_theme_constant_override("separation", 26)
	var side := VBoxContainer.new(); side.size_flags_horizontal = Control.SIZE_EXPAND_FILL; side.add_theme_constant_override("separation", 5)
	if hub: _box.add_child(_label(str(six.hubHead), 20, AMBER))
	else:
		_box.add_child(_label(str(_res.event) + "  ·  " + str(_res.mine), 17, AMBER, true))
		var tc := bool(_res.timeCol); var bare := bool(_res.get("bare", false)); var heads := [["#", true], ["Team", false]]
		if not bare: heads.append(["Time" if tc else "Laps", true])
		if not bare and not tc: heads.append(["Points", true])
		heads.append(["To overall", true]); var rows: Array = []
		for r in _res.rows:
			var cells := [int(r.pos), "%d  %s" % [int(r.num), str(r.name)]]
			if not bare: cells.append(r.a)
			if not bare and not tc: cells.append(r.b)
			cells.append(r.c); rows.append([bool(r.me), r.color, cells])
		var tb := _table(heads, rows); tb.size_flags_stretch_ratio = 1.35; cols.add_child(tb)
	if six is Dictionary:
		var srows: Array = []
		for r in six.stRows: srows.append([bool(r.me), r.color, [int(r.pos), "%d  %s" % [int(r.num), str(r.name)], r.laps, r.pts]])
		side.add_child(_label(str(six.stTitle), 17, AMBER)); side.add_child(_table([["#", true], ["Team", false], ["Laps", true], ["Points", true]], srows))
	if not hub:
		var rd := VBoxContainer.new(); rd.add_theme_constant_override("separation", 3); (rd if six is Dictionary else side).add_child(_label("Your riders", 17, AMBER))
		for q in _res.get("riders", []): (rd if six is Dictionary else side).add_child(_label("%s: tank %s at the start, %s at the end" % [str(q.name), str(q.start), str(q.end)], 15, Color(0.86, 0.88, 0.92), true))
		(rd if six is Dictionary else side).add_child(_label(str(_res.get("note", "")), 14, DIM, true))
		cols.add_child(side); _box.add_child(cols)
		if six is Dictionary: _box.add_child(rd)
		else: rd.free()
	else:
		cols.add_child(side); _box.add_child(cols)
	if six is Dictionary:
		_box.add_child(_label(str(six.stNote), 13, DIM, true)); _box.add_child(_label(str(six.tanks), 15, Color(0.86, 0.88, 0.92), true))
