/**
 * Filter suggestions for a white-balance correction: lighting gels from the LEE and Rosco
 * catalogues for the lamp, and LB (Wratten 80/81/82/85) and CC filters for the lens.
 *
 * The colour-temperature gels are rated by their mired shift; the green–magenta gels by the
 * Kodak CC filter they stand in for (a full minus green is about CC 30M). A CC filter's effect on
 * Duv depends on the light, so it is modelled here: an ideal magenta (or green) CC filter on a
 * Planckian radiator at the target CCT.
 *
 * Mired and CC ratings are the makers' nominal ones. Real gels shift a little with the source's
 * spectrum, and the makers' numbers differ by a few per cent between datasheets.
 */

import { xy2uv } from './CIEConv';
import { CIE1931_2DEG_CMF } from './CMF';
import calcDuv from './duv';

export type GelBrand = 'generic' | 'lee' | 'rosco' | 'both';

export const gelBrands: readonly { value: GelBrand; label: string }[] = [
	{ value: 'generic', label: 'Generic (CTO/CTB)' },
	{ value: 'lee', label: 'LEE Filters' },
	{ value: 'rosco', label: 'Rosco Cinegel' },
	{ value: 'both', label: 'LEE and Rosco' },
];

/** A lighting gel: a colour-temperature gel rated in mired, or a green–magenta one in CC. */
export type Gel = {
	brand: 'LEE' | 'Rosco';
	code: string;
	name: string;
	/** mired shift: positive warms (CTO), negative cools (CTB) */
	mired?: number;
	/** CC rating: positive is magenta (minus green), negative is green (plus green) */
	cc?: number;
};

const g = (brand: Gel['brand'], code: string, name: string, rating: { mired?: number; cc?: number }): Gel =>
	Object.freeze({ brand, code, name, ...rating });

/** LEE colour-temperature and green–magenta correction gels. */
export const leeGels: readonly Gel[] = Object.freeze([
	g('LEE', '204', 'Full CTO', { mired: 159 }),
	g('LEE', '285', '¾ CTO', { mired: 124 }),
	g('LEE', '205', '½ CTO', { mired: 109 }),
	g('LEE', '206', '¼ CTO', { mired: 64 }),
	g('LEE', '223', '⅛ CTO', { mired: 26 }),
	g('LEE', '201', 'Full CTB', { mired: -137 }),
	g('LEE', '281', '¾ CTB', { mired: -112 }),
	g('LEE', '202', '½ CTB', { mired: -78 }),
	g('LEE', '203', '¼ CTB', { mired: -35 }),
	g('LEE', '218', '⅛ CTB', { mired: -18 }),
	g('LEE', '247', 'Minus Green', { cc: 30 }),
	g('LEE', '248', '½ Minus Green', { cc: 15 }),
	g('LEE', '249', '¼ Minus Green', { cc: 7.5 }),
	g('LEE', '279', '⅛ Minus Green', { cc: 3.5 }),
	g('LEE', '244', 'Plus Green', { cc: -30 }),
	g('LEE', '245', '½ Plus Green', { cc: -15 }),
	g('LEE', '246', '¼ Plus Green', { cc: -7.5 }),
	g('LEE', '278', '⅛ Plus Green', { cc: -3.5 }),
]);

/** Rosco Cinegel colour-temperature and green–magenta correction gels. */
export const roscoGels: readonly Gel[] = Object.freeze([
	g('Rosco', '3407', 'Full CTO', { mired: 167 }),
	g('Rosco', '3411', '¾ CTO', { mired: 124 }),
	g('Rosco', '3408', '½ CTO', { mired: 81 }),
	g('Rosco', '3409', '¼ CTO', { mired: 42 }),
	g('Rosco', '3410', '⅛ CTO', { mired: 20 }),
	g('Rosco', '3202', 'Full CTB', { mired: -131 }),
	g('Rosco', '3203', '¾ CTB', { mired: -100 }),
	g('Rosco', '3204', '½ CTB', { mired: -68 }),
	g('Rosco', '3206', '⅓ CTB', { mired: -49 }),
	g('Rosco', '3208', '¼ CTB', { mired: -30 }),
	g('Rosco', '3216', '⅛ CTB', { mired: -12 }),
	g('Rosco', '3308', 'Minusgreen', { cc: 30 }),
	g('Rosco', '3313', '½ Minusgreen', { cc: 15 }),
	g('Rosco', '3314', '¼ Minusgreen', { cc: 7.5 }),
	g('Rosco', '3318', '⅛ Minusgreen', { cc: 3.5 }),
	g('Rosco', '3304', 'Plusgreen', { cc: -30 }),
	g('Rosco', '3315', '½ Plusgreen', { cc: -15 }),
	g('Rosco', '3316', '¼ Plusgreen', { cc: -7.5 }),
	g('Rosco', '3317', '⅛ Plusgreen', { cc: -3.5 }),
]);

export function catalogue(brand: GelBrand): readonly Gel[] {
	if (brand === 'lee') return leeGels;
	if (brand === 'rosco') return roscoGels;
	if (brand === 'both') return [...leeGels, ...roscoGels];
	return [];
}

/**
 * Change in Duv that one CC unit of magenta filter makes on a Planckian radiator at T: about
 * −0.0007 at 3200 K and −0.0011 at 5600 K. Modelled as an ideal CC filter: a Gaussian
 * absorption band at 545 nm, 35 nm standard deviation, density CC/100 at its peak.
 */
export function duvPerCc(T: number) {
	const cc = 10; // small enough to be linear, big enough to be clear of rounding
	return (filteredDuv(T, cc) - filteredDuv(T, 0)) / cc;
}

