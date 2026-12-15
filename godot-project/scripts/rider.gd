class_name Rider
extends Node3D
## One rider and bike, built from simple shapes. Local frame: forward is -Z, up +Y, right +X.

const THIGH := 0.46
const SHIN := 0.46
const CRANK := 0.17
const HIP := Vector2(-0.22, 0.97)      # (forward, up)
const BB := Vector2(0.0, 0.28)

var team_color := Color.WHITE
var number := 1
var phase := 0.0
var is_player := false
var _legs: Array = []       # per side: [thigh, shin, knee, foot, crank]
var _spokes: Node3D
var _rear: Node3D
var _bike: Node3D
var _hide_in_cockpit: Array[Node3D] = []
var up_s := Vector3.UP
var h_s := -1.0
var roll := 0.0

static var _mats := {}
static func mat(c: Color, rough := 0.7, metal := 0.0) -> StandardMaterial3D:
	var key := "%s|%.2f|%.2f" % [c.to_html(), rough, metal]
	if not _mats.has(key):
		var m := StandardMaterial3D.new(); m.albedo_color = c; m.roughness = rough; m.metallic = metal
		_mats[key] = m
	return _mats[key]

static func P(f: float, u: float, r := 0.0) -> Vector3:
	return Vector3(r, u, -f)

static func _basis_y(d: Vector3) -> Basis:
	var y := d.normalized()
	var x := y.cross(Vector3.FORWARD if absf(y.dot(Vector3.FORWARD)) < 0.95 else Vector3.RIGHT).normalized()
	return Basis(x, y, x.cross(y))

func _tube(parent: Node3D, a: Vector3, b: Vector3, rad: float, m: Material, round_ends := true) -> MeshInstance3D:
	var mi := MeshInstance3D.new(); var len := a.distance_to(b)
	if round_ends:
		var c := CapsuleMesh.new(); c.radius = rad; c.height = len + rad * 2.0; c.radial_segments = 8; c.rings = 3; mi.mesh = c
	else:
		var c2 := CylinderMesh.new(); c2.top_radius = rad; c2.bottom_radius = rad; c2.height = len; c2.radial_segments = 8; c2.rings = 0; mi.mesh = c2
	mi.material_override = m; mi.transform = Transform3D(_basis_y(b - a), (a + b) * 0.5)
	parent.add_child(mi); return mi

