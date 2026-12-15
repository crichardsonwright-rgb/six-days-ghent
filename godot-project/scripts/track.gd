extends Node3D
## The velodrome hall: boards, stands, crowd, infield, roof lights. Built in code from the engine's track shape.

const DS := 0.5
const SPONSORS := ["MAYO DE KUIP", "FRITUUR ZESDAAGSE", "BROUWERIJ 'T VLIEGWIEL", "KOFFIE LEIEKANT", "BAKKERIJ DE PISTE", "RADIO KUIPKE",
	"CAFE DE AFLOSSING", "DAKWERKEN PLOEGMAAT", "VLAAMSE MOSTERD CO", "TAXI ROND DE PISTE", "SLAGERIJ 'T SPRINTJE", "DRUKKERIJ DERNY"]

func _ready() -> void:
	_build_track(); _build_boards(); _build_stands(); _build_infield(); _build_crowd(); _build_roof(); _build_lights()

func _grid(rows: Array, vs: PackedFloat32Array, ss: PackedFloat32Array, hint_up: bool) -> ArrayMesh:
	var n := rows.size(); var m := vs.size()
	var verts := PackedVector3Array(); var norms := PackedVector3Array(); var uvs := PackedVector2Array(); var idx := PackedInt32Array()
	for i in n:
		for j in m:
			var p: Vector3 = rows[i][j]
			var du: Vector3 = rows[min(i + 1, n - 1)][j] - rows[max(i - 1, 0)][j]
			var dv: Vector3 = rows[i][min(j + 1, m - 1)] - rows[i][max(j - 1, 0)]
			var nn := du.cross(dv).normalized()
			var hint := Vector3.UP if hint_up else (Vector3(clampf(p.x, -Geo.A, Geo.A), p.y, 0.0) - p)
			if nn.dot(hint) < 0.0: nn = -nn
			verts.append(p); norms.append(nn); uvs.append(Vector2(ss[i], vs[j]))
	for i in n - 1:
		for j in m - 1:
			var a := i * m + j; var b := a + m
			idx.append_array([a, b, a + 1, a + 1, b, b + 1])
	var arr := []; arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = verts; arr[Mesh.ARRAY_NORMAL] = norms; arr[Mesh.ARRAY_TEX_UV] = uvs; arr[Mesh.ARRAY_INDEX] = idx
	var mesh := ArrayMesh.new(); mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	return mesh

func _lap_rows(profile: Callable, step := DS) -> Array:
	var rows := []; var ss := PackedFloat32Array()
	var n := int(round(Geo.LAP / step))
	for i in n + 1:
		var s := i * step
		rows.append(profile.call(minf(s, Geo.LAP - 0.0001) if i == n else s)); ss.append(s)
	return [rows, ss]

func _add(mesh: Mesh, mat: Material, shadow := false) -> MeshInstance3D:
	var mi := MeshInstance3D.new(); mi.mesh = mesh; mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi); return mi

