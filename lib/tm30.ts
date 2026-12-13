/**
 * ANSI/IES TM-30-18 colour rendering: the fidelity index Rf (the same as CIE 224:2017's), the
 * gamut index Rg, and the per hue-bin values (Rf,hj, Rcs,hj, Rhs,hj) behind the colour vector
 * graphic.
 *
 * The 99 colour evaluation samples (CES) are viewed with the CIE 1964 10° observer under the
 * test light and under a reference of the same CCT, and compared in CAM02-UCS. Spectra are
 * 380…780 nm in 5 nm steps, as everywhere else in the app.
 */
import { CIE1931_2DEG_CMF } from './CMF';
import { SPDofD, SPDofPlanck } from './spdIlluminants';
import { CES, CIE1964_10DEG_CMF } from './tm30Data';

export const HUE_BINS = 16;
const BIN_WIDTH = 360 / HUE_BINS;
/** CIE 224 scale factor: ΔE' to Rf. */
const CF = 6.73;
/** Skin tones among the CES (CES15 and CES18). */
const SKIN = [14, 17];

/** Tristimulus of a light, or of a sample under it when `refl` is given. Unnormalised. */
function tristimulus(spd: ArrayLike<number>, cmf: Float64Array, refl?: ArrayLike<number>) {
	let X = 0;
	let Y = 0;
	let Z = 0;
	for (let i = 0; i < spd.length; i++) {
		const p = refl ? spd[i] * refl[i] : spd[i];
		X += p * cmf[i * 3];
		Y += p * cmf[i * 3 + 1];
		Z += p * cmf[i * 3 + 2];
	}
	return [X, Y, Z];
}

function uv1960([X, Y, Z]: number[]) {
	const d = X + 15 * Y + 3 * Z;
	return [(4 * X) / d, (6 * Y) / d];
}

/** Planckian locus in CIE 1960 uv, with the 2° observer. */
function planckUv(T: number) {
	return uv1960(tristimulus(SPDofPlanck(T), CIE1931_2DEG_CMF));
}

/**
 * CCT and Duv by the shortest distance to the Planckian locus in CIE 1960 uv (as Ohno's
 * method finds it), with the 2° observer as CIE 224 uses for the CCT.
 */
export function cctDuv(spd: ArrayLike<number>) {
	const [u, v] = uv1960(tristimulus(spd, CIE1931_2DEG_CMF));
	// Distance is minimised on a log-T scale: a coarse scan, then golden-section refinement.
	const dist = (lt: number) => {
		const [up, vp] = planckUv(Math.exp(lt));
		return Math.hypot(u - up, v - vp);
	};
	const lo = Math.log(1000);
	const hi = Math.log(100000);
	const n = 60;
	let best = 0;
	let bestD = Number.POSITIVE_INFINITY;
	for (let k = 0; k <= n; k++) {
		const d = dist(lo + ((hi - lo) * k) / n);
		if (d < bestD) {
			bestD = d;
			best = k;
		}
	}
	let a = lo + ((hi - lo) * Math.max(0, best - 1)) / n;
	let b = lo + ((hi - lo) * Math.min(n, best + 1)) / n;
	const g = (Math.sqrt(5) - 1) / 2;
	let c = b - g * (b - a);
	let d = a + g * (b - a);
	let fc = dist(c);
	let fd = dist(d);
	for (let k = 0; k < 60; k++) {
		if (fc < fd) {
			b = d;
			d = c;
			fd = fc;
			c = b - g * (b - a);
			fc = dist(c);
		} else {
			a = c;
			c = d;
			fc = fd;
			d = a + g * (b - a);
			fd = dist(d);
		}
	}
	const CCT = Math.exp((a + b) / 2);
	const [up, vp] = planckUv(CCT);
	const Duv = Math.sign(v - vp) * Math.hypot(u - up, v - vp);
	return { CCT, Duv };
}

/**
 * The CIE 224 / TM-30-18 reference: Planckian below 4000 K, CIE daylight above 5000 K, and a
 * mix of the two, at equal luminance, in between.
 */
export function referenceIlluminant(CCT: number) {
	// The D series is defined on the old c2 = 1.4380e-2: shift the CCT as CIE 224 does.
	const daylight = () => SPDofD((CCT * 1.4388) / 1.438);
	if (CCT < 4000) return SPDofPlanck(CCT);
	if (CCT > 5000) return daylight();
	const p = SPDofPlanck(CCT);
	const dl = daylight();
	const yp = tristimulus(p, CIE1931_2DEG_CMF)[1];
	const yd = tristimulus(dl, CIE1931_2DEG_CMF)[1];
	const m = (CCT - 4000) / 1000;
	return p.map((v, i) => ((1 - m) * v) / yp + (m * dl[i]) / yd);
}

