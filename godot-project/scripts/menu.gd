extends Control
## The menus, laid out as the app's: opening screen, what to ride, which event, its settings; and the buttons under the results.
## The wording is the app's own (index.html: EV_INFO, showWiz, showRes).

signal start(opts: Dictionary)
signal after(what: String)      # from the results: "menu" | "pick" | "again", and in a programme "next" | "quit"
signal load_save                # "Load saved race"
signal net_cmd(what: String, arg: String)      # the Multiplayer screen: "host" | "join" (with the code) | "leave"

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
## head to head: every event. In a time trial each team rides alone, so the two of you take turns: the host first, the other watching
const H2H_EV := [["madison", "Madison"], ["points", "Points"], ["scratch", "Scratch"], ["elim", "Elimination"], ["teamelim", "Team elim."], ["flying", "Flying lap"], ["tt500", "500 m TT"]]
const KIND := {"red": Color(0.94, 0.27, 0.27), "green": Color(0.13, 0.77, 0.37), "amber": Color(0.96, 0.62, 0.04)}
const DIM := Color(0.55, 0.59, 0.65)
const AMBER := Color(0.96, 0.62, 0.04)

var info := {"events": {"madison": {"solo": false, "tt": false, "pick": "R"}, "points": {"solo": true, "tt": false, "pick": "R"}, "scratch": {"solo": true, "tt": false, "pick": "S"},
	"elim": {"solo": true, "tt": false, "pick": "S"}, "teamelim": {"solo": false, "tt": false, "pick": "R"}, "flying": {"solo": false, "tt": true, "pick": "S"}, "tt500": {"solo": false, "tt": true, "pick": "S"}},
	"S": "Van Aerde", "R": "Lindqvist"}
