/** What a readout shows when it has no valid value: before a reading, or when the maths gives NaN or ±∞. */
export const DASH = '—';

/** A number to `digits` decimals, or a dash when it isn't a finite number. */
export function fmt(v: number | null | undefined, digits = 0): string {
	return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : DASH;
}

/** A number with its unit, or a lone dash (no unit after it) when it isn't a finite number. */
export function fmtUnit(v: number | null | undefined, unit: string, digits = 0): string {
	const s = fmt(v, digits);
	return s === DASH ? s : `${s} ${unit}`;
}