// CIECAM02, as CIE 224 sets it up: LA = 100 cd/m², Yb = 20, average surround, full adaptation.
const M_CAT02 = [
	[0.7328, 0.4296, -0.1624],
	[-0.7036, 1.6975, 0.0061],
	[0.003, 0.0136, 0.9834],
];
const M_HPE = [
	[0.38971, 0.68898, -0.07868],
	[-0.22981, 1.1834, 0.04641],
	[0, 0, 1],
];
function inv3(m: number[][]) {
	const [[a, b, c], [d, e, f], [g, h, i]] = m;
	const A = e * i - f * h;
	const B = -(d * i - f * g);
	const C = d * h - e * g;
	const det = a * A + b * B + c * C;
	return [
		[A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
		[B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
		[C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
	];
}
function mul3(m: number[][], v: number[]) {
	return m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
}
function mmul3(p: number[][], q: number[][]) {
	return p.map((r) => [0, 1, 2].map((j) => r[0] * q[0][j] + r[1] * q[1][j] + r[2] * q[2][j]));
}
const M_HPE_CAT02inv = mmul3(M_HPE, inv3(M_CAT02));
const LA = 100;
const YB = 20;
const NC = 1;
const C_SURROUND = 0.69;
const k = 1 / (5 * LA + 1);
const FL = 0.2 * k ** 4 * (5 * LA) + 0.1 * (1 - k ** 4) ** 2 * Math.cbrt(5 * LA);
const n = YB / 100;
const Nbb = 0.725 * n ** -0.2;
const z = 1.48 + Math.sqrt(n);

/** CAM02-UCS J'a'b' of `XYZ` seen under a white of `XYZw` (Yw = 100). */
export function camUcs(XYZ: number[], XYZw: number[]) {
	const RGBw = mul3(M_CAT02, XYZw);
	const D = [100 / RGBw[0], 100 / RGBw[1], 100 / RGBw[2]];
	const compress = (rgbc: number[]) =>
		mul3(M_HPE_CAT02inv, rgbc).map((x) => {
			const f = (FL * Math.abs(x)) / 100;
			return (Math.sign(x) * 400 * f ** 0.42) / (27.13 + f ** 0.42) + 0.1;
		});
	const aw = compress(RGBw.map((x, i) => x * D[i]));
	const Aw = (2 * aw[0] + aw[1] + aw[2] / 20 - 0.305) * Nbb;
	const [Ra, Ga, Ba] = compress(mul3(M_CAT02, XYZ).map((x, i) => x * D[i]));
	const a = Ra - (12 * Ga) / 11 + Ba / 11;
	const b = (Ra + Ga - 2 * Ba) / 9;
	const h = Math.atan2(b, a);
	const et = 0.25 * (Math.cos(h + 2) + 3.8);
	const A = (2 * Ra + Ga + Ba / 20 - 0.305) * Nbb;
	const J = 100 * (A / Aw) ** (C_SURROUND * z);
	const t = ((50000 / 13) * NC * Nbb * et * Math.hypot(a, b)) / (Ra + Ga + (21 * Ba) / 20);
	const C = t ** 0.9 * Math.sqrt(J / 100) * (1.64 - 0.29 ** n) ** 0.73;
	const M = C * FL ** 0.25;
	const Jp = (1.7 * J) / (1 + 0.007 * J);
	const Mp = Math.log(1 + 0.0228 * M) / 0.0228;
	return [Jp, Mp * Math.cos(h), Mp * Math.sin(h)];
}

/** J'a'b' of every CES under a light. */
function cesColours(spd: ArrayLike<number>) {
	const w = tristimulus(spd, CIE1964_10DEG_CMF);
	const s = 100 / w[1];
	const XYZw = w.map((v) => v * s);
	return CES.map((refl) =>
		camUcs(
			tristimulus(spd, CIE1964_10DEG_CMF, refl).map((v) => v * s),
			XYZw
		)
	);
}

/** CIE 224 ΔE' to a 0…100 fidelity score. */
export const fidelity = (dE: number) => 10 * Math.log(Math.exp((100 - CF * dE) / 10) + 1);

/** Shoelace area of a closed polygon. */
function area(pts: number[][]) {
	let s = 0;
	for (let i = 0; i < pts.length; i++) {
		const [x0, y0] = pts[i];
		const [x1, y1] = pts[(i + 1) % pts.length];
		s += x0 * y1 - x1 * y0;
	}
	return Math.abs(s) / 2;
}

export type TM30 = {
	CCT: number;
	Duv: number;
	/** Fidelity index. */
	Rf: number;
	/** Gamut index. */
	Rg: number;
	/** Fidelity of the skin-tone samples (CES15, CES18). */
	RfSkin: number;
	/** Per sample, CES1…CES99. */
	Rfi: number[];
	/** Per hue bin, h1…h16. */
	Rfh: number[];
	/** Local chroma shift (fraction; × 100 for %). */
	Rcsh: number[];
	/** Local hue shift (radians, relative to the reference chroma). */
	Rhsh: number[];
	/** Colour vector graphic: the reference bin averages normalised to the unit circle, and the test's. */
	cvg: { ref: [number, number]; test: [number, number] }[];
	/** How many samples fell in each bin. */
	counts: number[];
};

/**
 * TM-30-18 of a light.
 * @param spd 380…780 nm in 5 nm steps.
 * @returns null when the spectrum has no light in it.
 */
export function calcTM30(spd: ArrayLike<number>): TM30 | null {
	const Y = tristimulus(spd, CIE1931_2DEG_CMF)[1];
	if (!(Y > 0) || !Array.prototype.every.call(spd, Number.isFinite)) return null;
	const { CCT, Duv } = cctDuv(spd);
	if (!Number.isFinite(CCT)) return null;
	const test = cesColours(spd);
	const ref = cesColours(referenceIlluminant(CCT));

	const dE = test.map((t, i) => Math.hypot(t[0] - ref[i][0], t[1] - ref[i][1], t[2] - ref[i][2]));
	const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

	// Bin by the sample's hue under the reference.
	const bins: number[][] = Array.from({ length: HUE_BINS }, () => []);
	ref.forEach(([, a, b], i) => {
		const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
		bins[Math.min(HUE_BINS - 1, Math.floor(h / BIN_WIDTH))].push(i);
	});
	const avg = (cols: number[][], idx: number[]) =>
		[mean(idx.map((i) => cols[i][1])), mean(idx.map((i) => cols[i][2]))] as [number, number];
	const refAvg = bins.map((idx) => avg(ref, idx));
	const testAvg = bins.map((idx) => avg(test, idx));

	const Rcsh: number[] = [];
	const Rhsh: number[] = [];
	const cvg: TM30['cvg'] = [];
	for (let j = 0; j < HUE_BINS; j++) {
		// the bin's mid-hue
		const th = ((j + 0.5) * BIN_WIDTH * Math.PI) / 180;
		const [ar, br] = refAvg[j];
		const [at, bt] = testAvg[j];
		const Cr = Math.hypot(ar, br);
		const da = (at - ar) / Cr;
		const db = (bt - br) / Cr;
		Rcsh.push(da * Math.cos(th) + db * Math.sin(th));
		Rhsh.push(-da * Math.sin(th) + db * Math.cos(th));
		cvg.push({ ref: [Math.cos(th), Math.sin(th)], test: [Math.cos(th) + da, Math.sin(th) + db] });
	}

	return {
		CCT,
		Duv,
		Rf: fidelity(mean(dE)),
		Rg: (100 * area(testAvg)) / area(refAvg),
		RfSkin: fidelity(mean(SKIN.map((i) => dE[i]))),
		Rfi: dE.map(fidelity),
		Rfh: bins.map((idx) => fidelity(mean(idx.map((i) => dE[i])))),
		Rcsh,
		Rhsh,
		cvg,
		counts: bins.map((idx) => idx.length),
	};
}

/** The colours TM-30 gives the 16 hue bins, h1 (red) round to h16 (purple-red). */
export const binColours = Object.freeze([
	'#e62828',
	'#e74b4b',
	'#fb812e',
	'#ffb529',
	'#cbca46',
	'#7eb94c',
	'#41c06d',
	'#009c7c',
	'#16bcb0',
	'#00a4bf',
	'#0085c3',
	'#3b62aa',
	'#4568ae',
	'#6a4e85',
	'#9d69a1',
	'#a74f81',
]);