func _limb(rad: float, m: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new(); var c := CylinderMesh.new(); c.top_radius = rad; c.bottom_radius = rad * 0.8; c.height = 1.0; c.radial_segments = 8; c.rings = 0
	mi.mesh = c; mi.material_override = m; _bike.add_child(mi); return mi

func _ball(parent: Node3D, p: Vector3, rad: float, m: Material, squash := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new(); var s := SphereMesh.new(); s.radius = rad; s.height = rad * 2.0; s.radial_segments = 12; s.rings = 6
	mi.mesh = s; mi.material_override = m; mi.position = p; mi.scale = squash; parent.add_child(mi); return mi

func build() -> void:
	_bike = Node3D.new(); add_child(_bike)
	var jersey := mat(team_color, 0.75)
	var dark := mat(Color(0.07, 0.07, 0.08), 0.5)
	var frame := mat(team_color.darkened(0.25) if not is_player else Color(0.15, 0.38, 0.92), 0.35, 0.3)
	var skin := mat(Color(0.85, 0.66, 0.52), 0.8)
	var shorts := mat(Color(0.06, 0.06, 0.08), 0.8)
	var steel := mat(Color(0.75, 0.76, 0.8), 0.3, 0.8)
	# frame
	_tube(_bike, P(-0.5, 0.34, 0), P(-0.2, 0.92), 0.02, frame)
	_tube(_bike, P(-0.2, 0.92), P(0.4, 0.95), 0.022, frame)
	_tube(_bike, P(0.0, 0.28), P(0.4, 0.93), 0.026, frame)
	_tube(_bike, P(0.0, 0.28), P(-0.2, 0.92), 0.022, frame)
	_tube(_bike, P(-0.5, 0.34), P(0.0, 0.28), 0.016, frame)
	_tube(_bike, P(0.4, 0.97), P(0.5, 0.34), 0.02, dark)
	_tube(_bike, P(-0.2, 0.92), P(-0.22, 1.0), 0.014, dark)
	_ball(_bike, P(-0.24, 1.01), 0.07, dark, Vector3(0.8, 0.3, 2.0))
	# bars: stem, tops, drops
	_tube(_bike, P(0.4, 0.97), P(0.46, 1.0), 0.016, dark)
	_tube(_bike, P(0.46, 1.0, -0.2), P(0.46, 1.0, 0.2), 0.014, dark)
	for sd in [-1.0, 1.0]:
		_tube(_bike, P(0.46, 1.0, sd * 0.2), P(0.55, 0.97, sd * 0.2), 0.014, dark)
		_tube(_bike, P(0.55, 0.97, sd * 0.2), P(0.53, 0.87, sd * 0.2), 0.014, dark)
		_tube(_bike, P(0.53, 0.87, sd * 0.2), P(0.44, 0.85, sd * 0.2), 0.014, dark)
	# wheels: rear disc, front five-spoke
	_rear = Node3D.new(); _rear.position = P(-0.5, 0.34); _bike.add_child(_rear)
	var disc := MeshInstance3D.new(); var dm := CylinderMesh.new(); dm.top_radius = 0.335; dm.bottom_radius = 0.335; dm.height = 0.022; dm.radial_segments = 24
	disc.mesh = dm; disc.rotation = Vector3(0, 0, PI / 2); disc.material_override = mat(Color(0.1, 0.1, 0.12), 0.25, 0.4); _rear.add_child(disc)
	_spokes = Node3D.new(); _spokes.position = P(0.5, 0.34); _bike.add_child(_spokes)
	for w in [_rear, _spokes]:
		var tyre := MeshInstance3D.new(); var tm := TorusMesh.new(); tm.inner_radius = 0.315; tm.outer_radius = 0.345; tm.rings = 28; tm.ring_segments = 6
		tyre.mesh = tm; tyre.rotation = Vector3(0, 0, PI / 2); tyre.material_override = dark; w.add_child(tyre)
	for k in 5:
		var a := k * TAU / 5.0
		_tube(_spokes, Vector3.ZERO, Vector3(0, sin(a), cos(a)) * 0.32, 0.012, steel, false)
	# cranks + legs
	for sd in [-1.0, 1.0]:
		var thigh := _limb(0.07, shorts); var shin := _limb(0.05, skin)
		var knee := _ball(_bike, Vector3.ZERO, 0.062, shorts); var foot := _ball(_bike, Vector3.ZERO, 0.05, dark, Vector3(0.9, 0.7, 2.2))
		var crank := _limb(0.012, steel)
		_legs.append([thigh, shin, knee, foot, crank, sd])
	# body
	var sh := P(0.3, 1.22)
	var torso := _tube(_bike, P(HIP.x, HIP.y + 0.02), sh, 0.15, jersey)
	torso.scale = Vector3(1.15, 1.0, 0.8)
	var hips := _ball(_bike, P(HIP.x, HIP.y), 0.16, shorts, Vector3(1.1, 0.9, 1.0))
	var head := _ball(_bike, P(0.47, 1.27), 0.105, skin)
	var helmet := _ball(_bike, P(0.455, 1.31), 0.125, mat(team_color.lightened(0.15) if not is_player else Color(0.15, 0.38, 0.92), 0.3), Vector3(1.0, 0.72, 1.25))
	_hide_in_cockpit = [torso, hips, head, helmet]
	for sd in [-1.0, 1.0]:
		var el := P(0.36, 1.06, sd * 0.24)
		var ua := _tube(_bike, P(0.28, 1.2, sd * 0.2), el, 0.05, jersey)
		_tube(_bike, el, P(0.53, 0.9, sd * 0.2), 0.04, skin)
		_ball(_bike, P(0.53, 0.89, sd * 0.2), 0.045, dark)
		_hide_in_cockpit.append(ua)
	# number on the back
	var l := Label3D.new(); l.text = str(number); l.font_size = 64; l.pixel_size = 0.0035; l.outline_size = 10
	l.modulate = Color.WHITE if team_color.get_luminance() < 0.6 else Color(0.08, 0.08, 0.1); l.outline_modulate = Color(0, 0, 0, 0.5) if team_color.get_luminance() < 0.6 else Color(1, 1, 1, 0.4)
	l.double_sided = false; l.shaded = false
	_bike.add_child(l)
	var along := (P(0.3, 1.22) - P(HIP.x, HIP.y)).normalized()
	var bn := Vector3(0, -along.z, along.y)
	l.transform = Transform3D(Basis(along.cross(bn), along, bn), P(0.04, 1.095) + bn * 0.185)
	_hide_in_cockpit.append(l)
	_pose(0.0)

func set_cockpit(on: bool) -> void:
	for n in _hide_in_cockpit: n.visible = not on

func _place(mi: MeshInstance3D, a: Vector3, b: Vector3) -> void:
	var d := b - a
	mi.transform = Transform3D(_basis_y(d).scaled_local(Vector3(1, d.length(), 1)), (a + b) * 0.5)

func _pose(ph: float) -> void:
	for leg in _legs:
		var sd: float = leg[5]
		var a := ph + (PI if sd > 0.0 else 0.0)
		var foot2 := Vector2(BB.x + CRANK * cos(a), BB.y + CRANK * sin(a)) + Vector2(-0.03, 0.09)
		var d := foot2 - HIP; var dl := minf(d.length(), THIGH + SHIN - 0.005); var dir := d.normalized()
		var along := (THIGH * THIGH - SHIN * SHIN + dl * dl) / (2.0 * dl)
		var hgt := sqrt(maxf(0.0, THIGH * THIGH - along * along))
		var knee2 := HIP + dir * along + Vector2(-dir.y, dir.x) * hgt
		var hip := P(HIP.x, HIP.y, sd * 0.1); var knee := P(knee2.x, knee2.y, sd * 0.115); var foot := P(foot2.x, foot2.y, sd * 0.11)
		_place(leg[0], hip, knee); _place(leg[1], knee, foot)
		leg[2].position = knee; leg[3].position = foot + Vector3(0, -0.04, -0.03)
		_place(leg[4], P(BB.x, BB.y, sd * 0.07), P(BB.x + CRANK * cos(a), BB.y + CRANK * sin(a), sd * 0.07))

## place on the track; dt smooths the lean and the line so the view does not shake
func update_state(s: float, h: float, v: float, role: int, sprint: bool, dt: float) -> void:
	visible = role <= 2
	if not visible: return
	if h_s < 0.0 or absf(h - h_s) > 0.3: h_s = h
	h_s = lerpf(h_s, h, 1.0 - exp(-dt * (30.0 if is_player else 12.0)))
	var o := Geo.pos3(s, h_s); var f := Geo.forward(s, h_s); var n := Geo.normal(s, h_s)
	var w := 0.3 + 0.78 * Geo.bendness(fposmod(s, Geo.LAP))
	var up := (n * w + Vector3.UP * (1.0 - w)).normalized()
	up_s = up_s.lerp(up, 1.0 - exp(-dt * 9.0)).normalized()
	var right := f.cross(up_s).normalized(); var up2 := right.cross(f).normalized()
	global_transform = Transform3D(Basis(right, up2, -f), o)
	phase = fposmod(phase + v * dt / 7.2 * TAU, TAU * 5.0)
	_pose(-phase)
	_spokes.rotation.x = -phase * 7.2 / (TAU * 0.34) * 1.0
	var target_roll := (sin(phase) * 0.07 if sprint else 0.0)
	if role == 2: target_roll = 1.35
	roll = lerpf(roll, target_roll, 1.0 - exp(-dt * 10.0))
	_bike.rotation.z = roll
