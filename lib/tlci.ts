/**
 * Television Lighting Consistency Index (TLCI-2012) and Television Luminaire Matching
 * Factor (TLMF-2013), after EBU Tech 3355 (March 2017).
 *
 * A notional camera (EBU standard responsivities, optimised matrix, 90 % saturation,
 * BT.709 OETF) shoots the ColorChecker lit by the test and by a reference luminaire, a
 * BT.709 display (gamma 2.4) shows both, and CIEDE2000 measures how far apart they look.
 * TLCI: the reference is computed from the test's CCT, the camera is white-balanced to each
 * luminaire in turn and only the 18 colour patches count. TLMF: the reference is another
 * (measured) luminaire, the camera is balanced to it only, and all 24 patches count.
 */
import { type DaylightBasis, SPDofD } from './spdIlluminants';
import { ebuCamera, ebuCMF, ebuColorChecker, ebuDaylightS } from './tlciData';

/** Wavelengths of the method: 380-760 nm, 5 nm steps. */
const N = ebuCMF.length; // 77

/** The optimised camera matrix (Appendix 5); rows are the R, G and B outputs. */
const cameraMatrix = Object.freeze([
	[1.182, -0.209, 0.027],
	[0.107, 0.89, 0.003],
	[0.04, -0.134, 1.094],
]);
/** Saturation 90 %: a = (1 - S/100) / 3 [24]. */
const satA = (1 - 90 / 100) / 3;
/** BT.709 display synthesis matrix [29]. */
const displayMatrix = Object.freeze([
	[0.412391, 0.357584, 0.180481],
	[0.212639, 0.715169, 0.072192],
	[0.019331, 0.119195, 0.950532],
]);
/** Reflectance the camera is balanced and exposed on: the white patch gives peak white. */
const neutral = 0.9;
/** Qa = 100 / (1 + (ΔEa / k)^p) [58]. */
const qaK = 3.16;
const qaP = 2.4;
/** The just noticeable chromaticity distance d is counted in [1.1.1]. */
const jnd = 0.0054;

export const patchNames = Object.freeze([
	'Dark skin',
	'Light skin',
	'Blue sky',
	'Foliage',
	'Blue flower',
	'Bluish green',
	'Orange',
	'Purplish blue',
	'Moderate red',
	'Purple',
	'Yellow green',
	'Orange yellow',
	'Blue',
	'Green',
	'Red',
	'Yellow',
	'Magenta',
	'Cyan',
	'White',
	'Neutral 8',
	'Neutral 6.5',
	'Neutral 5',
	'Neutral 3.5',
	'Black',
]);
/** Hue sectors of the colourist's advice table, 30° each, starting from red. */
export const sectorNames = Object.freeze(['R', 'R/Y', 'Y', 'Y/G', 'G', 'G/C', 'C', 'C/B', 'B', 'B/M', 'M', 'M/R']);

type Vec3 = [number, number, number];

const mul3 = (m: readonly (readonly number[])[], v: readonly number[]): Vec3 => [
	m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
	m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
	m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];

/** Take an SPD of 380-780 nm in 5 nm steps (the app's own format) to the method's 380-760 nm. */
function toEbuRange(spd: ArrayLike<number>): Float64Array {
	if (spd.length < N) throw new Error(`SPD needs ${N} values from 380 nm, got ${spd.length}`);
	return Float64Array.from({ length: N }, (_, i) => spd[i]);
}

function xyzOf(spd: Float64Array): Vec3 {
	const xyz: Vec3 = [0, 0, 0];
	for (let i = 0; i < N; i++) {
		for (let c = 0; c < 3; c++) xyz[c] += spd[i] * ebuCMF[i][c];
	}
	return xyz;
}

function uvOf(spd: Float64Array): [number, number] {
	const [X, Y, Z] = xyzOf(spd);
	const den = X + 15 * Y + 3 * Z;
	return [(4 * X) / den, (6 * Y) / den];
}

/** Planckian radiator normalised to 100 at 560 nm [9]. */
export function planckSpd(T: number): Float64Array {
	const c2 = 1.435e7;
	const at = (l: number) => 1 / (l ** 5 * (Math.exp(c2 / (l * T)) - 1));
	const n = at(560);
	return Float64Array.from({ length: N }, (_, i) => (100 * at(380 + 5 * i)) / n);
}

/**
 * The method's daylight [10]-[14]: its own S0, S1, S2 table (Appendix 3, which differs from
 * CIE 15's between the 10 nm points) and its M1, M2 coefficients.
 */
const ebuDaylightBasis: DaylightBasis = Object.freeze({
	S: Float64Array.from(ebuDaylightS.flat()),
	M1: [-1.34674, -1.77861, 5.90757],
	M2: [0.03638, -31.44464, 30.064],
	den: [0.02387, 0.25539, -0.73217],
});

