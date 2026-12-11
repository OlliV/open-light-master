// Bright pass over the half-res raster of the [data-bloom] instruments.
// Modern: only saturated, bright data feeds the glow (amber, vermilion, blue),
// so grey scale labels drawn inside a canvas stay out of it. Mono: only the
// whites, by luminance, and the result is grey.
struct Pre {
  knee: vec2f,
  chroma: f32,
  mono: f32,
}
@group(0) @binding(0) var<uniform> pre: Pre;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let c = pow(textureSampleLevel(src, samp, uv, 0.0).rgb, vec3f(2.2));
  let luma = dot(c, vec3f(0.2126, 0.7152, 0.0722));
  if (pre.mono > 0.5) {
    return vec4f(vec3f(luma * smoothstep(pre.knee.x, pre.knee.y, luma)), 1.0);
  }
  let hi = max(c.r, max(c.g, c.b));
  let lo = min(c.r, min(c.g, c.b));
  let w = smoothstep(pre.knee.x, pre.knee.y, hi) * mix(pre.chroma, 1.0, smoothstep(0.04, 0.22, hi - lo));
  return vec4f(c * w, 1.0);
}