function filteredDuv(T: number, cc: number) {
	let X = 0;
	let Y = 0;
	let Z = 0;
	for (let i = 0; i < 81; i++) {
		const nm = 380 + 5 * i;
		const m = nm * 1e-9;
		const planck = 1 / (m ** 5 * (Math.exp(1.4388e-2 / (m * T)) - 1));
		const t = 10 ** (-(cc / 100) * Math.exp(-(((nm - 545) / 35) ** 2) / 2));
		X += planck * t * CIE1931_2DEG_CMF[3 * i];
		Y += planck * t * CIE1931_2DEG_CMF[3 * i + 1];
		Z += planck * t * CIE1931_2DEG_CMF[3 * i + 2];
	}
	const s = X + Y + Z;
	return calcDuv(...xy2uv(X / s, Y / s));
}

/**
 * The CC filter that moves Duv by `duv` at T: positive is magenta (minus green), negative green.
 */
export function ccForDuv(duv: number, T: number) {
	return duv / duvPerCc(T);
}

/** The best stack of one or two gels of one direction for a shift; empty for none. */
function bestStack(want: number, gels: readonly Gel[], rating: (g: Gel) => number, tolerance: number): Gel[] {
	const same = gels.filter((g) => Math.sign(rating(g)) === Math.sign(want) && rating(g) !== 0);
	let best: Gel[] = [];
	let bestErr = Math.abs(want);
	for (const a of same) {
		const err = Math.abs(want - rating(a));
		if (err < bestErr) [best, bestErr] = [[a], err];
	}
	// a second gel only if it does clearly better than the best single one
	for (let i = 0; i < same.length; i++) {
		for (let j = i; j < same.length; j++) {
			const err = Math.abs(want - rating(same[i]) - rating(same[j]));
			if (err < bestErr - tolerance) [best, bestErr] = [[same[i], same[j]], err];
		}
	}
	return best;
}

export type GelSuggestion = {
	brand: Gel['brand'];
	/** colour-temperature gels to stack, possibly none */
	ct: Gel[];
	/** what the stack leaves uncorrected, in mired */
	ctResidual: number;
	/** green–magenta gels to stack, possibly none */
	green: Gel[];
	/** what the stack leaves uncorrected, in CC units */
	greenResidual: number;
};

/**
 * The gels of each brand that best make up a correction of `mired` and `cc` (see
 * correction() in lib/wb and ccForDuv).
 */
export function suggestGels(mired: number, cc: number, brand: GelBrand): GelSuggestion[] {
	const brands: Gel['brand'][] =
		brand === 'lee' ? ['LEE'] : brand === 'rosco' ? ['Rosco'] : brand === 'both' ? ['LEE', 'Rosco'] : [];
	return brands.map((b) => {
		const gels = catalogue(brand).filter((g) => g.brand === b);
		const ct = bestStack(
			mired,
			gels.filter((g) => g.mired != null),
			(g) => g.mired,
			10
		);
		const green = bestStack(
			cc,
			gels.filter((g) => g.cc != null),
			(g) => g.cc,
			2
		);
		return {
			brand: b,
			ct,
			ctResidual: mired - ct.reduce((s, g) => s + g.mired, 0),
			green,
			greenResidual: cc - green.reduce((s, g) => s + g.cc, 0),
		};
	});
}

/** "LEE 205 ½ CTO + LEE 279 ⅛ Minus Green", or "none". */
export function suggestionText(s: GelSuggestion) {
	const gels = [...s.ct, ...s.green];
	return gels.length ? gels.map((g) => `${g.code} ${g.name}`).join(' + ') : 'none';
}

/** Kodak Wratten light-balancing filters and their nominal mired shifts. */
export const wrattenLb: readonly { name: string; mired: number }[] = Object.freeze([
	{ name: '85B', mired: 131 },
	{ name: '85', mired: 112 },
	{ name: '85C', mired: 81 },
	{ name: '81EF', mired: 53 },
	{ name: '81D', mired: 42 },
	{ name: '81C', mired: 35 },
	{ name: '81B', mired: 27 },
	{ name: '81A', mired: 18 },
	{ name: '81', mired: 9 },
	{ name: '82', mired: -10 },
	{ name: '82A', mired: -21 },
	{ name: '82B', mired: -32 },
	{ name: '82C', mired: -45 },
	{ name: '80D', mired: -56 },
	{ name: '80C', mired: -81 },
	{ name: '80B', mired: -112 },
	{ name: '80A', mired: -131 },
]);

/**
 * The lens filters for a correction: the LB index in decamired (A for amber, warming; B for
 * blue, cooling), the nearest Wratten filter, and the CC filter in Kodak's steps.
 */
export function cameraFilters(mired: number, cc: number) {
	const lb = Math.round(mired / 10);
	const wratten =
		Math.abs(mired) < 5
			? undefined
			: wrattenLb.reduce((best, f) => (Math.abs(f.mired - mired) < Math.abs(best.mired - mired) ? f : best));
	const steps = [2.5, 5, 10, 20, 30, 40, 50];
	const ccStep =
		Math.abs(cc) < 1.25
			? 0
			: steps.reduce((b, s) => (Math.abs(s - Math.abs(cc)) < Math.abs(b - Math.abs(cc)) ? s : b));
	return {
		lb: lb === 0 ? 'none' : `LB${lb > 0 ? 'A' : 'B'} ${Math.abs(lb)}`,
		wratten: wratten?.name,
		cc: ccStep === 0 ? 'none' : `CC ${ccStep === 2.5 ? '025' : ccStep === 5 ? '05' : ccStep}${cc > 0 ? 'M' : 'G'}`,
	};
}
