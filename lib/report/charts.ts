/**
 * The report's graphs, drawn as SVG markup for paper: dark ink on white, in colour.
 *
 * They are strings, not React, because the report is a separate document printed from an
 * iframe; vectors keep them sharp in the PDF.
 */

import { xy2uv } from 'lib/CIEConv';
import { CIE1931_2DEG_CMF } from 'lib/CMF';
import { ansiEllipses, ellipsePoints } from 'lib/macadam';
import { type AlphaOpic, alphaOpicNames, alphaOpics, type PerAlphaOpic } from 'lib/melanopic';
import planckianCalc_xy from 'lib/planckian';
import {
	hexCentres,
	hexPoints,
	interpolateAt,
	referenceLux,
	type Survey,
	type SurveyPoint,
	type SurveyStats,
	stopsFrom,
} from 'lib/survey';
import type { TlResult } from 'lib/tlci';
import { binColours, HUE_BINS, type TM30 } from 'lib/tm30';
import wavelengthToColor from 'lib/wl2rgb';

/** Colours told apart for each measurement on shared graphs. */
export const seriesColours = Object.freeze([
	'#d1495b',
	'#00798c',
	'#e09f3e',
	'#30638e',
	'#6a4c93',
	'#3d9970',
	'#ff6f59',
	'#8d6a9f',
	'#2a9d8f',
	'#9c6644',
]);
export const seriesColour = (i: number) => seriesColours[i % seriesColours.length];

/** Escapes text for HTML and SVG. */
export function esc(s: unknown): string {
	return String(s ?? '').replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
	);
}

const n = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
const ink = '#1d232b';
const grid = '#e3e6ea';
const axis = '#9aa3ad';

