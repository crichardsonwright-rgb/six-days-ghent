shader_type spatial;
render_mode cull_disabled;
// advertising boards round the top of the track: alternating panels
void fragment() {
	float panel = floor(UV.x / 8.3);
	float alt = mod(panel, 2.0);
	float k = mod(panel, 5.0);
	vec3 a = k < 1.0 ? vec3(0.93, 0.80, 0.16) : k < 2.0 ? vec3(0.80, 0.16, 0.14) : k < 3.0 ? vec3(0.92) : k < 4.0 ? vec3(0.13, 0.36, 0.66) : vec3(0.12, 0.50, 0.32);
	vec3 col = alt < 0.5 ? a : mix(vec3(0.10, 0.11, 0.15), a, 0.12);
	float edge = smoothstep(0.0, 0.04, fract(UV.x / 8.3)) * smoothstep(1.0, 0.96, fract(UV.x / 8.3));
	col *= mix(0.55, 1.0, edge) * mix(0.8, 1.0, smoothstep(0.0, 0.08, UV.y));
	ALBEDO = col; ROUGHNESS = 0.6; EMISSION = col * 0.18;
}
