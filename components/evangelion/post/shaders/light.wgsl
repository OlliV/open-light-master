// The light layer, drawn over the page with mix-blend-mode: screen, so black
// is "no change" and nothing here can darken a label. It carries the bloom
// (with a faint colour fringe that grows toward the frame edges, Modern only)
// and the bright half of the film grain. The dark half is in shade.wgsl.
struct Light {
  res: vec2f,
  // top of the viewport inside this canvas, and the viewport's height (px)
  view: vec2f,
  gain: f32,
  grain: f32,
  fringe: f32,
  mono: f32,
  seed: f32,
  pad: vec3f,
}
@group(0) @binding(0) var<uniform> light: Light;
@group(0) @binding(1) var bloom: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn h(p: vec2f, seed: u32) -> f32 {
  let q = vec2u(vec2i(p) + vec2i(4096));
  return f32(pcg(q.x + pcg(q.y + pcg(seed)))) / 4294967295.0;
}
// value noise a little coarser than a pixel: grain clumps, it does not fizz
fn vn(p: vec2f, seed: u32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i, seed), h(i + vec2f(1.0, 0.0), seed), u.x),
             mix(h(i + vec2f(0.0, 1.0), seed), h(i + vec2f(1.0, 1.0), seed), u.x), u.y);
}
// zero-mean grain in about [-1, 1]
fn grain(px: vec2f, seed: f32) -> f32 {
  let s = u32(seed);
  return (vn(px / 1.35, s) + vn(px / 0.9 + vec2f(37.0, 11.0), s + 7u) - 1.0) * 1.6;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let px = floor(uv * light.res);
  var c: vec3f;
  if (light.fringe > 0.0 && light.mono < 0.5) {
    let centre = vec2f(0.5, (light.view.x + light.view.y * 0.5) / light.res.y);
    let d = (uv - centre) * vec2f(1.0, light.res.y / light.res.x);
    let off = d * length(d) * light.fringe * vec2f(1.0, light.res.x / light.res.y);
    c = vec3f(
      textureSampleLevel(bloom, samp, uv + off, 0.0).r,
      textureSampleLevel(bloom, samp, uv, 0.0).g,
      textureSampleLevel(bloom, samp, uv - off, 0.0).b,
    );
  } else {
    c = textureSampleLevel(bloom, samp, uv, 0.0).rgb;
  }
  c = c * light.gain;
  if (light.mono > 0.5) {
    c = vec3f(dot(c, vec3f(0.2126, 0.7152, 0.0722)));
  }
  // soft shoulder, then to the sRGB the page is blended in
  c = pow(vec3f(1.0) - exp(-c), vec3f(1.0 / 2.2));
  let g = max(grain(px, light.seed), 0.0) * light.grain;
  return vec4f(c + vec3f(g) * (vec3f(1.0) - c), 1.0);
}
