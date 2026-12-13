/**
 * White-balance arithmetic for the WB page's views: the CIE 1976 UCS, mired, the ANSI C78.377
 * chromaticity bins, the CIE daylight locus, colour difference in MacAdam steps, and the
 * correction from a light to a target white.
 */
import { xy2uv } from './CIEConv';
import calcDuv from './duv';

/** CIE 1931 (x, y) to CIE 1976 UCS (u′, v′). */
export function xy2upvp(x: number, y: number) {
	const d = -2 * x + 12 * y + 3;
	return [(4 * x) / d, (9 * y) / d] as const;
}

/** Micro reciprocal degrees: equal steps in mired are about equal steps in how warm a light looks. */
export const mired = (T: number) => 1e6 / T;

/** Duv of a chromaticity (x, y): its distance from the Planckian locus in CIE 1960 (u, v). */
export function duvOfXy(x: number, y: number) {
	return calcDuv(...xy2uv(x, y));
}

/**
 * The nominal CCTs of ANSI C78.377 for solid-state lighting: the target CCT and Duv of each and
 * their tolerances. Its quadrangles are bounded by the isotemperature lines at CCT ± tolerance
 * and the lines at Duv ± tolerance, so on a CCT–Duv chart they are (very nearly) rectangles.
 */
export const ansiBins = Object.freeze(
	[
		{ nominal: 2700, cct: 2725, cctTol: 145, duv: 0.0, duvTol: 0.006 },
		{ nominal: 3000, cct: 3045, cctTol: 175, duv: 0.0, duvTol: 0.006 },
		{ nominal: 3500, cct: 3465, cctTol: 245, duv: 0.0, duvTol: 0.006 },
		{ nominal: 4000, cct: 3985, cctTol: 275, duv: 0.001, duvTol: 0.006 },
		{ nominal: 4500, cct: 4503, cctTol: 243, duv: 0.001, duvTol: 0.006 },
		{ nominal: 5000, cct: 5028, cctTol: 283, duv: 0.002, duvTol: 0.006 },
		{ nominal: 5700, cct: 5665, cctTol: 355, duv: 0.002, duvTol: 0.006 },
		{ nominal: 6500, cct: 6530, cctTol: 510, duv: 0.003, duvTol: 0.006 },
	].map((b) => Object.freeze(b))
);
export type AnsiBin = (typeof ansiBins)[number];

/** The ANSI C78.377 bin a light falls in, if any. */
export function ansiBinOf(cct: number, duv: number): AnsiBin | undefined {
	return ansiBins.find((b) => Math.abs(cct - b.cct) <= b.cctTol && Math.abs(duv - b.duv) <= b.duvTol);
}

/** The ANSI C78.377 bin whose centre is nearest the light, in mired and Duv (scaled alike). */
export function nearestAnsiBin(cct: number, duv: number): AnsiBin {
	// 1 mired of CCT weighs about as much as 0.0005 of Duv on these bins' scale
	const d = (b: AnsiBin) => ((mired(cct) - mired(b.cct)) * 0.0005) ** 2 + (duv - b.duv) ** 2;
	return ansiBins.reduce((best, b) => (d(b) < d(best) ? b : best));
}

/** CIE daylight locus (x, y) for 4000–25000 K, as for the D illuminants. */
export function daylightXy(T: number) {
	const x =
		T <= 7000
			? -4.607e9 / T ** 3 + 2.9678e6 / T ** 2 + 0.09911e3 / T + 0.244063
			: -2.0064e9 / T ** 3 + 1.9018e6 / T ** 2 + 0.24748e3 / T + 0.23704;
	return [x, -3 * x * x + 2.87 * x - 0.275] as const;
}

/**
 * Δu′v′ of one MacAdam step (SDCM), as the circle that ENERGY STAR and ANSI C78.377 use to stand
 * in for the ellipse: the ellipse's size and tilt vary over the diagram, the circle does not.
 */
export const sdcmStep = 0.0011;

/** Distance between two chromaticities (x, y) in CIE 1976 u′v′. */
export function deltaUpVp(a: readonly [number, number], b: readonly [number, number]) {
	const [u1, v1] = xy2upvp(...a);
	const [u2, v2] = xy2upvp(...b);
	return Math.hypot(u1 - u2, v1 - v2);
}

/**
 * Mired shift of full colour-temperature correction gels (LEE 204 full CTO, LEE 201 full CTB).
 * Other makers' full gels differ by a few per cent.
 */
export const fullCto = 159;
export const fullCtb = -137;

/**
 * The correction from a light to a target white: the mired shift a filter must add (positive
 * warms, like CTO; negative cools, like CTB), and the Duv change (negative removes green, like a
 * minus-green or magenta filter; positive adds green).
 */
export function correction(cct: number, duv: number, targetCct: number, targetDuv = 0) {
	const shift = mired(targetCct) - mired(cct);
	return {
		mired: shift,
		duv: targetDuv - duv,
		/** the shift as a fraction of a full CTO (positive) or full CTB (negative) */
		gel: shift >= 0 ? shift / fullCto : shift / -fullCtb,
	};
}

/** A correction as the nearest eighth of a full gel: "½ CTO", "1¼ CTB", "none". */
export function gelText(mired: number) {
	const full = mired >= 0 ? fullCto : -fullCtb;
	const eighths = Math.round((Math.abs(mired) / full) * 8);
	if (eighths === 0) return 'none';
	const whole = Math.floor(eighths / 8);
	const frac = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'][eighths % 8];
	return `${whole ? whole : ''}${frac} ${mired >= 0 ? 'CTO' : 'CTB'}`;
}
