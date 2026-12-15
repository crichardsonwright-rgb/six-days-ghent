shader_type spatial;
render_mode cull_disabled;
// Pine boards, the measurement lines and the blue band, drawn from position on the track (UV.x metres round the lap, UV.y across).
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float band(float h, float a, float b, float aa) { return smoothstep(a - aa, a + aa, h) * (1.0 - smoothstep(b - aa, b + aa, h)); }
void fragment() {
	float s = UV.x; float h = UV.y;
	float aa = fwidth(h) * 1.2 + 0.0004;
	float strips = 130.0;
	float st = floor(h * strips);
	float seg = floor((s + hash(vec2(st, 3.0)) * 4.0) / 4.0);
	float n = hash(vec2(st, seg));
	vec3 wood = mix(vec3(0.60, 0.42, 0.22), vec3(0.83, 0.65, 0.40), n);
	float fs = fract(h * strips);
	float gap = smoothstep(0.0, 0.10, fs) * smoothstep(1.0, 0.90, fs);
	float fade = clamp(1.0 - fwidth(h * strips) * 0.9, 0.0, 1.0);
	wood *= mix(1.0, mix(0.78, 1.0, gap), fade);
	vec3 col = wood;
	col = mix(col, vec3(0.06, 0.05, 0.05), band(h, 0.030, 0.042, aa));
	col = mix(col, vec3(0.78, 0.12, 0.10), band(h, 0.160, 0.172, aa));
	col = mix(col, vec3(0.12, 0.30, 0.78), band(h, 0.440, 0.452, aa));
	float dash = step(0.5, fract(s / 2.0));
	col = mix(col, vec3(0.93, 0.92, 0.86), band(h, 0.720, 0.730, aa) * dash);
	// finish line
	float ds = min(s, 166.0 - s);
	float fin = (1.0 - smoothstep(0.34, 0.36, ds)) * step(0.0, h);
	col = mix(col, mix(vec3(0.96), vec3(0.05), 1.0 - smoothstep(0.03, 0.05, ds)), fin);
	// the blue band and apron
	col = mix(vec3(0.10, 0.42, 0.72), col, smoothstep(-aa, aa, h));
	ALBEDO = col;
	ROUGHNESS = mix(0.38, 0.55, n);
	SPECULAR = 0.45;
}
