class_name Geo
## Track geometry: the same shape the race engine uses (166 m lap), with the banking of the 3D view.
const LAP := 166.0
const W := 6.0
const R_BEND := 16.0
const STRAIGHT := (LAP - TAU * R_BEND) / 2.0
const A := STRAIGHT / 2.0
const BL := PI * R_BEND

static func bendness(s: float) -> float:
	var b1 := A; var e1 := A + BL; var b2 := A + BL + STRAIGHT; var e2 := A + 2.0 * BL + STRAIGHT
	var t := -99.0
	if s >= b1 - 4.0 and s <= e1 + 4.0: t = minf(s - b1, e1 - s)
	elif s >= b2 - 4.0 and s <= e2 + 4.0: t = minf(s - b2, e2 - s)
	var x := clampf((t + 4.0) / 8.0, 0.0, 1.0)
	return x * x * (3.0 - 2.0 * x)

static func plan(s: float, r: float) -> Vector2:
	if s < A: return Vector2(s, r)
	s -= A
	if s < BL: var t := s / R_BEND; return Vector2(A + r * sin(t), r * cos(t))
	s -= BL
	if s < STRAIGHT: return Vector2(A - s, -r)
	s -= STRAIGHT
	if s < BL: var t2 := s / R_BEND; return Vector2(-A - r * sin(t2), -r * cos(t2))
	s -= BL
	return Vector2(-A + s, r)

## s along the lap (m), h across the track (0 inside .. 1 top; below 0 is the flat apron)
static func pos3(s: float, h: float) -> Vector3:
	s = fposmod(s, LAP)
	var bk := deg_to_rad(22.0 + 26.0 * bendness(s))
	var off: float; var z: float
	if h < 0.0: off = h * W; z = 0.0
	else: off = h * W * cos(bk); z = h * W * sin(bk)
	var p := plan(s, R_BEND + off)
	return Vector3(p.x, z, p.y)

static func forward(s: float, h: float) -> Vector3:
	return (pos3(s + 0.4, h) - pos3(s - 0.4, h)).normalized()

static func normal(s: float, h: float) -> Vector3:
	var t := forward(s, h)
	var ac := pos3(s, h + 0.02) - pos3(s, h - 0.02)
	var n := ac.cross(t).normalized()
	return n if n.y > 0.0 else -n

static func outward(s: float) -> Vector3:
	var d := pos3(s, 1.0) - pos3(s, 0.0); d.y = 0.0
	return d.normalized()