func _flat(c: Color, rough := 0.9, emit := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new(); m.albedo_color = c; m.roughness = rough; m.cull_mode = BaseMaterial3D.CULL_DISABLED
	if emit > 0.0: m.emission_enabled = true; m.emission = c; m.emission_energy_multiplier = emit
	return m

func _build_track() -> void:
	var hs := PackedFloat32Array([-0.16, -0.08, 0.0])
	for k in range(1, 13): hs.append(k / 12.0)
	var r := _lap_rows(func(s: float) -> Array:
		var row := []
		for h in hs: row.append(Geo.pos3(s, h))
		return row)
	var mat := ShaderMaterial.new(); mat.shader = load("res://scripts/track.gdshader")
	_add(_grid(r[0], hs, r[1], true), mat)

func _build_boards() -> void:
	var r := _lap_rows(func(s: float) -> Array:
		var t := Geo.pos3(s, 1.0)
		return [t, t + Vector3.UP * 1.0])
	var mat := ShaderMaterial.new(); mat.shader = load("res://scripts/boards.gdshader")
	_add(_grid(r[0], PackedFloat32Array([0.0, 1.0]), r[1], false), mat)
	var n := 20
	for i in n:
		var s := (i + 0.5) * Geo.LAP / n
		if Geo.bendness(s - 3.5) > 0.02 or Geo.bendness(s + 3.5) > 0.02: continue
		var l := Label3D.new(); l.text = SPONSORS[i % SPONSORS.size()]
		l.font_size = 96; l.pixel_size = 0.0046; l.width = 4000.0; l.outline_size = 0; l.modulate = Color(0.08, 0.09, 0.12) if i % 2 == 0 else Color(0.97, 0.97, 0.95)
		l.shaded = false; l.double_sided = false
		add_child(l)
		var p := Geo.pos3(s, 1.0) + Vector3.UP * 0.5 - Geo.outward(s) * (0.06 + 0.3 * Geo.bendness(s))
		l.look_at_from_position(p, p + Geo.outward(s), Vector3.UP)

func _build_stands() -> void:
	var r := _lap_rows(func(s: float) -> Array:
		var st := Geo.pos3(s, 1.0) + Vector3.UP * 1.0; var o := Geo.outward(s)
		var f := st + o * 11.0 + Vector3.UP * 6.5
		return [st, f, f + Vector3.UP * 7.0], 2.0)
	_add(_grid(r[0], PackedFloat32Array([0.0, 1.0, 2.0]), r[1], false), _flat(Color(0.07, 0.08, 0.11)))

func _build_infield() -> void:
	var r := _lap_rows(func(s: float) -> Array:
		var p := Geo.pos3(s, -0.16)
		return [p, Vector3(clampf(p.x, -Geo.A, Geo.A), 0.0, 0.0)], 2.0)
	_add(_grid(r[0], PackedFloat32Array([0.0, 1.0]), r[1], true), _flat(Color(0.22, 0.26, 0.33), 0.7))
	# the famous middle: tables and people having a night out
	var rng := RandomNumberGenerator.new(); rng.seed = 99
	var people := MultiMesh.new(); people.transform_format = MultiMesh.TRANSFORM_3D; people.use_colors = true
	var cap := CylinderMesh.new(); cap.top_radius = 0.17; cap.bottom_radius = 0.2; cap.height = 1.45; cap.radial_segments = 7; cap.rings = 0
	people.mesh = cap; people.instance_count = 260
	var heads := MultiMesh.new(); heads.transform_format = MultiMesh.TRANSFORM_3D; heads.use_colors = true
	var hs := SphereMesh.new(); hs.radius = 0.12; hs.height = 0.24; hs.radial_segments = 8; hs.rings = 4
	heads.mesh = hs; heads.instance_count = 260
	var tables := MultiMesh.new(); tables.transform_format = MultiMesh.TRANSFORM_3D
	var cyl := CylinderMesh.new(); cyl.top_radius = 0.45; cyl.bottom_radius = 0.08; cyl.height = 1.1; cyl.radial_segments = 10
	tables.mesh = cyl; tables.instance_count = 26
	var spots: Array[Vector3] = []
	for i in tables.instance_count:
		var p := _infield_point(rng, 6.0); spots.append(p)
		tables.set_instance_transform(i, Transform3D(Basis(), p + Vector3.UP * 0.55))
	for i in people.instance_count:
		var p: Vector3
		if i < 150:
			var a := rng.randf() * TAU
			p = spots[i % spots.size()] + Vector3(cos(a), 0, sin(a)) * rng.randf_range(0.7, 1.1)
		else: p = _infield_point(rng, 4.5)
		var sc := rng.randf_range(0.92, 1.08)
		people.set_instance_transform(i, Transform3D(Basis().scaled(Vector3(1, sc, 1)), p + Vector3.UP * 0.725 * sc))
		heads.set_instance_transform(i, Transform3D(Basis(), p + Vector3.UP * (1.58 * sc)))
		heads.set_instance_color(i, Color.from_hsv(0.07, rng.randf_range(0.25, 0.5), rng.randf_range(0.5, 0.9)))
		people.set_instance_color(i, Color.from_hsv(rng.randf(), rng.randf_range(0.15, 0.6), rng.randf_range(0.35, 0.85)))
	var pm := StandardMaterial3D.new(); pm.vertex_color_use_as_albedo = true; pm.roughness = 0.95
	var mi := MultiMeshInstance3D.new(); mi.multimesh = people; mi.material_override = pm; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(mi)
	var hi := MultiMeshInstance3D.new(); hi.multimesh = heads; hi.material_override = pm; hi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(hi)
	var ti := MultiMeshInstance3D.new(); ti.multimesh = tables; ti.material_override = _flat(Color(0.9, 0.88, 0.8), 0.6); add_child(ti)

func _infield_point(rng: RandomNumberGenerator, margin: float) -> Vector3:
	var rad := Geo.R_BEND - 0.16 * Geo.W - margin
	for k in 50:
		var p := Vector3(rng.randf_range(-Geo.A - rad, Geo.A + rad), 0.0, rng.randf_range(-rad, rad))
		var c := Vector3(clampf(p.x, -Geo.A, Geo.A), 0.0, 0.0)
		if p.distance_to(c) < rad: return p
	return Vector3.ZERO

func _build_crowd() -> void:
	var rng := RandomNumberGenerator.new(); rng.seed = 7
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = true
	var box := BoxMesh.new(); box.size = Vector3(0.44, 0.6, 0.3)
	mm.mesh = box; mm.instance_count = 3600
	for i in mm.instance_count:
		var s := rng.randf() * Geo.LAP; var t := float(rng.randi_range(1, 15)) / 16.0
		var st := Geo.pos3(s, 1.0) + Vector3.UP * 1.0; var o := Geo.outward(s)
		var p := st + (o * 11.0 + Vector3.UP * 6.5) * t + Vector3.UP * 0.45
		mm.set_instance_transform(i, Transform3D(Basis.looking_at(o, Vector3.UP), p))
		mm.set_instance_color(i, Color.from_hsv(rng.randf(), rng.randf_range(0.1, 0.55), rng.randf_range(0.18, 0.6)))
	var hm := MultiMesh.new(); hm.transform_format = MultiMesh.TRANSFORM_3D; hm.use_colors = true
	var hsp := SphereMesh.new(); hsp.radius = 0.13; hsp.height = 0.26; hsp.radial_segments = 6; hsp.rings = 3
	hm.mesh = hsp; hm.instance_count = mm.instance_count
	for i in mm.instance_count:
		hm.set_instance_transform(i, Transform3D(Basis(), mm.get_instance_transform(i).origin + Vector3.UP * 0.42))
		hm.set_instance_color(i, Color.from_hsv(0.07, rng.randf_range(0.2, 0.5), rng.randf_range(0.35, 0.75)))
	var pm := StandardMaterial3D.new(); pm.vertex_color_use_as_albedo = true; pm.roughness = 1.0
	var mi := MultiMeshInstance3D.new(); mi.multimesh = mm; mi.material_override = pm
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(mi)
	var hi := MultiMeshInstance3D.new(); hi.multimesh = hm; hi.material_override = pm; hi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(hi)

func _build_roof() -> void:
	var roof := PlaneMesh.new(); roof.size = Vector2(140, 100)
	var r := _add(roof, _flat(Color(0.03, 0.035, 0.05))); r.position = Vector3(0, 17.5, 0); r.rotation_degrees = Vector3(180, 0, 0)
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D
	var box := BoxMesh.new(); box.size = Vector3(1.8, 0.12, 0.5); mm.mesh = box
	var pts: Array[Transform3D] = []
	for i in 34:
		var s := i * Geo.LAP / 34.0
		var p := Geo.pos3(s, 0.5); p.y = 12.5
		pts.append(Transform3D(Basis.looking_at(Geo.forward(s, 0.5), Vector3.UP), p))
	for i in 7:
		for k in [-1, 1]: pts.append(Transform3D(Basis(), Vector3((i - 3) * 6.0, 13.5, k * 4.0)))
	mm.instance_count = pts.size()
	for i in pts.size(): mm.set_instance_transform(i, pts[i])
	var mi := MultiMeshInstance3D.new(); mi.multimesh = mm; mi.material_override = _flat(Color(1.0, 0.93, 0.78), 0.5, 3.5)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(mi)

func _build_lights() -> void:
	var sun := DirectionalLight3D.new(); sun.rotation_degrees = Vector3(-68, 25, 0)
	sun.light_color = Color(1.0, 0.95, 0.86); sun.light_energy = 1.25
	sun.shadow_enabled = true; sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL; sun.directional_shadow_max_distance = 70.0
	sun.shadow_blur = 1.5
	add_child(sun)
	var fill := DirectionalLight3D.new(); fill.rotation_degrees = Vector3(-50, -150, 0); fill.light_color = Color(0.6, 0.7, 1.0); fill.light_energy = 0.35
	add_child(fill)
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR; env.background_color = Color(0.02, 0.025, 0.04)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR; env.ambient_light_color = Color(0.62, 0.66, 0.8); env.ambient_light_energy = 0.55
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true; env.glow_intensity = 0.5; env.glow_bloom = 0.05
	env.fog_enabled = true; env.fog_light_color = Color(0.2, 0.19, 0.2); env.fog_density = 0.006
	var we := WorldEnvironment.new(); we.environment = env; add_child(we)