## the multi-event programmes (the app's PROG_INFO, handed over by the bridge) and the line describing the saved one, if there is one
var prog := {"info": {"night-short": ["One Night at the Six — short", "The final night in about an hour: eight events, opening with a 3-minute Madison and closing with an 8-minute one.", "about 1 hour · save between races"]}, "save": null}
var next_rider := "R"           # the rider picked for the next race of a programme
var step := ""
var wiz := {"mode": "madison", "mins": "5", "rider": "R", "crash": true, "from": "event"}
var _card: PanelContainer
var _box: VBoxContainer
var _bar: HBoxContainer
var _foot: PanelContainer
var _next: VBoxContainer
## two players: what the link says (the bridge's SD.net(), handed on by main.gd) and the parts of the Multiplayer screen that follow it
var net := {"mode": "solo", "status": "Not linked yet. One laptop clicks Host and reads out the code; the other types it in and clicks Join.", "kind": "", "code": "", "linked": false}
var _mp := {}
var _res_guest := false
var _res_first: Control = null      # the button that has the focus under a lesson's result
var _tut_from := "home"         # where the lesson list was opened from: "home" or "mp"

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT); mouse_filter = Control.MOUSE_FILTER_IGNORE
	var centre := CenterContainer.new(); centre.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT); centre.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(centre)
	_card = PanelContainer.new(); _card.custom_minimum_size = Vector2(1040, 0)
	var sb := StyleBoxFlat.new(); sb.bg_color = Color(0.07, 0.085, 0.115, 0.94); sb.set_corner_radius_all(18); sb.set_content_margin_all(34)
	sb.border_color = Color(1, 1, 1, 0.08); sb.set_border_width_all(1)
	_card.add_theme_stylebox_override("panel", sb); centre.add_child(_card)
	_box = VBoxContainer.new(); _box.add_theme_constant_override("separation", 14); _card.add_child(_box)
	# the buttons under the results
	# under the results: in a programme, what comes next (the next race, the night's events, who rides it), then the buttons
	_foot = PanelContainer.new(); add_child(_foot)
	_foot.anchor_left = 0.5; _foot.anchor_right = 0.5; _foot.anchor_top = 1.0; _foot.anchor_bottom = 1.0
	_foot.grow_horizontal = Control.GROW_DIRECTION_BOTH; _foot.grow_vertical = Control.GROW_DIRECTION_BEGIN; _foot.offset_bottom = -26
	var fv := VBoxContainer.new(); fv.add_theme_constant_override("separation", 10); _foot.add_child(fv)
	_next = VBoxContainer.new(); _next.add_theme_constant_override("separation", 8); fv.add_child(_next)
	_bar = HBoxContainer.new(); _bar.add_theme_constant_override("separation", 14); _bar.alignment = BoxContainer.ALIGNMENT_CENTER; fv.add_child(_bar)
	set_result({})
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
	_card.visible = s != "" and s != "results"; _foot.visible = s == "results"
	_card.reset_size()
	var first: Control = null
	match s:
		"results":
			first = _bar.get_child(_bar.get_child_count() - 1)
			if _res_first != null and is_instance_valid(_res_first): first = _res_first
			if _res_guest: first = null      # the guest's only button is Leave: Enter must not press it by habit
		"home":
			_head("Six Days of Ghent", "Track racing on the boards of the Kuipke: ride for team 7 against eleven other pairs.", false)
			var a := _tile("Single player", "One event, one night, or the whole Six Days against eleven other teams.", "start here", func() -> void: show_step("type"))
			var tu := _tile("Tutorial", "New to the boards? Eight short lessons on the basics and five on tactics. Each one stops to show you one thing at a time, then gives you a task to pass.", "about 15 minutes in all", func() -> void: _tut_from = "home"; show_step("tutorial"))
			_box.add_child(_grid(3, [a, _tile("Multiplayer", "Two players on two devices: share a team, or ride a team each.", "needs two laptops", func() -> void: show_step("mp")), tu]))
			_load_tile()
			_box.add_child(_label("Godot build. The race engine underneath is the same one as the app.   F for full screen.", 14, DIM))
			first = a
		"type":
			_head("Single player", "What would you like to ride?", true)
			var a2 := _tile("Single event", "One race. Pick any of the seven events and ride it straight away.", "1 to 70 minutes", func() -> void: show_step("event"))
			_box.add_child(_grid(2, [a2, _tile("Multi-event", "A full night of racing or the whole Six Days, with a running classification.", "save and come back between races", func() -> void: show_step("prog"))]))
			_load_tile()
			first = a2
		"prog":
			_head("Multi-event", "Each night runs eight events, opening and closing with a Madison. Every event pays into the overall classification.", true)
			var pt: Array = []
			for k in prog.info:
				var pk: String = k; var P: Array = prog.info[k]
				var t3 := _tile(str(P[0]), str(P[1]), str(P[2]), func() -> void: _pick(pk))
				t3.custom_minimum_size.y = 150; pt.append(t3)
				if first == null: first = t3
			_box.add_child(_grid(2, pt))
			_load_tile()
		"event":
			_head("Single event", "Choose a race.", true)
			var tiles: Array = []
			for e in EV_INFO:
				var key: String = e[0]
				var t := _tile(e[1], e[2], e[3], func() -> void: _pick(key), BUILT.has(key))
				tiles.append(t)
				if first == null and BUILT.has(key): first = t
			_box.add_child(_grid(3, tiles))
		"mp":
			first = _mp_screen()
		"tutorial":
			var linked := str(net.get("mode", "solo")) == "host" and bool(net.get("linked", false))
			_head("Tutorial", "Each lesson is a short scene in steps: a card to read, then a task to pass. Pass every task to complete the lesson. Take them in order, or pick one." + (" You are linked: your rival rides each lesson with you, with their own tasks." if linked else ""), true)
			var lt: Array = []; var n_tac := 0
			for L in info.get("lessons", []):
				if str(L.get("sect", "basics")) != "basics":
					n_tac += 1; continue
				var li := int(L.i)
				var t4 := _tile("%d  ·  %s" % [int(L.get("no", li + 1)), str(L.title)], str(L.line), str(L.mins), func() -> void: _go_tut(li))
				t4.custom_minimum_size.y = 128; lt.append(t4)
				if first == null: first = t4
			_box.add_child(_grid(3, lt))
			if n_tac > 0:
				var tt := _tile("Tactics", "Once you can ride: %d more lessons on how races are won. Chasing, marking, counter-attacking, working in a group, and sitting on." % n_tac, "about 7 minutes in all", func() -> void: show_step("tactics"))
				tt.custom_minimum_size.y = 112; _box.add_child(tt)
		"tactics":
			# the second set of lessons: the opening words, then one tile a tactic
			var intro := ""
			for p in info.get("tactics", []): intro += ("" if intro == "" else " ") + str(p)
			_head("Tactics", intro, true)
			var tl: Array = []
			for L in info.get("lessons", []):
				if str(L.get("sect", "basics")) != "tactics": continue
				var li2 := int(L.i)
				var t5 := _tile("%d  ·  %s" % [int(L.get("no", 1)), str(L.title)], str(L.line), str(L.mins), func() -> void: _go_tut(li2))
				t5.custom_minimum_size.y = 150; tl.append(t5)
				if first == null: first = t5
			_box.add_child(_grid(3, tl))
		"setup":
			var m: String = wiz.mode
			if prog.info.has(m):
				# a programme: only crashes to set here; the rider is chosen before each event
				var P2: Array = prog.info[m]
				_head(str(P2[0]), str(P2[1]), true)
				_box.add_child(_setrow("Crashes", "Touching wheels can bring riders down", "crash", [["1", "On"], ["0", "Off"]], "1" if wiz.crash else "0"))
				_box.add_child(_label("Before each one-rider event you choose which of your pair rides it. Your progress is saved on this device after every event.", 15, DIM, true))
				if prog.save != null: _box.add_child(_label("Starting this replaces your saved race (%s)." % str(prog.save), 15, AMBER, true))
				var foot2 := HBoxContainer.new(); foot2.add_theme_constant_override("separation", 20)
				var note2 := _label("W / S effort, A / D steer, Space sprint, R change, X sling. Pause any time for the full controls.", 14, DIM, true)
				note2.size_flags_horizontal = Control.SIZE_EXPAND_FILL; note2.size_flags_vertical = Control.SIZE_SHRINK_CENTER; foot2.add_child(note2)
				var go2 := _btn("Start the first race  >", _go, true); go2.custom_minimum_size = Vector2(280, 56); foot2.add_child(go2)
				_box.add_child(foot2)
				go2.grab_focus.call_deferred()
				return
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
	if first != null: _grab.call_deferred(first)
	else:
		var fo := get_viewport().gui_get_focus_owner() if is_inside_tree() else null
		if fo != null: fo.release_focus()

