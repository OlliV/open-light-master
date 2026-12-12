// Sums the bloom pyramid back into one half-res glow: a tight core around
// each mark and a short, quickly falling halo, the way a panel's light bleeds
// into the dark glass around it. No wide haze: the frame stays black between
// instruments.
struct Combine {
  weights: vec4f,
  wide: f32,
  pad: vec3f,
}
@group(0) @binding(0) var<uniform> comb: Combine;
@group(0) @binding(1) var b0: texture_2d<f32>;
@group(0) @binding(2) var b1: texture_2d<f32>;
@group(0) @binding(3) var b2: texture_2d<f32>;
@group(0) @binding(4) var b3: texture_2d<f32>;
@group(0) @binding(5) var b4: texture_2d<f32>;
@group(0) @binding(6) var samp: sampler;

fn tent(t: texture_2d<f32>, uv: vec2f) -> vec3f {
  let d = 1.0 / vec2f(textureDimensions(t));
  var s = textureSampleLevel(t, samp, uv, 0.0).rgb * 4.0;
  s += textureSampleLevel(t, samp, uv + vec2f(d.x, 0.0), 0.0).rgb * 2.0;
  s += textureSampleLevel(t, samp, uv - vec2f(d.x, 0.0), 0.0).rgb * 2.0;
  s += textureSampleLevel(t, samp, uv + vec2f(0.0, d.y), 0.0).rgb * 2.0;
  s += textureSampleLevel(t, samp, uv - vec2f(0.0, d.y), 0.0).rgb * 2.0;
  s += textureSampleLevel(t, samp, uv + d, 0.0).rgb;
  s += textureSampleLevel(t, samp, uv - d, 0.0).rgb;
  s += textureSampleLevel(t, samp, uv + vec2f(d.x, -d.y), 0.0).rgb;
  s += textureSampleLevel(t, samp, uv + vec2f(-d.x, d.y), 0.0).rgb;
  return s / 16.0;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let w = comb.weights;
  let c = tent(b0, uv) * w.x + tent(b1, uv) * w.y + tent(b2, uv) * w.z + tent(b3, uv) * w.w + tent(b4, uv) * comb.wide;
  return vec4f(c, 1.0);
}
