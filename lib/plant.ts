/**
 * Plant lighting: photosynthetic photon flux density (PPFD) and the related figures horticulture
 * uses, from a relative spectrum (380…780 nm, 5 nm steps) and the illuminance.
 *
 * The illuminance fixes the spectrum's absolute scale:
 *   Ev = 683 lm/W · ∫ E(λ) V(λ) dλ  ⇒  E(λ) = Ev · S(λ) / (683 · ∫ S(λ) V(λ) dλ)  [W m⁻² nm⁻¹]
 * and each watt at λ carries λ / (h c N_A) moles of photons.
 */
import { CIE1931_2DEG_CMF } from './CMF';

const WL_MIN = 380;
const STEP = 5;
/** maximum luminous efficacy of radiation, lm/W */
const KM = 683;
const h = 6.62607015e-34;
const c = 299792458;
const NA = 6.02214076e23;
/** µmol of photons per joule, per nm of wavelength: 1e-9 m/nm · 1e6 µmol/mol / (h c N_A) ≈ 0.008359 */
export const UMOL_PER_J_NM = (1e-9 * 1e6) / (h * c * NA);

/** The wavelength bands of plant lighting, in nm, each as [from, to]. */
export const plantBands = Object.freeze({
	/** photosynthetically active radiation (McCree 1972; ISO 23539 / ANSI/ASABE S640) */
	par: [400, 700],
	blue: [400, 500],
	green: [500, 600],
	red: [600, 700],
});
export type PlantBand = keyof typeof plantBands;

export type PlantMetrics = {
	/** photosynthetic photon flux density, 400–700 nm, µmol m⁻² s⁻¹ */
	ppfd: number;
	/** photon flux density of each band, µmol m⁻² s⁻¹ */
	pfd: Record<PlantBand, number>;
	/** PAR irradiance, 400–700 nm, W m⁻² */
	parIrradiance: number;
	/** PPFD per kilolux: converts a lux reading to PPFD for this light's spectrum */
	ppfdPerKlux: number;
	/** blue (400–500 nm) to red (600–700 nm) photon ratio */
	blueRed: number;
	/** spectral photon flux density, µmol m⁻² s⁻¹ nm⁻¹, per 5 nm from 380 nm */
	photonSpd: Float64Array;
};

/**
 * Integrate f(λ) over [from, to] by the trapezoid rule on the 5 nm grid.
 * Adjacent bands share their edge sample at half weight each, so blue + green + red = PAR.
 */
function integrate(f: Float64Array, [from, to]: readonly number[]) {
	const i0 = (from - WL_MIN) / STEP;
	const i1 = (to - WL_MIN) / STEP;
	let sum = 0;
	for (let i = i0; i <= i1; i++) {
		sum += (i === i0 || i === i1 ? 0.5 : 1) * f[i];
	}
	return sum * STEP;
}

/**
 * Plant lighting figures of a light.
 * @param spd relative spectral power, 380…780 nm in 5 nm steps (any scale)
 * @param lux the illuminance it gives, lx
 */
export function plantMetrics(spd: ArrayLike<number>, lux: number): PlantMetrics {
	const s = Float64Array.from(spd, (v) => (Number.isFinite(v) && v > 0 ? v : 0));
	let sv = 0;
	for (let i = 0; i < s.length; i++) sv += s[i] * CIE1931_2DEG_CMF[i * 3 + 1];
	sv *= STEP;
	// W m⁻² nm⁻¹ per unit of s
	const k = lux / (KM * sv);
	const irr = s.map((v) => v * k);
	const photonSpd = irr.map((e, i) => e * (WL_MIN + i * STEP) * UMOL_PER_J_NM);
	const pfd = {
		par: integrate(photonSpd, plantBands.par),
		blue: integrate(photonSpd, plantBands.blue),
		green: integrate(photonSpd, plantBands.green),
		red: integrate(photonSpd, plantBands.red),
	};

	return {
		ppfd: pfd.par,
		pfd,
		parIrradiance: integrate(irr, plantBands.par),
		ppfdPerKlux: pfd.par / (lux / 1000),
		blueRed: pfd.blue / pfd.red,
		photonSpd,
	};
}

/** Share of each of the blue, green and red bands in PPFD, in per cent. Needs no illuminance. */
export function bandShares(spd: ArrayLike<number>) {
	const { pfd } = plantMetrics(spd, 1000);
	return {
		blue: (100 * pfd.blue) / pfd.par,
		green: (100 * pfd.green) / pfd.par,
		red: (100 * pfd.red) / pfd.par,
	};
}

/** Daily light integral, mol m⁻² d⁻¹, from PPFD (µmol m⁻² s⁻¹) held for `hours` a day. */
export function dli(ppfd: number, hours: number) {
	return (ppfd * hours * 3600) / 1e6;
}
