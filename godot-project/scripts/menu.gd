extends Control
## The menus, laid out as the app's: opening screen, what to ride, which event, its settings; and the buttons under the results.
## The wording is the app's own (index.html: EV_INFO, showWiz, showRes).

signal start(opts: Dictionary)
signal after(what: String)      # from the results: "menu" | "pick" | "again"

const EV_INFO := [
	["madison", "Madison", "Both riders, with relays and hand slings. Take laps and win sprints.", "you choose the length"],
	["points", "Points race", "One rider, 50 laps. A sprint every 10 laps; a lap gained is worth 20 points.", "about 9 minutes"],
	["scratch", "Scratch", "One rider, 25 laps. First over the line wins.", "about 5 minutes"],
	["elim", "Elimination", "One rider. Every 3 laps the last rider over the line is out.", "about 6 minutes"],
	["teamelim", "Team elimination", "Both riders. Every 10 laps the last team over the line is out.", "about 17 minutes"],
	["flying", "Flying lap", "Pace your partner up to speed for three laps, release them at the line, then ride one timed lap.", "about 1 minute"],
	["tt500", "500 m time trial", "Three laps of wind-up pacing your partner, a release at the line, then three timed laps.", "about 1 minute"],
]
const MINS := ["5", "10", "20", "30", "45", "60"]
## the events the Godot version can run so far; the rest are listed but cannot be started yet
const BUILT := ["madison", "points", "scratch", "elim", "teamelim", "flying", "tt500"]
const NOT_YET := "not in the Godot version yet"
const DIM := Color(0.55, 0.59, 0.65)
const AMBER := Color(0.96, 0.62, 0.04)

var info := {"events": {"madison": {"solo": false, "tt": false, "pick": "R"}, "points": {"solo": true, "tt": false, "pick": "R"}, "scratch": {"solo": true, "tt": false, "pick": "S"},
	"elim": {"solo": true, "tt": false, "pick": "S"}, "teamelim": {"solo": false, "tt": false, "pick": "R"}, "flying": {"solo": false, "tt": true, "pick": "S"}, "tt500": {"solo": false, "tt": true, "pick": "S"}},
	"S": "Van Aerde", "R": "Lindqvist"}
var step := ""
var wiz := {"mode": "madison", "mins": "5", "rider": "R", "crash": true}
var _card: PanelContainer
var _box: VBoxContainer
var _bar: HBoxContainer

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT); mouse_filter = Control.MOUSE_FILTER_IGNORE
	var centre := CenterContainer.new(); centre.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT); centre.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(centre)
	_card = PanelContainer.new(); _card.custom_minimum_size = Vector2(1040, 0)
	var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.07, 0.085, 0.115, 0.94); sb.set_corner_radius_all(18); sb.set_content_margin_all(34)
	sb.border_color = Color(1, 1, 1, 0.08); sb.set_border_width_all(1)
	_card.add_theme_stylebox_override("panel", sb); centre.add_child(_card)
	_box = VBoxContainer.new(); _box.add_theme_constant_override("separation", 14); _card.add_child(_box)
	# the buttons under the results
	_bar = HBoxContainer.new(); _bar.add_theme_constant_override("separation", 14); _bar.alignment = BoxContainer.ALIGNMENT_CENTER
	add_child(_bar); _bar.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE); _bar.offset_top = -92; _bar.offset_bottom = -40
	_bar.add_child(_btn("Main menu", func() -> void: after.emit("menu")))
	_bar.add_child(_btn("Choose another event", func() -> void: after.emit("pick")))
	_bar.add_child(_btn("Race again  >", func() -> void: after.emit("again"), true))
	show_step("")

func _flat(c: Color, rad := 12, border := Color(0, 0, 0, 0), pad := 16) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new(); sb.bg_color = c; sb.set_corner_radius_all(rad); sb.set_content_margin_all(pad)
	if border.a > 0.0:
		sb.border_color = border; sb.set_border_width_all(2)
	return sb

