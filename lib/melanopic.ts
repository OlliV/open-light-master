/**
 * Non-visual effects of light: the α-opic quantities of CIE S 026/E:2018, the equivalent
 * melanopic lux (EML) the WELL Building Standard uses, and the blue-light hazard of ICNIRP (2013)
 * and IEC 62471.
 *
 * Everything is worked out from a relative spectrum and the illuminance: the ratio of each
 * weighted integral to the photopic one doesn't depend on the spectrum's scale.
 */
import { CIE1931_2DEG_CMF } from './CMF';
import { alphaOpicActionSpectra, blueLightHazard } from './melanopicData';

/** Maximum luminous efficacy for photopic vision, lm/W, as CIE S 026 uses it. */
export const Km = 683.002;

export const alphaOpics = Object.freeze(['sc', 'mc', 'lc', 'rh', 'mel'] as const);
export type AlphaOpic = (typeof alphaOpics)[number];
export type PerAlphaOpic = Record<AlphaOpic, number>;

export const alphaOpicNames: Readonly<Record<AlphaOpic, string>> = Object.freeze({
	sc: 'S-cone',
	mc: 'M-cone',
	lc: 'L-cone',
	rh: 'Rhodopic',
	mel: 'Melanopic',
});

/**
 * α-opic efficacy of luminous radiation of CIE standard illuminant D65, mW/lm (CIE S 026, Table 2).
 * An α-opic EDI is the illuminance of D65 that has the same α-opic irradiance as the light.
 */
export const d65Elr: Readonly<PerAlphaOpic> = Object.freeze({
	sc: 0.8173,
	mc: 1.4558,
	lc: 1.6289,
	rh: 1.4497,
	mel: 1.3262,
});

/**
 * Melanopic EDI per EML: the WELL Building Standard v2 converts its EML targets with
 * mEDI = 0.9058 × EML. EML counts the equal-energy illuminant E, not D65, as 1 melanopic lux per lux.
 */
export const medPerEml = 0.9058;

/**
 * Daily light thresholds for healthy adults (Brown et al., 2022, PLOS Biology 20(3): e3001571),
 * melanopic EDI at the eye in a vertical plane.
 */
export const mediThresholds = Object.freeze({
	/** at least this through the day */
	day: 250,
	/** at most this in the three hours before sleep */
	evening: 10,
	/** at most this while asleep */
	night: 1,
});

/**
 * ICNIRP (2013) blue-light limit for small sources (under 11 mrad): an effective radiant exposure
 * H_B of 100 J/m² for exposures up to 100 s, and an irradiance E_B of 1 W/m² beyond that.
 */
export const blueLimit = Object.freeze({ dose: 100, irradiance: 1, longExposure: 100 });

const ybar = (i: number) => CIE1931_2DEG_CMF[i * 3 + 1];

export type NonVisual = {
	/** α-opic efficacy of luminous radiation, mW/lm. */
	elr: PerAlphaOpic;
	/** α-opic daylight (D65) efficacy ratio: 1 for D65. */
	der: PerAlphaOpic;
	/** α-opic equivalent daylight (D65) illuminance, lx. */
	edi: PerAlphaOpic;
	/** α-opic irradiance, mW/m². */
	irradiance: PerAlphaOpic;
	/** Equivalent melanopic lux, as the WELL Building Standard. */
	eml: number;
	/** Blue-light hazard weighted irradiance E_B, W/m². */
	blueHazard: number;
	/** Blue-light hazard efficacy of luminous radiation K_B,v, mW/lm (IEC TR 62778). */
	blueEfficacy: number;
	/** How long the eye may look at a small source before reaching the ICNIRP limit, s (Infinity if never). */
	blueMaxTime: number;
};

/**
 * The non-visual quantities of a light.
 * @param spd relative spectrum, 380..780 nm in 5 nm steps (81 values).
 * @param lux illuminance at the eye (or the plane measured), lx.
 * @returns undefined for a dark or missing spectrum.
 */
export function nonVisual(spd: ArrayLike<number>, lux: number): NonVisual | undefined {
	let v = 0;
	let b = 0;
	const s = [0, 0, 0, 0, 0];
	for (let i = 0; i < alphaOpicActionSpectra.length; i++) {
		const p = Math.max(0, spd[i] ?? 0);
		v += p * ybar(i);
		b += p * blueLightHazard[i];
		for (let k = 0; k < 5; k++) s[k] += p * alphaOpicActionSpectra[i][k];
	}
	if (!(v > 0) || !Number.isFinite(lux)) return undefined;

	const map = (f: (elr: number, a: AlphaOpic) => number) =>
		Object.fromEntries(alphaOpics.map((a, k) => [a, f((1000 * s[k]) / (Km * v), a)])) as PerAlphaOpic;
	const elr = map((e) => e);
	const der = map((e, a) => e / d65Elr[a]);
	const edi = map((e, a) => (lux * e) / d65Elr[a]);
	const irradiance = map((e) => lux * e);
	const blueEfficacy = (1000 * b) / (Km * v);
	const blueHazard = (lux * blueEfficacy) / 1000;

	return {
		elr,
		der,
		edi,
		irradiance,
		eml: edi.mel / medPerEml,
		blueHazard,
		blueEfficacy,
		blueMaxTime: blueHazard > blueLimit.irradiance ? blueLimit.dose / blueHazard : Number.POSITIVE_INFINITY,
	};
}

/** Where a melanopic EDI falls against the Brown et al. (2022) recommendations. */
export function mediAdvice(medi: number) {
	if (!Number.isFinite(medi)) return '';
	if (medi >= mediThresholds.day) return 'Daytime level';
	if (medi <= mediThresholds.night) return 'Fit for sleep';
	if (medi <= mediThresholds.evening) return 'Fit for evening';
	return 'Too bright for evening, too dim for day';
}