## The Multiplayer screen (the app's "Two players" block and the race settings under it): the mode, Host and the code, the code box and Join,
## Leave, what the link says, and the host's race settings. Co-op and Practice are listed but cannot be chosen yet.
func _mp_screen() -> Control:
	var m := str(net.get("mode", "solo"))
	_head("Multiplayer", "Two players on two laptops, both on this page. One hosts and sets the race; the other joins with the host's code.", true)
	var mrow := _setrow("Mode", "Co-op and Practice are " + NOT_YET, "mp_mode", [["h2h", "Head to head: a team each"], ["coop", "Co-op: share a team"], ["prac", "Practice"]], "h2h")
	for i in [1, 2]:
		var mb: Button = mrow.get_child(1).get_child(i); mb.disabled = true; mb.focus_mode = Control.FOCUS_NONE
	_box.add_child(mrow)
	var row := HBoxContainer.new(); row.add_theme_constant_override("separation", 14)
	var host := _btn("Host", func() -> void: net_cmd.emit("host", "")); host.custom_minimum_size.x = 110; host.disabled = m != "solo"; row.add_child(host)
	var code := _label(str(net.get("code", "")) if m == "host" else "", 34); code.custom_minimum_size.x = 150; code.size_flags_vertical = Control.SIZE_SHRINK_CENTER; row.add_child(code)
	var gap := Control.new(); gap.size_flags_horizontal = Control.SIZE_EXPAND_FILL; row.add_child(gap)
	var cl := _label("Code", 18, DIM); cl.size_flags_vertical = Control.SIZE_SHRINK_CENTER; row.add_child(cl)
	var box := LineEdit.new(); box.max_length = 4; box.placeholder_text = "abcd"; box.custom_minimum_size = Vector2(120, 50); box.add_theme_font_size_override("font_size", 24); box.alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.keep_editing_on_text_submit = true; box.editable = m == "solo"; box.text = str(net.get("code", "")) if m == "guest" else ""
	box.add_theme_stylebox_override("normal", _flat(Color(0.05, 0.06, 0.09), 10, Color(1, 1, 1, 0.25), 8)); box.add_theme_stylebox_override("focus", _flat(Color(0, 0, 0, 0), 10, AMBER, 8)); box.add_theme_stylebox_override("read_only", _flat(Color(0.10, 0.115, 0.14, 0.8), 10, Color(1, 1, 1, 0.06), 8))
	box.text_submitted.connect(func(t: String) -> void: net_cmd.emit("join", t))
	row.add_child(box)
	var join := _btn("Join", func() -> void: net_cmd.emit("join", box.text)); join.custom_minimum_size.x = 110; join.disabled = m != "solo"; row.add_child(join)
	var leave := _btn("Leave", func() -> void: net_cmd.emit("leave", "")); leave.custom_minimum_size.x = 110; leave.disabled = m == "solo"; row.add_child(leave)
	_box.add_child(row)
	var status := _label(str(net.get("status", "")), 17, KIND.get(str(net.get("kind", "")), Color(0.78, 0.81, 0.86)), true); status.custom_minimum_size.y = 48
	_box.add_child(status)
	_mp = {"mode": m, "status": status, "code": code, "start": null}
	_box.add_child(_label("Race settings", 24))
	if m == "guest":
		_box.add_child(_label("The host sets the race.", 15, DIM))
		return null      # nothing has the focus while waiting: Enter must not press Leave
	if not H2H_EV.any(func(x: Array) -> bool: return x[0] == wiz.mode):
		wiz.mode = "madison"; wiz.rider = "R"
	var ev := str(wiz.mode); var one := _one_rider(ev); var tt := bool(info.events.get(ev, {}).get("tt", false))
	var erow := _setrow("Event", "Time trials: you take turns, the host first, the other watching", "mode", H2H_EV, ev)
	for eb in erow.get_child(1).get_children(): eb.pressed.connect(_mp_event)
	_box.add_child(erow)
	if ev == "madison":
		_box.add_child(_setrow("Length", "So many minutes on the clock, then 50 laps to the finish", "mins", MINS.map(func(x: String) -> Array: return [x, x + " min"]), str(wiz.mins)))
	_box.add_child(_setrow("Your rider" if one else "Rider who starts", ("Rides the timed laps; your other rider paces the wind-up. Your rival times the same kind of rider" if tt else ("Only one of your pair rides this event" if one else "Your other rider waits in the relay lane for the first change") + ". Your rival starts on their Roller"), "rider", [["S", "Sprinter — " + str(info.S)], ["R", "Roller — " + str(info.R)]], str(wiz.rider)))
	_box.add_child(_setrow("Crashes", "Touching wheels can bring riders down", "crash", [["1", "On"], ["0", "Off"]], "1" if wiz.crash else "0"))
	var foot := HBoxContainer.new(); foot.add_theme_constant_override("separation", 20)
	var note := _label("W / S effort, A / D steer, Space sprint" + (", X release" if tt else "" if one else ", R change, X sling") + ". Either of you can pause with P; only the host can start.", 14, DIM, true)
	note.size_flags_horizontal = Control.SIZE_EXPAND_FILL; note.size_flags_vertical = Control.SIZE_SHRINK_CENTER; foot.add_child(note)
	var tb := _btn("Tutorial lessons", func() -> void: _tut_from = "mp"; show_step("tutorial")); tb.custom_minimum_size = Vector2(190, 56); tb.disabled = not (m == "host" and bool(net.get("linked", false))); foot.add_child(tb)
	var go := _btn("Start race  >", _go_mp, true); go.custom_minimum_size = Vector2(220, 56); go.disabled = not (m == "host" and bool(net.get("linked", false))); foot.add_child(go)
	_box.add_child(foot)
	_mp.start = go; _mp["tut"] = tb
	if m == "solo": return host
	return null if go.disabled else go

