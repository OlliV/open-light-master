const fStops = Object.freeze([
	0.5, 0.7, 0.8, 1.0, 1.2, 1.4, 1.7, 2.0, 2.4, 2.8, 3.3, 4.0, 4.8, 5.6, 6.7, 8.0, 9.5, 11, 13, 16, 19, 22, 27, 32, 38,
	45, 54, 64, 76, 90, 107, 128, 180, 256,
]);

const sspeeds = Object.freeze([
	1 / 8000,
	1 / 4000,
	1 / 2000,
	1 / 1000,
	1 / 800,
	1 / 500,
	1 / 400,
	1 / 320,
	1 / 250,
	1 / 200,
	1 / 125,
	1 / 60,
	1 / 30,
	1 / 15,
	1 / 8,
	1 / 4,
	1 / 2,
	1,
	5 / 6,
	2 / 3,
	2,
	4,
	8,
	15,
	25,
	30,
	60,
	120,
]);

function closest(needle: number, haystack: readonly number[]): number {
	return haystack.reduce((a, b) => {
		const aDiff = Math.abs(a - needle);
		const bDiff = Math.abs(b - needle);

		if (aDiff === bDiff) {
			return a > b ? a : b;
		} else {
			return bDiff < aDiff ? b : a;
		}
	});
}

export function closestShutter(shutter: number): number {
	return closest(shutter, sspeeds);
}

export function closestAperture(fstop: number): number {
	return closest(fstop, fStops);
}

export function calcEV(lux: number, iso: number = 100, gain: number = 0): number {
	const C = 250;
	const EV100 = Math.log2((lux * 100) / C);

	if (iso === 100) {
		return EV100 + gain / 6;
	}

	return EV100 + Math.log2(iso / 100) + gain / 6;
}

export function calcShutter(ev: number, fstop: number): number {
	return (fstop * fstop) / 2 ** ev;
}

export function calcFstop(ev: number, shutter: number): number {
	return Math.sqrt(shutter * 2 ** ev);
}

/**
 * Filters in front of the lens (ND, colour correction or any other) are counted in sixths of a
 * stop: whole stops plus ⅓, ½ or ⅔, and any sum of those, are whole numbers of sixths.
 */
const sixthGlyphs = ['', '⅙', '⅓', '½', '⅔', '⅚'];

/** A filter's or a stack's light loss in stops: "1", "⅔", "2½", "0". */
export function formatStops(sixths: number): string {
	const whole = Math.floor(sixths / 6);
	const frac = sixthGlyphs[sixths % 6];
	return whole ? `${whole}${frac}` : frac || '0';
}

/** The ND optical density that loses this much light: 0.3 a stop. */
export function stopsToDensity(sixths: number): number {
	return (sixths / 6) * Math.log10(2);
}

/** The filter factor: how many times more exposure the filter needs. */
export function stopsToFactor(sixths: number): number {
	return 2 ** (sixths / 6);
}
