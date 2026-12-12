import { effect, frame, init, sampler, surface, target, texture } from "vgpu";
import type { Gpu, Texture } from "vgpu";
import combineShader from "./shaders/combine.wgsl";
import downShader from "./shaders/down.wgsl";
import lightShader from "./shaders/light.wgsl";
import prefilterShader from "./shaders/prefilter.wgsl";
import shadeShader from "./shaders/shade.wgsl";

/**
 * Opt-in bloom sources. Anything marked `data-bloom` glows: a `<canvas>` is
 * copied as drawn, an `<svg>` has its shapes redrawn, and
 * any other element contributes its background and border box. On a box,
 * `data-bloom="::before"` or `"::after"` uses that pseudo-element instead.
 * The value `text` adds the element's text, drawn in its own font and colour
 * and fitted to where the browser laid it out; on an `<svg>` it adds the
 * `<text>` elements. `box text` asks for both. The two meter classes are
 * listed here because their markup lives in a file this layer does not own.
 */
const BLOOM_SOURCES = '[data-bloom], .eu-life-seg[data-lit="true"], .eu-prog-fill';
const SVG_SHAPES = "path, rect, circle, ellipse, line, polyline, polygon";
// [data-bloom-skip] keeps a part out, e.g. a light plate whose dark text a glow would wash out
const SVG_HIDDEN = "defs, clipPath, mask, pattern, marker, symbol, [data-bloom-skip]";
const SVG_SKIP = `${SVG_HIDDEN}, text`;
/**
 * Opaque bars that cover the page: nothing glows through them. A sticky or
 * fixed one at the top also hides everything scrolled up behind it.
 */
const OCCLUDERS = ".eu-topbar, [data-bloom-occlude]";
/**
 * An opaque overlay over the whole viewport (the emergency wall, a fullscreen
 * alert flash). While one is open only what is inside it glows, nothing is
 * occluded, and the canvases move into it: a dialog in the top layer paints
 * above any z-index the page can give them.
 */
const COVER = "[data-bloom-cover]";

export type PostMode = "modern" | "mono";
export type PostHandle = { setMode: (mode: PostMode) => void; stop: () => void };

/** Look per theme. Grain and vignette are the same; what glows differs. */
const LOOK: Record<PostMode, { knee: [number, number]; chroma: number; gain: number; fringe: number }> = {
  // amber, vermilion and blue marks glow; grey scale text inside canvases barely does
  modern: { knee: [0.12, 0.6], chroma: 0.15, gain: 1.35, fringe: 0.012 },
  // only near-white marks glow, in grey
  mono: { knee: [0.38, 0.9], chroma: 1, gain: 1.1, fringe: 0 },
};
const GRAIN = 0.04;
const VIGNETTE = 0.24;
const FPS = 30;
const LEVELS = 5;

/**
 * Starts the post layer: a light canvas (bloom and bright grain, screen
 * blended) and a shade canvas (vignette and dark grain) inside `layer`,
 * which covers the whole scrolling shell. Both canvases span the viewport
 * plus a margin above and below and sit at the page's own scroll position,
 * so between two 30 fps frames the browser scrolls them with the page and
 * the glow never trails the instrument it comes from.
 */
export async function startPost(
  layer: HTMLElement,
  lightCanvas: HTMLCanvasElement,
  shadeCanvas: HTMLCanvasElement,
  initialMode: PostMode,
  onLost: (reason: string) => void,
): Promise<PostHandle> {
  const gpu = await init();
  try {
    return await build(gpu, layer, lightCanvas, shadeCanvas, initialMode, onLost);
  } catch (err) {
    gpu.dispose();
    throw err;
  }
}