## another event picked on the Multiplayer screen: its usual rider, and the Length row only for a Madison
func _mp_event() -> void:
	wiz.rider = str(info.events.get(str(wiz.mode), {}).get("pick", "R"))
	show_step.call_deferred("mp")

## the link has something new to say: the status line, the code, and whether the race can be started
func set_net(n: Dictionary) -> void:
	var was := str(net.get("mode", "solo")); net = n
	if step != "mp": return
	if str(n.get("mode", "solo")) != was or not _mp.has("status") or not is_instance_valid(_mp.status):
		show_step("mp"); return
	_mp.status.text = str(n.get("status", "")); _mp.status.add_theme_color_override("font_color", KIND.get(str(n.get("kind", "")), Color(0.78, 0.81, 0.86)))
	_mp.code.text = str(n.get("code", "")) if was == "host" else ""
	if _mp.start != null:
		var can: bool = was == "host" and bool(n.get("linked", false))
		if _mp.start.disabled == can:
			_mp.start.disabled = not can
			if _mp.has("tut") and is_instance_valid(_mp.tut): _mp.tut.disabled = not can
			if can: _grab.call_deferred(_mp.start)

## the list a lesson belongs to: the basics, or the tactics
func tut_step(i: int) -> String:
	for L in info.get("lessons", []):
		if int(L.i) == i and str(L.get("sect", "basics")) == "tactics": return "tactics"
	return "tutorial"

