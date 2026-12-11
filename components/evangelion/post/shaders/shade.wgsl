// The shade layer, drawn over the light layer as premultiplied black: the
// lens vignette, measured on the viewport (not the page), and the dark half
// of the film grain. It only ever darkens, and only a little.
struct Shade {
  res: vec2f,
  view: vec2f,
  vignette: f32,
  grain: f32,
  seed: f32,
  pad: f32,
}
@group(0) @binding(0) var<uniform> shade: Shade;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn h(p: vec2f, seed: u32) -> f32 {
  let q = vec2u(vec2i(p) + vec2i(4096));
  return f32(pcg(q.x + pcg(q.y + pcg(seed)))) / 4294967295.0;
}
fn vn(p: vec2f, seed: u32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i, seed), h(i + vec2f(1.0, 0.0), seed), u.x),
             mix(h(i + vec2f(0.0, 1.0), seed), h(i + vec2f(1.0, 1.0), seed), u.x), u.y);
}
fn grain(px: vec2f, seed: f32) -> f32 {
  let s = u32(seed);
  return (vn(px / 1.35, s) + vn(px / 0.9 + vec2f(37.0, 11.0), s + 7u) - 1.0) * 1.6;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let px = floor(uv * shade.res);
  // position in the viewport, -0.5..0.5; the margins above and below keep
  // the edge value so a fast scroll never uncovers an unshaded strip
  let vy = clamp((uv.y * shade.res.y - shade.view.x) / shade.view.y, 0.0, 1.0);
  let q = vec2f(uv.x, vy) - 0.5;
  let aspect = shade.res.x / shade.view.y;
  // 0 at the centre, 1 in the corners, rounder than the frame
  let r = length(q * vec2f(aspect, 1.0)) / length(vec2f(aspect, 1.0) * 0.5);
  let v = shade.vignette * smoothstep(0.35, 1.0, r) * (0.6 + 0.4 * r);
  let g = max(-grain(px, shade.seed), 0.0) * shade.grain;
  let a = clamp(1.0 - (1.0 - v) * (1.0 - g), 0.0, 1.0);
  return vec4f(0.0, 0.0, 0.0, a);
}