function svg(w: number, h: number, body: string, label: string) {
	return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

const text = (x: number, y: number, s: string, attrs = '') => `<text x="${n(x)}" y="${n(y)}" ${attrs}>${esc(s)}</text>`;

const path = (pts: readonly (readonly [number, number])[], close = false) =>
	pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('') + (close ? 'Z' : '');

let uid = 0;
/** A document-unique id for gradients and clip paths. */
const id = (p: string) => `${p}${++uid}`;

/**
 * The colours of the spectrum from 380 to 780 nm, as stops of a gradient. Opaque, faded to white
 * at the ends where the eye barely sees: PDF export does not keep stop opacity reliably.
 */
function rainbowStops(from = 380, to = 780) {
	const stops: string[] = [];
	for (let wl = from; wl <= to; wl += 10) {
		const [, r, g, b, a] = wavelengthToColor(wl);
		const k = Math.max(a, 0.15);
		const hex = (v: number) =>
			Math.round(255 * (v * k + 1 - k))
				.toString(16)
				.padStart(2, '0');
		stops.push(
			`<stop offset="${n(((wl - from) / (to - from)) * 100)}%" stop-color="#${hex(r)}${hex(g)}${hex(b)}"/>`
		);
	}
	return stops.join('');
}

/** A horizontal rainbow gradient spanning x0…x1 in user space. */
const rainbow = (gid: string, x0: number, x1: number) =>
	`<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${n(x0)}" x2="${n(x1)}" y1="0" y2="0">${rainbowStops()}</linearGradient></defs>`;

/**
 * A relative spectrum, its area filled with the colours of the spectrum. `samples` are marked
 * as dots: the LM3's six sensor channels.
 */
export function spectrumChart(
	spd: ArrayLike<number>,
	samples: readonly { l: number; v: number }[] | null,
	{ w = 680, h = 240, colour = ink } = {}
) {
	const m = { l: 44, r: 14, t: 12, b: 34 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const sx = (wl: number) => m.l + ((wl - 380) / 400) * pw;
	const sy = (v: number) => m.t + ph - Math.max(0, Math.min(1.05, v)) * (ph / 1.05);
	const pts = Array.from({ length: spd.length }, (_, i) => [sx(380 + 5 * i), sy(spd[i])] as const);
	const g = id('rb');
	let body = rainbow(g, m.l, m.l + pw);
	for (let v = 0; v <= 1; v += 0.25) {
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${grid}"/>`;
		body += text(m.l - 6, sy(v) + 3.5, v.toFixed(2), `class="tick" text-anchor="end"`);
	}
	for (let wl = 400; wl <= 780; wl += 50) {
		body += `<line x1="${n(sx(wl))}" x2="${n(sx(wl))}" y1="${m.t}" y2="${m.t + ph}" stroke="${grid}"/>`;
		body += text(sx(wl), m.t + ph + 15, String(wl), `class="tick" text-anchor="middle"`);
	}
	body += `<path d="${path([[sx(380), sy(0)], ...pts, [sx(780), sy(0)]], true)}" fill="url(#${g})"/>`;
	body += `<path d="${path(pts)}" fill="none" stroke="${colour}" stroke-width="1.6" stroke-linejoin="round"/>`;
	if (samples && samples.length < 20) {
		for (const s of samples) {
			body += `<circle cx="${n(sx(s.l))}" cy="${n(sy(s.v))}" r="3.2" fill="#fff" stroke="${colour}" stroke-width="1.4"/>`;
		}
	}
	body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${m.t + ph}" y2="${m.t + ph}" stroke="${axis}"/>`;
	body += text(m.l + pw / 2, h - 4, 'Wavelength [nm]', `class="axis-title" text-anchor="middle"`);
	body += text(
		12,
		m.t + ph / 2,
		'Relative power',
		`class="axis-title" text-anchor="middle" transform="rotate(-90 12 ${n(m.t + ph / 2)})"`
	);
	return svg(w, h, body, 'Relative spectral power distribution');
}

/** Several spectra on one graph, in the series colours. */
export function spectraOverlay(series: { name: string; spd: ArrayLike<number> }[], { w = 680, h = 240 } = {}) {
	const m = { l: 44, r: 14, t: 12, b: 34 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const sx = (wl: number) => m.l + ((wl - 380) / 400) * pw;
	const sy = (v: number) => m.t + ph - Math.max(0, Math.min(1.05, v)) * (ph / 1.05);
	const g = id('rb');
	let body = rainbow(g, m.l, m.l + pw);
	body += `<rect x="${m.l}" y="${m.t + ph + 1}" width="${pw}" height="5" fill="url(#${g})"/>`;
	for (let v = 0; v <= 1; v += 0.25) {
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${grid}"/>`;
		body += text(m.l - 6, sy(v) + 3.5, v.toFixed(2), `class="tick" text-anchor="end"`);
	}
	for (let wl = 400; wl <= 780; wl += 50) {
		body += `<line x1="${n(sx(wl))}" x2="${n(sx(wl))}" y1="${m.t}" y2="${m.t + ph}" stroke="${grid}"/>`;
		body += text(sx(wl), m.t + ph + 18, String(wl), `class="tick" text-anchor="middle"`);
	}
	series.forEach((s, i) => {
		const pts = Array.from({ length: s.spd.length }, (_, k) => [sx(380 + 5 * k), sy(s.spd[k])] as const);
		body += `<path d="${path(pts)}" fill="none" stroke="${seriesColour(i)}" stroke-width="1.8" stroke-linejoin="round"/>`;
	});
	body += text(m.l + pw / 2, h - 2, 'Wavelength [nm]', `class="axis-title" text-anchor="middle"`);
	return svg(w, h, body, 'Spectra of the measurements');
}

/** The test colour samples' colours, TCS01…TCS14. */
export const criSwatches = Object.freeze([
	'rgb(242, 185, 158)',
	'rgb(206, 177, 82)',
	'rgb(128, 186, 76)',
	'rgb(0, 168, 166)',
	'rgb(0, 159, 222)',
	'rgb(0, 134, 205)',
	'rgb(165, 148, 198)',
	'rgb(233, 155, 193)',
	'rgb(230, 0, 54)',
	'rgb(240, 216, 120)',
	'rgb(0, 137, 94)',
	'rgb(0, 60, 149)',
	'rgb(244, 232, 219)',
	'rgb(0, 96, 68)',
]);

/** Ra and R1…R14 as bars, each in its test colour, values over the bars. */
export function criBars(R: readonly number[], accent: string, { w = 680, h = 210 } = {}) {
	const m = { l: 34, r: 8, t: 18, b: 30 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const lo = Math.min(0, Math.floor(Math.min(...R.filter(Number.isFinite)) / 20) * 20);
	const sy = (v: number) => m.t + ((100 - Math.max(lo, Math.min(100, v))) / (100 - lo)) * ph;
	const count = R.length;
	const slot = pw / count;
	const bw = slot * 0.7;
	let body = '';
	for (let v = lo; v <= 100; v += 20) {
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${v === 0 ? axis : grid}"/>`;
		body += text(m.l - 5, sy(v) + 3.5, String(v), `class="tick" text-anchor="end"`);
	}
	R.forEach((r, i) => {
		const x = m.l + i * slot + (slot - bw) / 2;
		const fill = i === 0 ? accent : criSwatches[i - 1];
		const y0 = sy(0);
		const y1 = sy(Number.isFinite(r) ? r : 0);
		body += `<rect x="${n(x)}" y="${n(Math.min(y0, y1))}" width="${n(bw)}" height="${n(Math.abs(y1 - y0))}" fill="${fill}" stroke="rgba(0,0,0,.18)" rx="1.5"/>`;
		body += text(
			x + bw / 2,
			Math.min(y0, y1) - 4,
			Number.isFinite(r) ? r.toFixed(0) : '—',
			`class="value" text-anchor="middle"`
		);
		body += text(
			x + bw / 2,
			m.t + ph + 16,
			i === 0 ? 'Ra' : `R${i}`,
			`class="tick${i === 0 || i === 9 ? ' strong' : ''}" text-anchor="middle"`
		);
	});
	return svg(w, h, body, 'CRI: Ra and special colour rendering indices R1 to R14');
}

/**
 * The TM-30 colour vector graphic: the reference as the unit circle over the 16 hue bins'
 * colours, the test as a red polygon with an arrow per bin.
 */
export function tm30Cvg(t: TM30, { size = 300 } = {}) {
	const c = size / 2;
	const r = size * 0.33;
	let body = '';
	for (let i = 0; i < HUE_BINS; i++) {
		const a0 = (i / HUE_BINS) * 2 * Math.PI;
		const a1 = ((i + 1) / HUE_BINS) * 2 * Math.PI;
		const R = size * 0.48;
		const p0 = [c + R * Math.cos(a0), c - R * Math.sin(a0)] as const;
		const p1 = [c + R * Math.cos(a1), c - R * Math.sin(a1)] as const;
		body += `<path d="M${c} ${c}L${n(p0[0])} ${n(p0[1])}A${n(R)} ${n(R)} 0 0 0 ${n(p1[0])} ${n(p1[1])}Z" fill="${binColours[i]}" opacity="0.35"/>`;
		const am = (a0 + a1) / 2;
		body += text(
			c + R * 0.9 * Math.cos(am),
			c - R * 0.9 * Math.sin(am) + 3.5,
			String(i + 1),
			`class="tick" text-anchor="middle"`
		);
	}
	for (const k of [0.8, 1.2]) {
		body += `<circle cx="${c}" cy="${c}" r="${n(r * k)}" fill="none" stroke="#fff" stroke-dasharray="3 3"/>`;
	}
	body += `<circle cx="${c}" cy="${c}" r="${n(r)}" fill="none" stroke="${ink}" stroke-width="1.4"/>`;
	const test = t.cvg.map(({ test }) => [c + r * test[0], c - r * test[1]] as const);
	body += `<path d="${path(test, true)}" fill="rgba(209,30,40,.08)" stroke="#c21f2a" stroke-width="2"/>`;
	t.cvg.forEach(({ ref, test: tp }) => {
		const x0 = c + r * ref[0];
		const y0 = c - r * ref[1];
		const x1 = c + r * tp[0];
		const y1 = c - r * tp[1];
		const ang = Math.atan2(y1 - y0, x1 - x0);
		const len = Math.hypot(x1 - x0, y1 - y0);
		body += `<line x1="${n(x0)}" y1="${n(y0)}" x2="${n(x1)}" y2="${n(y1)}" stroke="#c21f2a" stroke-width="1.2"/>`;
		if (len > 4) {
			const hx = (s: number) => n(x1 - 6 * Math.cos(ang + s));
			const hy = (s: number) => n(y1 - 6 * Math.sin(ang + s));
			body += `<path d="M${n(x1)} ${n(y1)}L${hx(0.45)} ${hy(0.45)}L${hx(-0.45)} ${hy(-0.45)}Z" fill="#c21f2a"/>`;
		}
	});
	return svg(size, size, body, 'TM-30 colour vector graphic');
}

/** Local chroma shift Rcs,h1…h16 [%] as bars in the hue bins' colours. */
export function tm30ChromaBars(t: TM30, { w = 360, h = 190 } = {}) {
	const m = { l: 34, r: 6, t: 10, b: 26 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const span = 40;
	const sy = (v: number) => m.t + ph / 2 - (Math.max(-span, Math.min(span, v)) / span) * (ph / 2);
	const slot = pw / HUE_BINS;
	let body = '';
	for (let v = -span; v <= span; v += 10) {
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${v === 0 ? axis : grid}"/>`;
		if (v % 20 === 0)
			body += text(m.l - 5, sy(v) + 3.5, `${v > 0 ? '+' : ''}${v}%`, `class="tick" text-anchor="end"`);
	}
	t.Rcsh.forEach((v, i) => {
		const pct = 100 * v;
		const x = m.l + i * slot + slot * 0.15;
		const y0 = sy(0);
		const y1 = sy(pct);
		body += `<rect x="${n(x)}" y="${n(Math.min(y0, y1))}" width="${n(slot * 0.7)}" height="${n(Math.abs(y1 - y0))}" fill="${binColours[i]}" rx="1"/>`;
		body += text(x + slot * 0.35, m.t + ph + 14, String(i + 1), `class="tick" text-anchor="middle"`);
	});
	return svg(w, h, body, 'TM-30 local chroma shift by hue bin');
}

/** Fidelity by hue bin Rf,h1…h16 as bars. */
export function tm30FidelityBars(t: TM30, { w = 360, h = 150 } = {}) {
	const m = { l: 34, r: 6, t: 14, b: 26 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const sy = (v: number) => m.t + ((100 - Math.max(0, Math.min(100, v))) / 100) * ph;
	const slot = pw / HUE_BINS;
	let body = '';
	for (let v = 0; v <= 100; v += 25) {
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${v === 0 ? axis : grid}"/>`;
		if (v % 50 === 0) body += text(m.l - 5, sy(v) + 3.5, String(v), `class="tick" text-anchor="end"`);
	}
	t.Rfh.forEach((v, i) => {
		const x = m.l + i * slot + slot * 0.15;
		body += `<rect x="${n(x)}" y="${n(sy(v))}" width="${n(slot * 0.7)}" height="${n(sy(0) - sy(v))}" fill="${binColours[i]}" rx="1"/>`;
		body += text(x + slot * 0.35, sy(v) - 3, v.toFixed(0), `class="value small" text-anchor="middle"`);
		body += text(x + slot * 0.35, m.t + ph + 14, String(i + 1), `class="tick" text-anchor="middle"`);
	});
	return svg(w, h, body, 'TM-30 fidelity by hue bin');
}

const rgbOf = (v: readonly number[]) => `rgb(${v.map((c) => Math.round(255 * Math.max(0, Math.min(1, c)))).join(',')})`;

/** The ColorChecker as the TLCI camera sees it: under the reference, the test inset. */
export function tlciChecker(res: TlResult, { w = 360 } = {}) {
	const gap = 6;
	const size = (w - 7 * gap) / 6;
	const h = 4 * size + 5 * gap;
	let body = `<rect width="${w}" height="${n(h)}" rx="6" fill="#1a1a1a"/>`;
	res.patches.forEach((p, i) => {
		const x = gap + (i % 6) * (size + gap);
		const y = gap + Math.floor(i / 6) * (size + gap);
		const inset = size * 0.24;
		body += `<rect x="${n(x)}" y="${n(y)}" width="${n(size)}" height="${n(size)}" rx="3" fill="${rgbOf(p.ref.rgb)}"${p.used ? '' : ' stroke="#888" stroke-dasharray="3 2"'}/>`;
		body += `<rect x="${n(x + inset)}" y="${n(y + inset)}" width="${n(size - 2 * inset)}" height="${n(size - 2 * inset)}" rx="2" fill="${rgbOf(p.test.rgb)}"/>`;
	});
	return svg(w, n(h), body, 'ColorChecker: reference with the test light inset');
}

/** The spectral locus in CIE 1931 (x, y), 380…700 nm. */
const locusXy = (() => {
	const pts: [number, number, number][] = [];
	for (let i = 0; 380 + 5 * i <= 700; i++) {
		const X = CIE1931_2DEG_CMF[3 * i];
		const Y = CIE1931_2DEG_CMF[3 * i + 1];
		const Z = CIE1931_2DEG_CMF[3 * i + 2];
		const s = X + Y + Z;
		if (s > 0) pts.push([X / s, Y / s, 380 + 5 * i]);
	}
	return pts;
})();

function insidePolygon(x: number, y: number, poly: readonly (readonly [number, number, ...number[]])[]) {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i];
		const [xj, yj] = poly[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

const linToSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

let gamutCache: string | undefined;
/**
 * The colours of the CIE 1931 diagram as a PNG data URL, x 0…0.8 by y 0…0.9, lightened for
 * paper. Needs a browser canvas; empty without one.
 */
function gamutImage() {
	if (gamutCache !== undefined) return gamutCache;
	if (typeof document === 'undefined') return '';
	const W = 400;
	const H = 450;
	const canvas = document.createElement('canvas');
	canvas.width = W;
	canvas.height = H;
	const ctx = canvas.getContext('2d');
	const img = ctx.createImageData(W, H);
	for (let py = 0; py < H; py++) {
		const y = 0.9 * (1 - (py + 0.5) / H);
		for (let px = 0; px < W; px++) {
			const x = 0.8 * ((px + 0.5) / W);
			if (y <= 0 || !insidePolygon(x, y, locusXy)) continue;
			const X = x / y;
			const Z = (1 - x - y) / y;
			let r = 3.2406 * X - 1.5372 - 0.4986 * Z;
			let g = -0.9689 * X + 1.8758 + 0.0415 * Z;
			let b = 0.0557 * X - 0.204 + 1.057 * Z;
			const lo = Math.min(r, g, b, 0);
			r -= lo;
			g -= lo;
			b -= lo;
			const hi = Math.max(r, g, b);
			const k = (4 * (py * W + px)) as number;
			const out = [r, g, b].map((v) => 255 * (0.25 + 0.75 * linToSrgb(v / hi)));
			img.data[k] = out[0];
			img.data[k + 1] = out[1];
			img.data[k + 2] = out[2];
			img.data[k + 3] = 255;
		}
	}
	ctx.putImageData(img, 0, 0);
	gamutCache = canvas.toDataURL('image/png');
	return gamutCache;
}

const planckian = (() => {
	const pts: [number, number][] = [];
	for (let T = 1000; T <= 25000; T += T < 4000 ? 50 : 250) {
		const [x, y] = planckianCalc_xy(T);
		if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
	}
	return pts;
})();

export type ChromaPoint = { label: string; x: number; y: number; colour: string };

/** The CIE 1931 chromaticity diagram, in colour, with the Planckian locus and the points. */
export function cie1931(points: readonly ChromaPoint[], { size = 330 } = {}) {
	const m = { l: 34, r: 8, t: 8, b: 30 };
	const pw = size - m.l - m.r;
	const ph = (pw * 0.9) / 0.8;
	const h = ph + m.t + m.b;
	const sx = (x: number) => m.l + (x / 0.8) * pw;
	const sy = (y: number) => m.t + ph - (y / 0.9) * ph;
	const clip = id('clip');
	let body = `<defs><clipPath id="${clip}"><path d="${path(
		locusXy.map(([x, y]) => [sx(x), sy(y)]),
		true
	)}"/></clipPath></defs>`;
	for (let v = 0; v <= 0.8001; v += 0.1) {
		body += `<line x1="${n(sx(v))}" x2="${n(sx(v))}" y1="${m.t}" y2="${n(m.t + ph)}" stroke="${grid}"/>`;
		body += text(sx(v), m.t + ph + 14, v.toFixed(1), `class="tick" text-anchor="middle"`);
	}
	for (let v = 0; v <= 0.9001; v += 0.1) {
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${grid}"/>`;
		body += text(m.l - 5, sy(v) + 3.5, v.toFixed(1), `class="tick" text-anchor="end"`);
	}
	const img = gamutImage();
	if (img) {
		body += `<image href="${img}" x="${m.l}" y="${m.t}" width="${n(pw)}" height="${n(ph)}" preserveAspectRatio="none" clip-path="url(#${clip})"/>`;
	}
	body += `<path d="${path(
		locusXy.map(([x, y]) => [sx(x), sy(y)]),
		true
	)}" fill="none" stroke="${ink}" stroke-width="1"/>`;
	for (const [x, y, wl] of locusXy) {
		if (![460, 480, 500, 520, 540, 560, 580, 600, 620].includes(wl)) continue;
		const left = wl <= 500;
		body += text(
			sx(x) + (left ? -4 : 4),
			sy(y) + 3,
			String(wl),
			`class="tick small" text-anchor="${left ? 'end' : 'start'}"`
		);
	}
	body += `<path d="${path(planckian.map(([x, y]) => [sx(x), sy(y)]))}" fill="none" stroke="${ink}" stroke-width="1"/>`;
	for (const p of points) {
		if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
		body += `<circle cx="${n(sx(p.x))}" cy="${n(sy(p.y))}" r="4" fill="${p.colour}" stroke="#fff" stroke-width="1.4"/>`;
	}
	body += text(m.l + pw / 2, h - 4, 'x', `class="axis-title" text-anchor="middle"`);
	body += text(8, m.t + ph / 2, 'y', `class="axis-title" text-anchor="middle"`);
	return svg(size, n(h), body, 'CIE 1931 chromaticity diagram');
}

/**
 * A close-up of the CIE 1976 (u′, v′) diagram around the points: the Planckian locus with its
 * CCT marks, and the band of Duv ±0.006 that ANSI C78.377 allows.
 */
export function uvCloseUp(points: readonly ChromaPoint[], { w = 330, h = 330 } = {}) {
	const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
	const uv = pts.map((p) => {
		const [u, v] = xy2uv(p.x, p.y);
		return { ...p, u, v: 1.5 * v };
	});
	const locus = (duv: number) => {
		const out: [number, number][] = [];
		for (let T = 1500; T <= 20000; T += T < 4000 ? 25 : 100) {
			const [x, y] = planckianCalc_xy(T);
			const [u, v] = xy2uv(x, y);
			const [x2, y2] = planckianCalc_xy(T + 1);
			const [u2, v2] = xy2uv(x2, y2);
			// the normal to the locus in (u, v), where Duv is measured
			const du = u2 - u;
			const dv = v2 - v;
			const len = Math.hypot(du, dv);
			out.push([u - (dv / len) * duv, 1.5 * (v + (du / len) * duv)]);
		}
		return out;
	};
	const center = uv.length
		? [uv.reduce((s, p) => s + p.u, 0) / uv.length, uv.reduce((s, p) => s + p.v, 0) / uv.length]
		: [0.22, 0.5];
	const spread = uv.length
		? Math.max(...uv.map((p) => Math.max(Math.abs(p.u - center[0]), Math.abs(p.v - center[1]))))
		: 0;
	const half = Math.max(0.025, spread * 1.35);
	const m = { l: 44, r: 8, t: 8, b: 30 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const u0 = center[0] - half;
	const v0 = center[1] - half;
	const sx = (u: number) => m.l + ((u - u0) / (2 * half)) * pw;
	const sy = (v: number) => m.t + ph - ((v - v0) / (2 * half)) * ph;
	const clip = id('clip');
	let body = `<defs><clipPath id="${clip}"><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></clipPath></defs>`;
	const step = half > 0.05 ? 0.02 : half > 0.02 ? 0.01 : 0.005;
	for (let u = Math.ceil(u0 / step) * step; u <= u0 + 2 * half; u += step) {
		body += `<line x1="${n(sx(u))}" x2="${n(sx(u))}" y1="${m.t}" y2="${m.t + ph}" stroke="${grid}"/>`;
		body += text(sx(u), m.t + ph + 14, u.toFixed(3), `class="tick" text-anchor="middle"`);
	}
	for (let v = Math.ceil(v0 / step) * step; v <= v0 + 2 * half; v += step) {
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${grid}"/>`;
		body += text(m.l - 5, sy(v) + 3.5, v.toFixed(3), `class="tick" text-anchor="end"`);
	}
	let inner = '';
	const band = [...locus(0.006), ...locus(-0.006).reverse()];
	inner += `<path d="${path(
		band.map(([u, v]) => [sx(u), sy(v)]),
		true
	)}" fill="rgba(46,125,50,.08)" stroke="rgba(46,125,50,.35)" stroke-dasharray="4 3"/>`;
	// ANSI C78.376 lamp ellipses: 7 steps dashed, 3 steps solid
	for (const e of ansiEllipses) {
		for (const [steps, dash] of [
			[7, ' stroke-dasharray="3 2"'],
			[3, ''],
		] as const) {
			const pts = ellipsePoints(e, steps).map(({ x, y }) => {
				const [u, v] = xy2uv(x, y);
				return [sx(u), sy(1.5 * v)] as const;
			});
			inner += `<path d="${path(pts, true)}" fill="none" stroke="#8a6d3b" stroke-width="0.8" opacity="0.8"${dash}/>`;
		}
	}
	inner += `<path d="${path(locus(0).map(([u, v]) => [sx(u), sy(v)]))}" fill="none" stroke="${ink}" stroke-width="1.3"/>`;
	for (const T of [2000, 2700, 3000, 3500, 4000, 5000, 5600, 6500, 8000, 10000]) {
		const [x, y] = planckianCalc_xy(T);
		const [u, v] = xy2uv(x, y);
		inner += `<circle cx="${n(sx(u))}" cy="${n(sy(1.5 * v))}" r="2" fill="${ink}"/>`;
		inner += text(sx(u) + 3, sy(1.5 * v) - 5, `${T} K`, `class="tick small"`);
	}
	for (const p of uv) {
		inner += `<circle cx="${n(sx(p.u))}" cy="${n(sy(p.v))}" r="5" fill="${p.colour}" stroke="#fff" stroke-width="1.5"/>`;
		inner += text(sx(p.u) + 7, sy(p.v) + 4, p.label, `class="value"`);
	}
	body += `<g clip-path="url(#${clip})">${inner}</g>`;
	body += `<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${axis}"/>`;
	body += text(m.l + pw / 2, h - 4, 'u′', `class="axis-title" text-anchor="middle"`);
	body += text(10, m.t + ph / 2, 'v′', `class="axis-title" text-anchor="middle"`);
	return svg(w, h, body, 'CIE 1976 u′v′ close-up around the Planckian locus');
}

/** A flicker capture: illuminance against time. */
export function flickerWave(wave: readonly number[], durationMs: number, accent: string, { w = 680, h = 200 } = {}) {
	const m = { l: 48, r: 10, t: 10, b: 32 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const max = Math.max(...wave, 1e-9);
	const min = Math.min(...wave, 0);
	const sx = (i: number) => m.l + (i / Math.max(1, wave.length - 1)) * pw;
	const sy = (v: number) => m.t + ph - ((v - min) / (max - min || 1)) * ph;
	let body = '';
	for (let k = 0; k <= 4; k++) {
		const v = min + ((max - min) * k) / 4;
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${grid}"/>`;
		body += text(m.l - 5, sy(v) + 3.5, v.toFixed(v < 10 ? 1 : 0), `class="tick" text-anchor="end"`);
	}
	for (let k = 0; k <= 5; k++) {
		const x = m.l + (k / 5) * pw;
		body += `<line x1="${n(x)}" x2="${n(x)}" y1="${m.t}" y2="${m.t + ph}" stroke="${grid}"/>`;
		body += text(
			x,
			m.t + ph + 15,
			`${((durationMs * k) / 5).toFixed(durationMs < 50 ? 1 : 0)}`,
			`class="tick" text-anchor="middle"`
		);
	}
	const pts = wave.map((v, i) => [sx(i), sy(v)] as const);
	body += `<path d="${path(pts)}" fill="none" stroke="${accent}" stroke-width="1.3"/>`;
	body += text(m.l + pw / 2, h - 2, 'Time [ms]', `class="axis-title" text-anchor="middle"`);
	body += text(
		12,
		m.t + ph / 2,
		'Illuminance [lx]',
		`class="axis-title" text-anchor="middle" transform="rotate(-90 12 ${n(m.t + ph / 2)})"`
	);
	return svg(w, h, body, 'Flicker waveform');
}

/**
 * The capture's amplitude spectrum, as the Flicker page's FFT: each frequency component's
 * amplitude [lx], from DC to the capture's Nyquist frequency. The flicker frequency is marked,
 * and the strongest other peaks named.
 * @param spectrum amplitudes of bins 0…N/2 − 1 (lib/flicker calcFft)
 * @param binHz bin spacing [Hz]: 1000 / the capture's length in ms
 */
export function flickerFft(
	spectrum: ArrayLike<number>,
	binHz: number,
	fc: number,
	accent: string,
	{ w = 680, h = 200 } = {}
) {
	const m = { l: 48, r: 10, t: 16, b: 32 };
	const pw = w - m.l - m.r;
	const ph = h - m.t - m.b;
	const bins = spectrum.length;
	const fMax = (bins - 1) * binHz;
	const kHz = fMax >= 2000;
	const max = Math.max(...Array.from(spectrum).slice(1), 1e-9);
	const sx = (f: number) => m.l + (f / fMax) * pw;
	const sy = (v: number) => m.t + ph - (Math.max(0, v) / (max * 1.08)) * ph;
	let body = '';
	for (let k = 0; k <= 4; k++) {
		const v = (max * 1.08 * k) / 4;
		body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(v))}" y2="${n(sy(v))}" stroke="${grid}"/>`;
		body += text(m.l - 5, sy(v) + 3.5, v.toFixed(v < 1 ? 2 : v < 10 ? 1 : 0), `class="tick" text-anchor="end"`);
	}
	const step = niceStep(fMax / 6);
	for (let f = 0; f <= fMax + 1e-9; f += step) {
		body += `<line x1="${n(sx(f))}" x2="${n(sx(f))}" y1="${m.t}" y2="${m.t + ph}" stroke="${grid}"/>`;
		body += text(
			sx(f),
			m.t + ph + 15,
			kHz ? (f / 1000).toFixed(step < 1000 ? 1 : 0) : f.toFixed(0),
			`class="tick" text-anchor="middle"`
		);
	}
	// bin 0 is the mean, which calcFft removes: start the trace at bin 1
	const pts: (readonly [number, number])[] = [];
	for (let i = 1; i < bins; i++) pts.push([sx(i * binHz), sy(spectrum[i])]);
	if (pts.length) {
		body += `<path d="${path([[pts[0][0], sy(0)], ...pts, [pts[pts.length - 1][0], sy(0)]], true)}" fill="${tint(accent, 0.18)}"/>`;
		body += `<path d="${path(pts)}" fill="none" stroke="${accent}" stroke-width="1.2" stroke-linejoin="round"/>`;
	}
	// peaks: local maxima well above the spectrum's median, strongest first
	const sorted = Array.from(spectrum)
		.slice(1)
		.sort((a, b) => a - b);
	const floor = sorted[Math.floor(sorted.length / 2)] ?? 0;
	const peaks: number[] = [];
	for (let i = 2; i < bins - 1; i++) {
		if (
			spectrum[i] > spectrum[i - 1] &&
			spectrum[i] >= spectrum[i + 1] &&
			spectrum[i] > 3 * floor &&
			spectrum[i] > 0.05 * max
		)
			peaks.push(i);
	}
	peaks.sort((a, b) => spectrum[b] - spectrum[a]);
	const freqText = (f: number) => (f < 1000 ? `${f.toFixed(f < 100 ? 1 : 0)} Hz` : `${(f / 1000).toFixed(2)} kHz`);
	const fcMarked = Number.isFinite(fc) && fc > 0 && fc <= fMax;
	// the flicker frequency's own peak is named by its marker
	const labelled: number[] = fcMarked ? [fc / binHz] : [];
	for (const i of peaks) {
		if (labelled.length >= 5) break;
		// keep labels apart
		if (labelled.some((j) => Math.abs(sx(j * binHz) - sx(i * binHz)) < 30)) continue;
		labelled.push(i);
		body += `<circle cx="${n(sx(i * binHz))}" cy="${n(sy(spectrum[i]))}" r="2.4" fill="${accent}"/>`;
		body += text(
			sx(i * binHz),
			sy(spectrum[i]) - 6,
			freqText(i * binHz),
			`class="tick small" text-anchor="middle"`
		);
	}
	if (fcMarked) {
		body += `<line x1="${n(sx(fc))}" x2="${n(sx(fc))}" y1="${m.t}" y2="${m.t + ph}" stroke="#c62828" stroke-width="1" stroke-dasharray="4 3"/>`;
		body += text(sx(fc) + 4, m.t + 9, `fc ${freqText(fc)}`, `class="value" style="fill:#c62828"`);
	}
	body += `<line x1="${m.l}" x2="${m.l + pw}" y1="${n(sy(0))}" y2="${n(sy(0))}" stroke="${axis}"/>`;
	body += text(
		m.l + pw / 2,
		h - 2,
		kHz ? 'Frequency [kHz]' : 'Frequency [Hz]',
		`class="axis-title" text-anchor="middle"`
	);
	body += text(
		12,
		m.t + ph / 2,
		'Amplitude [lx]',
		`class="axis-title" text-anchor="middle" transform="rotate(-90 12 ${n(m.t + ph / 2)})"`
	);
	return svg(w, h, body, 'Flicker spectrum (FFT)');
}

/** A round axis step (1, 2 or 5 × 10ⁿ) near `raw`. */
function niceStep(raw: number) {
	const p = 10 ** Math.floor(Math.log10(raw));
	const k = raw / p;
	return (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10) * p;
}

/** A horizontal gauge 0…100 for a score, coloured by its grade. */
export function scoreGauge(value: number, colour: string, { w = 160, h = 8 } = {}) {
	const v = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
	return svg(
		w,
		h,
		`<rect width="${w}" height="${h}" rx="${h / 2}" fill="#eceff2"/><rect width="${n((w * v) / 100)}" height="${h}" rx="${h / 2}" fill="${colour}"/>`,
		'score gauge'
	);
}

/** Colours of the α-opic quantities, after the photoreceptors they belong to. */
export const alphaOpicColours: Readonly<Record<AlphaOpic, string>> = Object.freeze({
	sc: '#5b6ee1',
	mc: '#43a047',
	lc: '#e53935',
	rh: '#8d8d8d',
	mel: '#0097b2',
});

/** One horizontal bar per α-opic quantity, with its value at the end. */
export function alphaOpicBars(values: PerAlphaOpic, digits: number, unit: string, { w = 360, h = 150 } = {}) {
	const m = { l: 76, r: 64, t: 6, b: 6 };
	const pw = w - m.l - m.r;
	const row = (h - m.t - m.b) / alphaOpics.length;
	const max = Math.max(...alphaOpics.map((a) => values[a]).filter(Number.isFinite), 1e-9);
	let body = '';
	alphaOpics.forEach((a, i) => {
		const v = values[a];
		const y = m.t + i * row;
		const bw = Number.isFinite(v) ? (Math.max(0, v) / max) * pw : 0;
		body += text(
			m.l - 6,
			y + row / 2 + 3.5,
			alphaOpicNames[a],
			`class="tick${a === 'mel' ? ' strong' : ''}" text-anchor="end"`
		);
		body += `<rect x="${m.l}" y="${n(y + row * 0.18)}" width="${n(pw)}" height="${n(row * 0.64)}" fill="#f1f3f5" rx="2"/>`;
		body += `<rect x="${m.l}" y="${n(y + row * 0.18)}" width="${n(bw)}" height="${n(row * 0.64)}" fill="${alphaOpicColours[a]}" rx="2"/>`;
		body += text(
			m.l + bw + 5,
			y + row / 2 + 3.5,
			Number.isFinite(v) ? `${v.toFixed(digits)}${unit}` : '—',
			`class="value"`
		);
	});
	return svg(w, h, body, 'α-opic quantities');
}

/** PPFD split into its blue, green and red bands, as one stacked bar. */
export function bandBar(shares: { blue: number; green: number; red: number }, { w = 360, h = 46 } = {}) {
	const parts = [
		['Blue 400–500', shares.blue, '#3f6fd8'],
		['Green 500–600', shares.green, '#43a047'],
		['Red 600–700', shares.red, '#e53935'],
	] as const;
	let x = 0;
	let body = '';
	for (const [label, v, colour] of parts) {
		const bw = (Math.max(0, Number.isFinite(v) ? v : 0) / 100) * w;
		body += `<rect x="${n(x)}" y="0" width="${n(bw)}" height="22" fill="${colour}"/>`;
		if (bw > 40)
			body += text(
				x + bw / 2,
				15,
				`${v.toFixed(0)} %`,
				`class="value" fill="#fff" style="fill:#fff" text-anchor="middle"`
			);
		body += text(x + 2, 38, label, 'class="tick small"');
		x += bw;
	}
	return svg(w, h, body, 'Blue, green and red shares of PPFD');
}

/** `#rrggbb` between white (t = 0) and `hex` (t = 1). */
function tint(hex: string, t: number) {
	const c = Number.parseInt(hex.slice(1), 16);
	const mix = (v: number) => Math.round(255 + (v - 255) * Math.max(0, Math.min(1, t)));
	const r = mix((c >> 16) & 255);
	const g = mix((c >> 8) & 255);
	const b = mix(c & 255);
	return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

export type SurveyView = 'lux' | 'stops' | 'cct';

const stopsAbove = '#d1902a';
const stopsBelow = '#4a6fd1';
const warmer = '#e07b2c';
const cooler = '#5b72d6';

/** Stops with their sign, to a tenth: "+1.3", "−0.5", "0". */
export function fmtStops(v: number) {
	if (!Number.isFinite(v)) return '—';
	const r = Math.round(v * 10) / 10;
	return r === 0 ? '0' : `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(1)}`;
}

/**
 * The survey on the room's floor plan, the near wall at the bottom as on the Survey page.
 * `view` picks what colours it: illuminance from E_min (palest) to E_max (the accent); stops
 * from the reference, above it in amber and below in blue; or colour temperature warmer or
 * cooler than the mean, in mired. With `hex`, a mesh of small hexagons is shaded by the
 * estimate between the readings, fading to grey where it rests on few of them, as the Survey
 * page's hex view; otherwise each point's cell is shaded by its reading.
 */
export function surveyMap(
	s: Survey,
	stats: SurveyStats,
	accent: string,
	{ view = 'lux' as SurveyView, hex = true, w = 680, maxH = 520, labels = true } = {}
) {
	const pad = 30;
	const scale = Math.min((w - pad - 8) / s.width, (maxH - pad - 8) / s.length);
	const W = s.width * scale;
	const L = s.length * scale;
	const cw = W / s.cols;
	const ch = L / s.rows;
	const h = L + pad + 8;
	const ox = pad;
	const oy = 8;
	const ref = referenceLux(s);
	const maxStops = s.points.reduce((m, p) => (p ? Math.max(m, Math.abs(stopsFrom(p.lux, ref.lux)) || 0) : m), 0);
	const mireds = s.points.filter((p) => p && p.cct > 0).map((p) => 1e6 / (p as SurveyPoint).cct);
	const meanMired = mireds.length ? mireds.reduce((a, b) => a + b, 0) / mireds.length : Number.NaN;
	const maxDev = mireds.reduce((m, v) => Math.max(m, Math.abs(v - meanMired)), 0);
	const span = stats.max - stats.min;

	/** The colour for a reading (or an estimate) and how strongly it is coloured, 0…1. */
	const shade = (lux: number, mired: number): [string, number] | null => {
		if (view === 'lux') {
			if (!Number.isFinite(lux)) return null;
			return [accent, span > 0 ? 0.12 + (0.88 * (lux - stats.min)) / span : 0.6];
		}
		if (view === 'stops') {
			const st = stopsFrom(lux, ref.lux);
			if (!Number.isFinite(st) || !(maxStops > 0)) return null;
			return [
				st >= 0 ? stopsAbove : stopsBelow,
				0.08 + (0.8 * Math.min(1, Math.abs(st))) / Math.max(maxStops, 1e-9),
			];
		}
		if (!Number.isFinite(mired) || !(maxDev > 0)) return null;
		const dev = mired - meanMired;
		return [dev > 0 ? warmer : cooler, 0.08 + 0.7 * Math.min(1, Math.abs(dev) / maxDev)];
	};
	const clip = id('room');
	let mesh = '';
	if (hex) {
		let r = Math.min(cw, ch) / 3 / Math.sqrt(3);
		r = Math.max(r, Math.sqrt((W * L) / (1500 * 1.5 * Math.sqrt(3))));
		for (const c of hexCentres(W, L, r)) {
			const xm = (c.x / W) * s.width;
			const ym = ((L - c.y) / L) * s.length;
			const lux = interpolateAt(s, xm, ym, (p) => p.lux);
			const mired = interpolateAt(s, xm, ym, (p) => (p.cct > 0 ? 1e6 / p.cct : Number.NaN));
			const sh = Number.isFinite(lux.value) ? shade(lux.value, mired.value) : null;
			const fill = sh ? tint(sh[0], sh[1] * lux.measured) : '#f1f3f5';
			mesh += `<polygon points="${hexPoints(ox + c.x, oy + c.y, r * 0.94)}" fill="${fill}"/>`;
		}
		mesh = `<defs><clipPath id="${clip}"><rect x="${ox}" y="${oy}" width="${n(W)}" height="${n(L)}"/></clipPath></defs><g clip-path="url(#${clip})">${mesh}</g>`;
	}
	let body = `<rect x="${ox}" y="${oy}" width="${n(W)}" height="${n(L)}" fill="#fff"/>${mesh}`;
	const font = Math.max(6, Math.min(11, cw / 4.5, ch / 2.2));
	const minIndex = s.points.reduce<number>(
		(best, p, i) => (p && (best < 0 || p.lux < (s.points[best] as SurveyPoint).lux) ? i : best),
		-1
	);
	s.points.forEach((p, i) => {
		const col = i % s.cols;
		const row = Math.floor(i / s.cols);
		const x = ox + col * cw;
		const y = oy + L - (row + 1) * ch;
		const cx = x + cw / 2;
		const cy = y + ch / 2;
		let dark = false;
		if (!hex) {
			const sh = p ? shade(p.lux, p.cct > 0 ? 1e6 / p.cct : Number.NaN) : null;
			dark = !!sh && sh[1] > 0.6;
			body += `<rect x="${n(x)}" y="${n(y)}" width="${n(cw)}" height="${n(ch)}" fill="${sh ? tint(sh[0], sh[1]) : '#f4f5f7'}" stroke="#fff" stroke-width="0.8"/>`;
		}
		if (!p) {
			body += `<circle cx="${n(cx)}" cy="${n(cy)}" r="1.4" fill="${axis}"/>`;
			return;
		}
		if (labels) {
			const label =
				view === 'lux'
					? p.lux.toFixed(p.lux < 100 ? 1 : 0)
					: view === 'stops'
						? fmtStops(stopsFrom(p.lux, ref.lux))
						: p.cct > 0
							? p.cct.toFixed(0)
							: '—';
			const halo = hex ? ' stroke="#fff" stroke-width="2.6" paint-order="stroke" stroke-linejoin="round"' : '';
			body += text(
				cx,
				cy + font * 0.36,
				label,
				`class="value" style="font-size:${n(font)}px;fill:${dark ? '#fff' : ink}" text-anchor="middle"${halo}`
			);
		} else {
			body += `<circle cx="${n(cx)}" cy="${n(cy)}" r="1.5" fill="${ink}" opacity="0.5"/>`;
		}
		if (i === ref.point) {
			body += `<rect x="${n(x + 1.5)}" y="${n(y + 1.5)}" width="${n(cw - 3)}" height="${n(ch - 3)}" fill="none" stroke="${ink}" stroke-width="1.6" rx="2"/>`;
			body += text(
				x + 4,
				y + 3 + font * 0.7,
				'REF',
				`class="value" style="font-size:${n(font * 0.75)}px;fill:${ink}" stroke="#fff" stroke-width="2.2" paint-order="stroke"`
			);
		}
		if (i === minIndex && stats.n > 1) {
			body += `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(Math.min(cw, ch) * 0.4)}" fill="none" stroke="#c62828" stroke-width="1.4" stroke-dasharray="4 3"/>`;
		}
	});
	body += `<rect x="${ox}" y="${oy}" width="${n(W)}" height="${n(L)}" fill="none" stroke="${ink}" stroke-width="1.5"/>`;
	body += text(ox + W / 2, h - 2, `${s.width} m · ${s.cols} points`, `class="axis-title" text-anchor="middle"`);
	body += text(
		10,
		oy + L / 2,
		`${s.length} m · ${s.rows} rows`,
		`class="axis-title" text-anchor="middle" transform="rotate(-90 10 ${n(oy + L / 2)})"`
	);
	// a plan keeps its own size, so a long room doesn't grow past its height limit
	return svg(n(ox + W + 8), n(h), body, 'Illuminance survey on the floor plan').replace(
		'class="chart"',
		'class="chart plan"'
	);
}