## start a lesson; in a linked game the host's rival rides it too
func _go_tut(i: int) -> void:
	var o := {"tut": i, "startRider": "R"}
	if str(net.get("mode", "solo")) == "host" and bool(net.get("linked", false)): o["h2h"] = true
	start.emit(o)

func _go_mp() -> void:
	var m: String = wiz.mode
	start.emit({"event": m, "minutes": int(wiz.mins) if m == "madison" else 0, "night": 1, "startRider": wiz.rider, "crashes": bool(wiz.crash), "h2h": true})

## give a control the focus a moment later, if it is still there (a screen can be rebuilt twice in one frame when the link changes)
func _grab(c: Variant) -> void:
	if is_instance_valid(c) and c is Control and c.is_inside_tree(): c.grab_focus()

## "Load saved race", with the line saying what was saved: on the opening screen and on the two screens that lead to a programme
func _load_tile() -> void:
	if prog.save == null: return
	var t := _tile("Load saved race", str(prog.save), "", func() -> void: load_save.emit())
	t.custom_minimum_size.y = 92; _box.add_child(t)

## what stands under the results. A single event: the three buttons. A programme: the next race, the events of the night with the ones
## ridden ticked, who rides it (with what is left in each tank), whether the save worked, then "Save and quit" and "Next race".
func set_result(res: Dictionary) -> void:
	for c in _next.get_children():
		_next.remove_child(c); c.queue_free()
	for c in _bar.get_children():
		_bar.remove_child(c); c.queue_free()
	var six = res.get("six")
	_res_guest = str(res.get("mp", "")) == "guest"; _res_first = null
	var tw = res.get("tut")
	if tw is Dictionary:
		# a tutorial lesson: the list, another go, or the next one. In a linked game only the host chooses
		_foot.add_theme_stylebox_override("panel", StyleBoxEmpty.new()); _foot.custom_minimum_size.x = 0; _next.visible = false
		if _res_guest:
			var wl2 := _label("The host starts the next lesson.", 18, AMBER); wl2.size_flags_vertical = Control.SIZE_SHRINK_CENTER; _bar.add_child(wl2)
			var lv2 := _btn("Leave", func() -> void: after.emit("leave")); lv2.focus_mode = Control.FOCUS_NONE; _bar.add_child(lv2)
			return
		var good := str(tw.get("over", "")) == "done"
		_bar.add_child(_btn("All lessons", func() -> void: after.emit("lessons")))
		var again := _btn("Try again", func() -> void: after.emit("again"), not good or tw.get("next") == null); _bar.add_child(again)
		_res_first = again
		if tw.get("next") != null:
			var nb := _btn("Next lesson  >", func() -> void: after.emit("tutnext"), good); _bar.add_child(nb)
			if good: _res_first = nb
		return
	if not (six is Dictionary):
		_foot.add_theme_stylebox_override("panel", StyleBoxEmpty.new()); _foot.custom_minimum_size.x = 0; _next.visible = false
		# two players: only the host starts the next race (the app hides Start on the guest's screen)
		if str(res.get("mp", "")) == "host":
			_bar.add_child(_btn("Multiplayer menu", func() -> void: after.emit("mp")))
			_bar.add_child(_btn("Race again  >", func() -> void: after.emit("again"), true))
			return
		if str(res.get("mp", "")) == "guest":
			var wl := _label("The host starts the next race.", 18, AMBER); wl.size_flags_vertical = Control.SIZE_SHRINK_CENTER; _bar.add_child(wl)
			var lv := _btn("Leave", func() -> void: after.emit("leave")); lv.focus_mode = Control.FOCUS_NONE; _bar.add_child(lv)
			return
		_bar.add_child(_btn("Main menu", func() -> void: after.emit("menu")))
		_bar.add_child(_btn("Choose another event", func() -> void: after.emit("pick")))
		_bar.add_child(_btn("Race again  >", func() -> void: after.emit("again"), true))
		return
	var sb := _flat(Color(0.07, 0.085, 0.115, 0.95), 18, Color(1, 1, 1, 0.08), 18); sb.set_border_width_all(1)
	_foot.add_theme_stylebox_override("panel", sb); _foot.custom_minimum_size.x = 1180; _next.visible = true
	var nx = six.get("next")
	if nx is Dictionary:
		_next.add_child(_label(str(nx.head), 24))
		var strip := HBoxContainer.new(); strip.add_theme_constant_override("separation", 6)
		for e in nx.strip:
			var kind := str(e.s)
			# the app ticks the events ridden; the browser build's font has no tick, so they are green only
			var chip := _label(str(e.t).trim_prefix("✓ "), 14, Color.WHITE if kind == "next" else (Color(0.53, 0.94, 0.67) if kind == "done" else DIM))
			var cs := _flat(Color(0.15, 0.39, 0.92) if kind == "next" else Color(0, 0, 0, 0), 12, Color(0.12, 0.3, 0.2) if kind == "done" else Color(1, 1, 1, 0.14), 6)
			cs.set_border_width_all(1); cs.content_margin_left = 10; cs.content_margin_right = 10
			var pc := PanelContainer.new(); pc.add_theme_stylebox_override("panel", cs); pc.add_child(chip); strip.add_child(pc)
		_next.add_child(strip)
		next_rider = str(nx.want); wiz.rider = next_rider
		var go := _btn(str(nx.btn) + "  >", func() -> void: next_rider = str(wiz.rider); after.emit("next"), true)
		var row := _setrow(str(nx.rl), str(nx.rs), "rider", nx.opts, next_rider)
		for rb in row.get_child(1).get_children(): rb.pressed.connect(func() -> void: go.grab_focus())      # Enter then starts the race, not the rider button again
		_next.add_child(row)
		_next.add_child(_label(str(six.note), 14, DIM, true))
		_bar.add_child(_btn("Save and quit", func() -> void: after.emit("quit")))
		_bar.add_child(go)
	else:
		_next.add_child(_label(str(six.over), 24))
		_bar.add_child(_btn("Main menu", func() -> void: after.emit("quit"), true))

func _pick(key: String) -> void:
	wiz.from = step
	if prog.info.has(key):
		wiz.mode = key; wiz.rider = "R"; show_step("setup"); return
	wiz.mode = key; wiz.rider = str(info.events.get(key, {}).get("pick", "R")); show_step("setup")

func _go() -> void:
	var m: String = wiz.mode
	if prog.info.has(m):
		start.emit({"prog": m, "fresh": true, "startRider": "R", "crashes": bool(wiz.crash)}); return
	start.emit({"event": m, "minutes": int(wiz.mins) if m == "madison" else 0, "night": 1, "startRider": wiz.rider, "crashes": bool(wiz.crash)})

func back() -> void:
	match step:
		"type": show_step("home")
		"mp":
			if str(net.get("mode", "solo")) != "solo": net_cmd.emit("leave", "")
			show_step("home")
		"tutorial": show_step("mp" if _tut_from == "mp" and str(net.get("mode", "solo")) == "host" else "home")
		"tactics": show_step("tutorial")
		"event", "prog": show_step("type")
		"setup": show_step(str(wiz.get("from", "event")))