func _skin(b: Button, primary := false, rad := 12, pad := 16) -> void:
	var base := Color(0.15, 0.39, 0.92) if primary else Color(0.13, 0.165, 0.21)
	b.add_theme_stylebox_override("normal", _flat(base, rad, Color(1, 1, 1, 0.10), pad))
	b.add_theme_stylebox_override("hover", _flat(base.lightened(0.12), rad, Color(1, 1, 1, 0.35), pad))
	b.add_theme_stylebox_override("pressed", _flat(base.lightened(0.2), rad, Color(1, 1, 1, 0.5), pad))
	b.add_theme_stylebox_override("focus", _flat(Color(0, 0, 0, 0), rad, AMBER, pad))
	b.add_theme_stylebox_override("disabled", _flat(Color(0.10, 0.115, 0.14, 0.8), rad, Color(1, 1, 1, 0.04), pad))
	b.add_theme_color_override("font_disabled_color", Color(1, 1, 1, 0.35))

func _btn(text: String, cb: Callable, primary := false) -> Button:
	var b := Button.new(); b.text = text; b.add_theme_font_size_override("font_size", 20); b.custom_minimum_size = Vector2(0, 50)
	_skin(b, primary, 10, 14); b.pressed.connect(cb); return b

func _label(text: String, size: int, c := Color.WHITE, wrap := false) -> Label:
	var l := Label.new(); l.text = text; l.add_theme_font_size_override("font_size", size); l.add_theme_color_override("font_color", c)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return l

## a big choice: name, a line about it, and a small note
func _tile(name: String, text: String, chip: String, cb: Callable, on := true) -> Button:
	var b := Button.new(); b.size_flags_horizontal = Control.SIZE_EXPAND_FILL; b.custom_minimum_size = Vector2(0, 172); _skin(b)
	b.disabled = not on
	if on:
		b.pressed.connect(cb)
	else:
		b.focus_mode = Control.FOCUS_NONE
	var m := MarginContainer.new(); m.set_anchors_preset(Control.PRESET_FULL_RECT); m.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for s in ["left", "right"]: m.add_theme_constant_override("margin_" + s, 18)
	for s in ["top", "bottom"]: m.add_theme_constant_override("margin_" + s, 14)
	b.add_child(m)
	var v := VBoxContainer.new(); v.mouse_filter = Control.MOUSE_FILTER_IGNORE; v.add_theme_constant_override("separation", 5); m.add_child(v)
	var a := 1.0 if on else 0.42
	v.add_child(_label(name, 24, Color(1, 1, 1, a)))
	var t := _label(text, 15, Color(0.78, 0.81, 0.86, a), true); t.size_flags_vertical = Control.SIZE_EXPAND_FILL; v.add_child(t)
	if chip != "":
		v.add_child(_label(chip if on else NOT_YET, 13, AMBER if on else Color(0.75, 0.78, 0.83, 0.75)))
	return b

func _grid(cols: int, tiles: Array) -> GridContainer:
	var g := GridContainer.new(); g.columns = cols; g.add_theme_constant_override("h_separation", 14); g.add_theme_constant_override("v_separation", 14)
	for t in tiles: g.add_child(t)
	return g

## a row of settings: what it is, a line of small print, and the choices
func _setrow(title: String, small: String, key: String, opts: Array, cur: String) -> Control:
	var row := HBoxContainer.new(); row.add_theme_constant_override("separation", 20)
	var left := VBoxContainer.new(); left.size_flags_horizontal = Control.SIZE_EXPAND_FILL; left.add_theme_constant_override("separation", 2)
	left.add_child(_label(title, 20)); left.add_child(_label(small, 14, DIM, true)); row.add_child(left)
	var seg := HBoxContainer.new(); seg.add_theme_constant_override("separation", 6); seg.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var grp := ButtonGroup.new()
	for o in opts:
		var b := Button.new(); b.text = str(o[1]); b.toggle_mode = true; b.button_group = grp; b.add_theme_font_size_override("font_size", 17); b.custom_minimum_size = Vector2(0, 44)
		_skin(b, false, 9, 12); b.add_theme_stylebox_override("pressed", _flat(Color(0.15, 0.39, 0.92), 9, Color(1, 1, 1, 0.4), 12))
		b.button_pressed = str(o[0]) == cur
		var val := str(o[0])
		b.pressed.connect(func() -> void: wiz[key] = (val == "1") if key == "crash" else val)
		seg.add_child(b)
	row.add_child(seg)
	return row

func _head(title: String, sub: String, with_back: bool) -> void:
	var top := HBoxContainer.new(); top.add_theme_constant_override("separation", 20)
	if with_back:
		var bk := _btn("<  Back", back); bk.size_flags_vertical = Control.SIZE_SHRINK_CENTER; top.add_child(bk)
	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", 2); v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.add_child(_label(title, 40)); v.add_child(_label(sub, 17, DIM, true)); top.add_child(v)
	_box.add_child(top)