async function build(
  gpu: Gpu,
  layer: HTMLElement,
  lightCanvas: HTMLCanvasElement,
  shadeCanvas: HTMLCanvasElement,
  initialMode: PostMode,
  onLost: (reason: string) => void,
): Promise<PostHandle> {
  const shell = layer.parentElement ?? document.body;
  const linear = sampler(gpu, { minFilter: "linear", magFilter: "linear" });

  let mode = initialMode;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  // ---- geometry -----------------------------------------------------------
  let vw = 0;
  let vh = 0;
  let margin = 0;
  let ch = 0; // canvas height: viewport plus both margins
  let rw = 1; // raster (half-res) size
  let rh = 1;
  const measure = () => {
    vw = Math.max(1, document.documentElement.clientWidth);
    vh = Math.max(1, window.innerHeight);
    margin = Math.max(120, Math.round(vh * 0.2));
    ch = vh + margin * 2;
    rw = Math.ceil(vw / 2);
    rh = Math.ceil(ch / 2);
  };
  measure();

  const sizeCanvas = (c: HTMLCanvasElement) => {
    c.style.width = `${vw}px`;
    c.style.height = `${ch}px`;
  };
  sizeCanvas(lightCanvas);
  sizeCanvas(shadeCanvas);
  const lightSurface = surface(gpu, lightCanvas, { size: [vw, ch], label: "post-light" });
  const shadeSurface = surface(gpu, shadeCanvas, { size: [vw, ch], label: "post-shade" });

  const makeSource = () =>
    texture(gpu, {
      kind: "2d",
      size: [rw, rh],
      format: "rgba8unorm",
      usage: ["texture_binding", "copy_dst", "render_attachment"],
      label: "post-bloom-source",
    });
  let src: Texture = makeSource();
  const levelSize = (i: number): [number, number] => [Math.max(1, Math.ceil(rw / 2 ** i)), Math.max(1, Math.ceil(rh / 2 ** i))];
  const levels = Array.from({ length: LEVELS }, (_, i) =>
    target(gpu, { size: levelSize(i), format: "rgba16float", label: `post-bloom-${i}` }),
  );
  const glow = target(gpu, { size: [rw, rh], format: "rgba16float", label: "post-glow" });

  const look = () => LOOK[mode];
  const pre = effect(gpu, prefilterShader, {
    label: "post-prefilter",
    set: { pre: { knee: look().knee, chroma: look().chroma, mono: mode === "mono" ? 1 : 0 }, src, samp: linear },
  });
  const downs = levels.slice(1).map((_, i) =>
    effect(gpu, downShader, { label: `post-down-${i + 1}`, set: { src: levels[i], samp: linear } }),
  );
  const combine = effect(gpu, combineShader, {
    label: "post-combine",
    set: {
      comb: { weights: [0.55, 0.7, 0.4, 0.16], wide: 0.05, pad: [0, 0, 0] },
      b0: levels[0],
      b1: levels[1],
      b2: levels[2],
      b3: levels[3],
      b4: levels[4],
      samp: linear,
    },
  });
  const light = effect(gpu, lightShader, {
    label: "post-light",
    set: {
      light: {
        res: [vw, ch],
        view: [margin, vh],
        gain: look().gain,
        grain: GRAIN,
        fringe: look().fringe,
        mono: mode === "mono" ? 1 : 0,
        seed: 0,
        pad: [0, 0, 0],
      },
      bloom: glow,
      samp: linear,
    },
  });
  const shade = effect(gpu, shadeShader, {
    label: "post-shade",
    set: { shade: { res: [vw, ch], view: [margin, vh], vignette: VIGNETTE, grain: GRAIN, seed: 0, pad: 0 } },
  });
  await Promise.all([
    pre.compile({ colors: [levels[0].format] }),
    ...downs.map((d) => d.compile({ colors: [levels[0].format] })),
    combine.compile({ colors: [glow.format] }),
    light.compile(lightSurface),
    shade.compile(shadeSurface),
  ]);

  const applyLook = () => {
    const l = look();
    const mono = mode === "mono" ? 1 : 0;
    pre.set({ pre: { knee: l.knee, chroma: l.chroma, mono } });
    light.set({ light: { gain: l.gain, fringe: l.fringe, mono } });
  };

  // ---- the raster of bloom sources ---------------------------------------
  const raster = document.createElement("canvas");
  raster.width = rw;
  raster.height = rh;
  const rctx = raster.getContext("2d", { alpha: false })!;

  const resize = () => {
    measure();
    sizeCanvas(lightCanvas);
    sizeCanvas(shadeCanvas);
    lightSurface.resize([vw, ch]);
    shadeSurface.resize([vw, ch]);
    raster.width = rw;
    raster.height = rh;
    const old = src;
    src = makeSource();
    pre.set({ src });
    old.destroy();
    levels.forEach((l, i) => l.resize(levelSize(i)));
    glow.resize([rw, rh]);
    light.set({ light: { res: [vw, ch], view: [margin, vh] } });
    shade.set({ shade: { res: [vw, ch], view: [margin, vh] } });
  };

  const paths = new WeakMap<Element, { key: string; path: Path2D }>();
  const shapeKey = (el: Element) => {
    const a = (n: string) => el.getAttribute(n) ?? "";
    switch (el.tagName) {
      case "path":
        return a("d");
      case "rect": {
        // geometry can come from CSS (y and height animate that way), so read
        // the computed values
        const cs = getComputedStyle(el);
        return `${cs.x},${cs.y},${cs.width},${cs.height}`;
      }
      case "circle":
        return `${a("cx")},${a("cy")},${a("r")}`;
      case "ellipse":
        return `${a("cx")},${a("cy")},${a("rx")},${a("ry")}`;
      case "line":
        return `${a("x1")},${a("y1")},${a("x2")},${a("y2")}`;
      default:
        return a("points");
    }
  };
  const shapePath = (el: SVGGraphicsElement) => {
    const key = shapeKey(el);
    const hit = paths.get(el);
    if (hit && hit.key === key) return hit.path;
    let path: Path2D;
    const n = (k: string) => parseFloat(el.getAttribute(k) ?? "0") || 0;
    switch (el.tagName) {
      case "path":
        path = new Path2D(key);
        break;
      case "rect": {
        const [x, y, w, h] = key.split(",").map((v) => parseFloat(v) || 0);
        path = new Path2D();
        path.rect(x, y, w, h);
        break;
      }
      case "circle":
        path = new Path2D();
        path.arc(n("cx"), n("cy"), n("r"), 0, Math.PI * 2);
        break;
      case "ellipse":
        path = new Path2D();
        path.ellipse(n("cx"), n("cy"), n("rx"), n("ry"), 0, 0, Math.PI * 2);
        break;
      case "line":
        path = new Path2D();
        path.moveTo(n("x1"), n("y1"));
        path.lineTo(n("x2"), n("y2"));
        break;
      default: {
        path = new Path2D();
        const pts = key.trim().split(/[\s,]+/).map(Number);
        for (let i = 0; i + 1 < pts.length; i += 2) {
          if (i === 0) path.moveTo(pts[i], pts[i + 1]);
          else path.lineTo(pts[i], pts[i + 1]);
        }
        if (el.tagName === "polygon") path.closePath();
      }
    }
    paths.set(el, { key, path });
    return path;
  };

  const paintable = (c: string) => c !== "none" && !c.startsWith("url(") && c !== "transparent" && c !== "rgba(0, 0, 0, 0)";
  const S = 0.5; // raster scale
  const tokensOf = (el: Element) => new Set((el.getAttribute("data-bloom") ?? "").split(/\s+/).filter(Boolean));

  const drawSvg = (svg: SVGSVGElement) => {
    const opacityOf = new Map<Element, number>();
    const inherited = (el: Element | null): number => {
      if (!el || el === svg.parentElement) return 1;
      const hit = opacityOf.get(el);
      if (hit !== undefined) return hit;
      const o = parseFloat(getComputedStyle(el).opacity) * inherited(el.parentElement);
      opacityOf.set(el, o);
      return o;
    };
    const shownOf = new Map<Element, boolean>();
    const shown = (el: Element | null): boolean => {
      if (!el || el === svg) return true;
      const hit = shownOf.get(el);
      if (hit !== undefined) return hit;
      const v = getComputedStyle(el).display !== "none" && shown(el.parentElement);
      shownOf.set(el, v);
      return v;
    };
    const withText = tokensOf(svg).has("text");
    svg.querySelectorAll<SVGGraphicsElement>(withText ? `${SVG_SHAPES}, text` : SVG_SHAPES).forEach((el) => {
      if (el instanceof SVGTextElement) {
        if (el.closest(SVG_HIDDEN) || !shown(el)) return;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || !paintable(cs.fill)) return;
        const m = el.getScreenCTM();
        const alpha = inherited(el) * parseFloat(cs.fillOpacity);
        if (!m || alpha <= 0.01) return;
        const b = el.getBBox();
        rctx.setTransform(m.a * S, m.b * S, m.c * S, m.d * S, m.e * S, (m.f + margin) * S);
        fitText(el.textContent ?? "", cs, cs.fill, alpha, b.x, b.y, b.width, b.height, false);
        return;
      }
      if (el.closest(SVG_SKIP)) return;
      // an ancestor's display: none hides the shape without showing up in its
      // own computed style (and checkVisibility ignores it inside SVG)
      if (!shown(el)) return;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return;
      const m = el.getScreenCTM();
      if (!m) return;
      const alpha = inherited(el);
      if (alpha <= 0.01) return;
      const path = shapePath(el);
      rctx.setTransform(m.a * S, m.b * S, m.c * S, m.d * S, m.e * S, (m.f + margin) * S);
      if (paintable(cs.fill)) {
        rctx.globalAlpha = alpha * parseFloat(cs.fillOpacity);
        rctx.fillStyle = cs.fill;
        rctx.fill(path, cs.fillRule === "evenodd" ? "evenodd" : "nonzero");
      }
      const sw = parseFloat(cs.strokeWidth);
      if (paintable(cs.stroke) && sw > 0) {
        rctx.globalAlpha = alpha * parseFloat(cs.strokeOpacity);
        rctx.strokeStyle = cs.stroke;
        rctx.lineWidth = sw;
        rctx.lineCap = cs.strokeLinecap as CanvasLineCap;
        rctx.lineJoin = cs.strokeLinejoin as CanvasLineJoin;
        rctx.stroke(path);
      }
    });
  };

  /**
   * Text in an element's computed font, stretched to the box the browser gave
   * it, so letter-spacing, textLength and scale transforms all land where the
   * glyphs are. Draws under the current transform, in that space's units.
   */
  const fitText = (
    raw: string,
    cs: CSSStyleDeclaration,
    color: string,
    alpha: number,
    x: number,
    y: number,
    w: number,
    h: number,
    scaleY: boolean,
  ) => {
    const tt = cs.textTransform;
    const str = (tt === "uppercase" ? raw.toUpperCase() : tt === "lowercase" ? raw.toLowerCase() : raw).trim();
    if (!str || w <= 0 || h <= 0) return;
    rctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    rctx.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    rctx.textAlign = "left";
    rctx.textBaseline = "alphabetic";
    const m = rctx.measureText(str);
    if (m.width <= 0) return;
    const sx = w / m.width;
    // an element drawn larger or smaller by a transform: scale both ways
    const sy = scaleY && Math.abs(sx - 1) > 0.15 ? sx : 1;
    // the browser centres the font's content area (ascent + descent) in the line box
    const asc = m.fontBoundingBoxAscent;
    const content = asc + m.fontBoundingBoxDescent;
    rctx.save();
    rctx.translate(x, y + h / 2);
    rctx.scale(sx, sy);
    // display type is a large lit area: dim its source so the glow haloes the
    // letters instead of washing them out
    const px = (parseFloat(cs.fontSize) || 16) * Math.abs(sx);
    rctx.globalAlpha = alpha * Math.max(0.4, Math.min(1, Math.sqrt(48 / px)));
    rctx.fillStyle = color;
    rctx.fillText(str, 0, asc - content / 2);
    rctx.restore();
  };

  /** The text of an HTML element, one run per line box (one per word when a run wraps). */
  const drawText = (el: HTMLElement) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const alphaOf = new Map<Element, number>();
    const alpha = (e: Element | null): number => {
      if (!e) return 1;
      const hit = alphaOf.get(e);
      if (hit !== undefined) return hit;
      const o = (parseFloat(getComputedStyle(e).opacity) || 0) * (e === el ? 1 : alpha(e.parentElement));
      alphaOf.set(e, o);
      return o;
    };
    rctx.setTransform(S, 0, 0, S, 0, margin * S);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.nodeValue ?? "";
      const host = n.parentElement;
      if (!host || !text.trim()) continue;
      if (!host.checkVisibility({ visibilityProperty: true })) continue;
      const cs = getComputedStyle(host);
      const fill = cs.webkitTextFillColor && paintable(cs.webkitTextFillColor) ? cs.webkitTextFillColor : cs.color;
      if (!paintable(fill)) continue;
      const a = alpha(host);
      if (a <= 0.01) continue;
      range.selectNodeContents(n);
      const rects = range.getClientRects();
      if (rects.length === 1) {
        const r = rects[0];
        fitText(text, cs, fill, a, r.left, r.top, r.width, r.height, true);
        continue;
      }
      for (const m of text.matchAll(/\S+/g)) {
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const r = range.getBoundingClientRect();
        fitText(m[0], cs, fill, a, r.left, r.top, r.width, r.height, true);
      }
    }
  };

  /** A box: background and border of the element or one of its pseudo-elements, under its own 2D transform. */
  const drawBox = (el: HTMLElement, r: DOMRect, pseudo: string) => {
    const host = getComputedStyle(el);
    const cs = pseudo ? getComputedStyle(el, pseudo) : host;
    if (pseudo && (cs.content === "none" || cs.display === "none")) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (!w || !h) return;
    // the parallelogram's centre is the bounding box's centre
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const t = host.transform && host.transform !== "none" ? new DOMMatrix(host.transform) : new DOMMatrix();
    rctx.setTransform(t.a * S, t.b * S, t.c * S, t.d * S, cx * S, (cy + margin) * S);
    let x = -w / 2;
    let y = -h / 2;
    let bw = w;
    let bh = h;
    if (pseudo) {
      const px = (v: string) => parseFloat(v) || 0;
      x += px(cs.left);
      y += px(cs.top);
      bw = cs.width.endsWith("px") ? px(cs.width) : w - px(cs.left) - px(cs.right);
      bh = cs.height.endsWith("px") ? px(cs.height) : h - px(cs.top) - px(cs.bottom);
    }
    rctx.globalAlpha = parseFloat(host.opacity) || 0;
    if (paintable(cs.backgroundColor)) {
      rctx.fillStyle = cs.backgroundColor;
      rctx.fillRect(x, y, bw, bh);
    }
    // each side on its own: a rule above and below a band has no sides
    for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
      const b = parseFloat(cs.getPropertyValue(`border-${side.toLowerCase()}-width`));
      const color = cs.getPropertyValue(`border-${side.toLowerCase()}-color`);
      if (!(b > 0) || cs.getPropertyValue(`border-${side.toLowerCase()}-style`) === "none" || !paintable(color)) continue;
      rctx.fillStyle = color;
      if (side === "Top") rctx.fillRect(x, y, bw, b);
      else if (side === "Bottom") rctx.fillRect(x, y + bh - b, bw, b);
      else if (side === "Left") rctx.fillRect(x, y, b, bh);
      else rctx.fillRect(x + bw - b, y, b, bh);
    }
  };

  /**
   * The visible part of an element: its ancestors' overflow clips, so a mark
   * scrolled out of a sideways scroller (the connector wall) does not glow
   * where it cannot be seen. Cached per frame by ancestor.
   */
  type Clip = [number, number, number, number] | null; // left, top, right, bottom
  let clipCache = new Map<Element, Clip>();
  let clipRoot: Element = shell;
  const clipOf = (el: Element | null): Clip => {
    if (!el || el === clipRoot) return [-Infinity, -Infinity, Infinity, Infinity];
    const hit = clipCache.get(el);
    if (hit !== undefined) return hit;
    let clip = clipOf(el.parentElement);
    const cs = getComputedStyle(el);
    if (clip && (cs.overflowX !== "visible" || cs.overflowY !== "visible")) {
      const r = el.getBoundingClientRect();
      const c: [number, number, number, number] = [
        cs.overflowX !== "visible" ? Math.max(clip[0], r.left) : clip[0],
        cs.overflowY !== "visible" ? Math.max(clip[1], r.top) : clip[1],
        cs.overflowX !== "visible" ? Math.min(clip[2], r.right) : clip[2],
        cs.overflowY !== "visible" ? Math.min(clip[3], r.bottom) : clip[3],
      ];
      clip = c[0] < c[2] && c[1] < c[3] ? c : null;
    }
    clipCache.set(el, clip);
    return clip;
  };

  /** The open cover, if any: one that is laid out (a closed dialog keeps no box). */
  let cover: HTMLElement | null = null;
  const findCover = () => {
    const c = shell.querySelector<HTMLElement>(COVER);
    return c && c.getClientRects().length ? c : null;
  };

  const capture = () => {
    rctx.setTransform(1, 0, 0, 1, 0, 0);
    rctx.globalAlpha = 1;
    rctx.fillStyle = "#000";
    rctx.fillRect(0, 0, rw, rh);
    clipCache = new Map();
    clipRoot = cover ?? shell;
    // the cover is the clip root: it sits in the top layer, out of its ancestors' overflow
    if (cover && cover.matches(BLOOM_SOURCES)) {
      draw(cover, cover.getBoundingClientRect());
    }
    clipRoot.querySelectorAll(BLOOM_SOURCES).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < -margin || r.top > vh + margin || r.right < 0 || r.left > vw) return;
      if (r.width === 0 && r.height === 0) return;
      if (el.closest("[inert], [hidden]")) return;
      const clip = clipOf(el.parentElement);
      if (!clip) return;
      if (r.right <= clip[0] || r.left >= clip[2] || r.bottom <= clip[1] || r.top >= clip[3]) return;
      rctx.save();
      if (Number.isFinite(clip[0]) || Number.isFinite(clip[1]) || Number.isFinite(clip[2]) || Number.isFinite(clip[3])) {
        const x0 = Math.max(clip[0], -1);
        const y0 = Math.max(clip[1], -margin - 1);
        const x1 = Math.min(clip[2], vw + 1);
        const y1 = Math.min(clip[3], vh + margin + 1);
        rctx.setTransform(1, 0, 0, 1, 0, 0);
        rctx.beginPath();
        rctx.rect(x0 * S, (y0 + margin) * S, (x1 - x0) * S, (y1 - y0) * S);
        rctx.clip();
      }
      draw(el, r);
      rctx.restore();
    });
    rctx.setTransform(1, 0, 0, 1, 0, 0);
    rctx.globalAlpha = 1;
    rctx.fillStyle = "#000";
    if (!cover) shell.querySelectorAll(OCCLUDERS).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const pos = getComputedStyle(el).position;
      const top = (pos === "sticky" || pos === "fixed") && r.top <= 1 ? -margin : r.top;
      rctx.fillRect(r.left * S, (top + margin) * S, r.width * S, (r.bottom - top) * S);
    });
    gpu.gpu.queue.copyExternalImageToTexture({ source: raster }, { texture: src.gpu }, [rw, rh]);
  };

  const draw = (el: Element, r: DOMRect) => {
    if (el instanceof HTMLCanvasElement) {
      if (!el.width || !el.height) return;
      rctx.setTransform(1, 0, 0, 1, 0, 0);
      rctx.globalAlpha = 1;
      rctx.drawImage(el, r.left * S, (r.top + margin) * S, r.width * S, r.height * S);
    } else if (el instanceof SVGSVGElement) {
      drawSvg(el);
    } else if (el instanceof HTMLElement) {
      const t = tokensOf(el);
      const pseudo = t.has("::before") ? "::before" : t.has("::after") ? "::after" : "";
      const text = t.has("text");
      if (pseudo) drawBox(el, r, pseudo);
      else if (!text || t.has("box")) drawBox(el, r, "");
      if (text) drawText(el);
    }
  };

  // ---- loop ------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let seed = 1;
  let stopped = false;
  let dirty = false;
  let first = true;
  const onResize = () => {
    dirty = true;
  };
  window.addEventListener("resize", onResize);

  const place = () => {
    // the canvases live in the layer, or in the open cover (see COVER)
    const home = cover ?? layer;
    if (lightCanvas.parentElement !== home) home.append(lightCanvas, shadeCanvas);
    // integer pixels, so grain and glow sit on the page's pixel grid
    const box = (cover ?? shell).getBoundingClientRect();
    const t = `translate3d(${Math.round(-box.left)}px, ${Math.round(-box.top - margin)}px, 0)`;
    lightCanvas.style.transform = t;
    shadeCanvas.style.transform = t;
  };

  const loop = (now: number) => {
    if (stopped) return;
    raf = requestAnimationFrame(loop);
    if (document.hidden || now - last < 1000 / FPS - 2) return;
    last = now;
    if (dirty) {
      dirty = false;
      const before = `${vw}x${vh}`;
      measure();
      if (`${vw}x${vh}` !== before) resize();
    }
    if (!reduced.matches) seed = (seed % 65521) + 1;
    try {
      cover = findCover();
      capture();
      light.set({ light: { seed } });
      shade.set({ shade: { seed } });
      frame(gpu, (f) => {
        f.pass(levels[0], pre);
        downs.forEach((d, i) => f.pass(levels[i + 1], d));
        f.pass(glow, combine);
        f.pass(lightSurface, light);
        f.pass(shadeSurface, shade);
      });
    } catch (err) {
      // a lost device or a failed frame: hide everything and let the caller unmount
      teardown();
      onLost(err instanceof Error ? err.message : String(err));
      return;
    }
    place();
    if (first) {
      first = false;
      layer.setAttribute("data-ready", "");
    }
  };
  raf = requestAnimationFrame(loop);

  const teardown = () => {
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", onResize);
    layer.removeAttribute("data-ready");
  };

  void gpu.lost.then((info) => {
    if (stopped) return;
    teardown();
    onLost(info.message || "device lost");
  });

  return {
    setMode(next) {
      if (next === mode) return;
      mode = next;
      applyLook();
    },
    stop() {
      teardown();
      gpu.dispose();
    },
  };
}