/** The method's daylight radiator, normalised to 100 at 560 nm. */
export function daylightSpd(T: number): Float64Array {
	const spd = SPDofD(T, ebuDaylightBasis);
	const n = spd[36]; // 560 nm
	return spd.map((v) => (100 * v) / n);
}

/** Nearest point of a locus T -> uv to (u, v) in [Tmin, Tmax], by golden-section search over mired. */
function nearestOnLocus(locus: (T: number) => [number, number], u: number, v: number, Tmin: number, Tmax: number) {
	const dist2 = (m: number) => {
		const [uL, vL] = locus(1e6 / m);
		return (u - uL) ** 2 + (v - vL) ** 2;
	};
	let lo = 1e6 / Tmax;
	let hi = 1e6 / Tmin;
	const g = (Math.sqrt(5) - 1) / 2;
	let a = hi - g * (hi - lo);
	let b = lo + g * (hi - lo);
	let fa = dist2(a);
	let fb = dist2(b);
	for (let i = 0; i < 60; i++) {
		if (fa < fb) {
			hi = b;
			b = a;
			fb = fa;
			a = hi - g * (hi - lo);
			fa = dist2(a);
		} else {
			lo = a;
			a = b;
			fa = fb;
			b = lo + g * (hi - lo);
			fb = dist2(b);
		}
	}
	const T = 1e6 / ((lo + hi) / 2);
	const [uL, vL] = locus(T);
	const dist = Math.hypot(u - uL, v - vL);
	return { T, d: (v > vL ? -dist : dist) / jnd };
}

const planckUv = (T: number) => uvOf(planckSpd(T));
const daylightUv = (T: number) => uvOf(daylightSpd(T));

/**
 * CCT and the distance d to it in units of 0.0054, negative on the green side [1.1.1].
 * As in the method's Appendix 2, the locus is Planckian up to 5000 K and daylight above:
 * a light whose nearest Planckian point would be past 5000 K is matched on the daylight locus.
 */
export function cctOf(spdIn: ArrayLike<number>): { CCT: number; d: number } {
	const [u, v] = uvOf(toEbuRange(spdIn));
	const p = nearestOnLocus(planckUv, u, v, 1000, 5000);
	if (p.T < 4999) return { CCT: p.T, d: p.d };
	const dl = nearestOnLocus(daylightUv, u, v, 5000, 25000);
	return { CCT: dl.T, d: dl.d };
}

export type Reference = { name: string; spd: Float64Array };

/**
 * The TLCI reference luminaire for a CCT [1.1.2]: Planckian under 3400 K, daylight over
 * 5000 K, and between them a linear mix of Planckian 3400 K and daylight 5000 K [15].
 */
export function tlciReference(CCT: number): Reference {
	const T = Math.round(CCT);
	if (CCT < 3400) return { name: `P${T}`, spd: planckSpd(CCT) };
	if (CCT > 5000) return { name: `D${T}`, spd: daylightSpd(CCT) };
	const P = planckSpd(3400);
	const D = daylightSpd(5000);
	return { name: `M${T}`, spd: P.map((p, i) => (D[i] * (CCT - 3400) + p * (5000 - CCT)) / (5000 - 3400)) };
}

/** BT.709 OETF [26], mirrored below zero so a clipped patch still has a value to show. */
function oetf(L: number) {
	const s = Math.sign(L);
	const a = Math.abs(L);
	return s * (a < 0.018 ? 4.5 * a : 1.099 * a ** 0.45 - 0.099);
}

/** Linear camera signals Σ P·S·c̄ of a reflectance under an SPD [19]. */
function sensorRgb(spd: Float64Array, refl: (i: number) => number): Vec3 {
	const rgb: Vec3 = [0, 0, 0];
	for (let i = 0; i < N; i++) {
		const L = spd[i] * refl(i);
		for (let c = 0; c < 3; c++) rgb[c] += L * ebuCamera[i][c];
	}
	return rgb;
}

/** Per-channel gains that make a 90 % neutral give R = G = B = 1. */
function whiteBalance(spd: Float64Array): Vec3 {
	const w = sensorRgb(spd, () => neutral);
	return [1 / w[0], 1 / w[1], 1 / w[2]];
}