func _one_rider(m: String) -> bool:
	var e: Dictionary = info.events.get(m, {})
	return bool(e.get("solo", false)) or bool(e.get("tt", false))

func show_step(s: String) -> void:
	step = s
	for c in _box.get_children():
		_box.remove_child(c); c.queue_free()
	_card.visible = s != "" and s != "results"; _bar.visible = s == "results"
	_card.reset_size()
	var first: Control = null
	match s:
		"results":
			first = _bar.get_child(2)
		"home":
			_head("Six Days of Ghent", "Track racing on the boards of the Kuipke: ride for team 7 against eleven other pairs.", false)
			var a := _tile("Single player", "One event, one night, or the whole Six Days against eleven other teams.", "start here", func() -> void: show_step("type"))
			_box.add_child(_grid(2, [a, _tile("Multiplayer", "Two players on two devices: share a team, or ride a team each.", "needs two phones or laptops", Callable(), false)]))
			_box.add_child(_label("Godot build. The race engine underneath is the same one as the app.   F for full screen.", 14, DIM))
			first = a
		"type":
			_head("Single player", "What would you like to ride?", true)
			var a2 := _tile("Single event", "One race. Pick any of the seven events and ride it straight away.", "1 to 70 minutes", func() -> void: show_step("event"))
			_box.add_child(_grid(2, [a2, _tile("Multi-event", "A full night of racing or the whole Six Days, with a running classification.", "save and come back between races", Callable(), false)]))
			first = a2
		"event":
			_head("Single event", "Choose a race.", true)
			var tiles: Array = []
			for e in EV_INFO:
				var key: String = e[0]
				var t := _tile(e[1], e[2], e[3], func() -> void: _pick(key), BUILT.has(key))
				tiles.append(t)
				if first == null and BUILT.has(key): first = t
			_box.add_child(_grid(3, tiles))
		"setup":
			var m: String = wiz.mode
			var E: Array = EV_INFO.filter(func(x: Array) -> bool: return x[0] == m)[0]
			_head(E[1], E[2], true)
			if m == "madison":
				_box.add_child(_setrow("Length", "So many minutes on the clock, then 50 laps to the finish", "mins", MINS.map(func(x: String) -> Array: return [x, x + " min"]), str(wiz.mins)))
			var one := _one_rider(m); var tt := bool(info.events.get(m, {}).get("tt", false))
			var small := "Your other rider waits in the relay lane for the first change"
			if one: small = "Rides the timed laps. You start on your other rider, pacing the three wind-up laps" if tt else "Only one of your pair rides this event"
			_box.add_child(_setrow("Your rider" if one else "Rider who starts", small, "rider", [["S", "Sprinter — " + str(info.S)], ["R", "Roller — " + str(info.R)]], str(wiz.rider)))
			_box.add_child(_setrow("Crashes", "Touching wheels can bring riders down", "crash", [["1", "On"], ["0", "Off"]], "1" if wiz.crash else "0"))
			var foot := HBoxContainer.new(); foot.add_theme_constant_override("separation", 20)
			var note := _label("W / S effort, A / D steer, Space sprint" + (", X release" if tt else "" if one else ", R change, X sling") + ". Pause any time for the full controls.", 14, DIM, true)
			note.size_flags_horizontal = Control.SIZE_EXPAND_FILL; note.size_flags_vertical = Control.SIZE_SHRINK_CENTER; foot.add_child(note)
			var go := _btn("Start race  >", _go, true); go.custom_minimum_size = Vector2(220, 56); foot.add_child(go)
			_box.add_child(foot)
			first = go
	if first != null: first.grab_focus.call_deferred()
	else:
		var fo := get_viewport().gui_get_focus_owner() if is_inside_tree() else null
		if fo != null: fo.release_focus()

func _pick(key: String) -> void:
	wiz.mode = key; wiz.rider = str(info.events.get(key, {}).get("pick", "R")); show_step("setup")

func _go() -> void:
	var m: String = wiz.mode
	start.emit({"event": m, "minutes": int(wiz.mins) if m == "madison" else 0, "night": 1, "startRider": wiz.rider, "crashes": bool(wiz.crash)})

func back() -> void:
	match step:
		"type": show_step("home")
		"event": show_step("type")
		"setup": show_step("event")