/** Camera luma of a 90 % neutral, for TLMF exposure. */
function luma(rgb: readonly number[]) {
	return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export type Lab = Vec3;

export type Shot = {
	/** Camera output RC' GC' BC' (BT.709 coded, 0-1 for black to peak white), for display. */
	rgb: Vec3;
	/** CIELAB of the display's light, against the display white. */
	lab: Lab;
	/** Some camera or display value fell below zero: the patch would be clipped [1.5.1]. */
	clipped: boolean;
};

const displayWhite = mul3(displayMatrix, [1, 1, 1]);

function labOf(XYZ: Vec3): Lab {
	const f = (t: number) => (t > (6 / 29) ** 3 ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29);
	const fx = f(XYZ[0] / displayWhite[0]);
	const fy = f(XYZ[1] / displayWhite[1]);
	const fz = f(XYZ[2] / displayWhite[2]);
	return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Shoot every ColorChecker patch with the given camera gains and show it on the display. */
function shoot(spd: Float64Array, gains: Vec3): Shot[] {
	return ebuColorChecker[0].map((_, p) => {
		const C = sensorRgb(spd, (i) => ebuColorChecker[i][p]).map((v, c) => v * gains[c]);
		const M = mul3(cameraMatrix, C);
		const B: Vec3 = [
			(1 - 2 * satA) * M[0] + satA * M[1] + satA * M[2],
			satA * M[0] + (1 - 2 * satA) * M[1] + satA * M[2],
			satA * M[0] + satA * M[1] + (1 - 2 * satA) * M[2],
		];
		const rgb = B.map(oetf) as Vec3;
		const D = rgb.map((v) => Math.sign(v) * Math.abs(v) ** 2.4);
		const clipped = [...M, ...B].some((v) => v < 0);
		return { rgb, lab: labOf(mul3(displayMatrix, D)), clipped };
	});
}

export type DE2000 = {
	dE: number;
	/** ΔL'/SL, ΔC'/SC, ΔH'/SH of test minus reference [51]-[53]. */
	dL: number;
	dC: number;
	dH: number;
};

/** CIEDE2000 colour difference, kL = kC = kH = 1 [30]-[54]. */
export function ciede2000(test: Lab, ref: Lab): DE2000 {
	const [L1, a1, b1] = test;
	const [L2, a2, b2] = ref;
	const deg = Math.PI / 180;
	const Cab = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
	const G = 0.5 * (1 - Math.sqrt(Cab ** 7 / (Cab ** 7 + 25 ** 7)));
	const a1p = (1 + G) * a1;
	const a2p = (1 + G) * a2;
	const C1p = Math.hypot(a1p, b1);
	const C2p = Math.hypot(a2p, b2);
	const hOf = (a: number, b: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / deg + 360) % 360);
	const h1p = hOf(a1p, b1);
	const h2p = hOf(a2p, b2);

	const dLp = L1 - L2;
	const dCp = C1p - C2p;
	let dhp = 0;
	if (C1p * C2p !== 0) {
		dhp = h1p - h2p;
		if (dhp > 180) dhp -= 360;
		else if (dhp < -180) dhp += 360;
	}
	const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * deg);

	const Lp = (L1 + L2) / 2;
	const Cp = (C1p + C2p) / 2;
	let hp = h1p + h2p;
	if (C1p * C2p !== 0) {
		if (Math.abs(h1p - h2p) <= 180) hp /= 2;
		else hp = h1p + h2p < 360 ? (hp + 360) / 2 : (hp - 360) / 2;
	}
	const T =
		1 -
		0.17 * Math.cos((hp - 30) * deg) +
		0.24 * Math.cos(2 * hp * deg) +
		0.32 * Math.cos((3 * hp + 6) * deg) -
		0.2 * Math.cos((4 * hp - 63) * deg);
	const SL = 1 + (0.015 * (Lp - 50) ** 2) / Math.sqrt(20 + (Lp - 50) ** 2);
	const SC = 1 + 0.045 * Cp;
	const SH = 1 + 0.015 * Cp * T;
	const RC = 2 * Math.sqrt(Cp ** 7 / (Cp ** 7 + 25 ** 7));
	const dTheta = 30 * Math.exp(-(((hp - 275) / 25) ** 2));
	const RT = -Math.sin(2 * dTheta * deg) * RC;

	const dL = dLp / SL;
	const dC = dCp / SC;
	const dH = dHp / SH;
	return { dE: Math.sqrt(dL ** 2 + dC ** 2 + dH ** 2 + RT * dC * dH), dL, dC, dH };
}

/** Qa from the 4-power mean ΔE*a [58]. */
export const qaOf = (dEa: number) => 100 / (1 + (dEa / qaK) ** qaP);

/** Hue of a BT.709 coded camera signal, in degrees [62]-[64]. */
function videoHue([R, G, B]: readonly number[]) {
	const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
	const CR = 0.635 * (R - Y);
	const CB = 0.5389 * (B - Y);
	if (CB === 0) return 0;
	let hue = Math.atan(CR / CB) * (180 / Math.PI);
	hue += CB < 0 ? 180 : 360;
	return ((hue % 360) + 360) % 360;
}
const redHue = videoHue([1, 0, 0]);

/** The hue sector, 0 (R) to 11 (M/R), of a coded camera signal [65]. */
export function hueSector(rgb: readonly number[]) {
	return Math.floor((((videoHue(rgb) - redHue + 15) % 360) + 360) / 30) % 12;
}

export type Advice = {
	sector: string;
	/** Mean correction (reference minus test) in ΔL/SL, ΔC/SC, ΔH/SH; interpolated if no patch fell here. */
	L: number;
	C: number;
	H: number;
	/** A patch of this sector was measured (not interpolated). */
	measured: boolean;
};

/** "+++", "--" or "0": one sign per k/6 of correction [2.1]. */
export function adviceText(v: number) {
	const n = Math.round((6 * Math.abs(v)) / qaK);
	return n === 0 ? '0' : (v > 0 ? '+' : '-').repeat(Math.min(n, 9));
}

function adviceTable(patches: readonly Patch[]): Advice[] {
	const sums = sectorNames.map(() => ({ L: 0, C: 0, H: 0, n: 0 }));
	for (const p of patches) {
		if (!p.used) continue;
		const s = sums[hueSector(p.test.rgb)];
		s.L -= p.de.dL;
		s.C -= p.de.dC;
		s.H -= p.de.dH;
		s.n++;
	}
	const own = sums.map((s) => (s.n ? { L: s.L / s.n, C: s.C / s.n, H: s.H / s.n } : undefined));
	return sectorNames.map((sector, i) => {
		const o = own[i];
		if (o) return { sector, ...o, measured: true };
		// Interpolate between the nearest measured sectors around the hue circle.
		let back = 1;
		while (back < 12 && !own[(i - back + 12) % 12]) back++;
		let fwd = 1;
		while (fwd < 12 && !own[(i + fwd) % 12]) fwd++;
		const a = own[(i - back + 12) % 12];
		const b = own[(i + fwd) % 12];
		if (!a || !b) return { sector, L: 0, C: 0, H: 0, measured: false };
		const t = back / (back + fwd);
		return {
			sector,
			L: a.L + (b.L - a.L) * t,
			C: a.C + (b.C - a.C) * t,
			H: a.H + (b.H - a.H) * t,
			measured: false,
		};
	});
}

export type Patch = {
	name: string;
	test: Shot;
	ref: Shot;
	de: DE2000;
	/** Counted in ΔE*a: in the method's patch set and clipped under neither luminaire. */
	used: boolean;
};

export type TlResult = {
	kind: 'TLCI' | 'TLMF';
	/** Qa, 0-100. */
	Q: number;
	/** 4-power mean ΔE*a of the patches used. */
	dEa: number;
	reference: Reference;
	patches: Patch[];
	advice: Advice[];
};

function compare(kind: TlResult['kind'], reference: Reference, test: Shot[], ref: Shot[]): TlResult {
	const count = kind === 'TLCI' ? 18 : 24;
	const patches = test.map((t, i) => ({
		name: patchNames[i],
		test: t,
		ref: ref[i],
		de: ciede2000(t.lab, ref[i].lab),
		used: i < count && !t.clipped && !ref[i].clipped,
	}));
	const used = patches.filter((p) => p.used);
	const dEa = used.length ? (used.reduce((s, p) => s + p.de.dE ** 4, 0) / used.length) ** 0.25 : Number.NaN;
	return { kind, Q: qaOf(dEa), dEa, reference, patches, advice: adviceTable(patches) };
}

/**
 * TLCI-2012 of a luminaire.
 * @param spd 380-780 nm in 5 nm steps (only 380-760 nm is used).
 * @param CCT the CCT to take the reference from; by default computed from the SPD.
 */
export function tlci(spd: ArrayLike<number>, CCT = cctOf(spd).CCT): TlResult {
	const test = toEbuRange(spd);
	const reference = tlciReference(CCT);
	return compare(
		'TLCI',
		reference,
		shoot(test, whiteBalance(test)),
		shoot(reference.spd, whiteBalance(reference.spd))
	);
}

/**
 * TLMF-2013: how well a test luminaire matches a reference luminaire. The camera is
 * balanced to the reference; the test only has its exposure set (camera luma of the
 * 90 % neutral to unity), so a colour cast counts against it.
 * @param spd test, 380-780 nm in 5 nm steps.
 * @param refSpd reference, 380-780 nm in 5 nm steps.
 */
export function tlmf(spd: ArrayLike<number>, refSpd: ArrayLike<number>, refName: string): TlResult {
	const test = toEbuRange(spd);
	const ref = toEbuRange(refSpd);
	const gains = whiteBalance(ref);
	const white = sensorRgb(test, () => neutral).map((v, c) => v * gains[c]);
	const exposure = 1 / luma(white);
	const testGains = gains.map((g) => g * exposure) as Vec3;
	return compare('TLMF', { name: refName, spd: ref }, shoot(test, testGains), shoot(ref, gains));
}
