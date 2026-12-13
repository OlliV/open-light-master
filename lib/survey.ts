/**
 * Lighting surveys on a floor plan: the measurement grid of EN 12464-1, the readings taken on it,
 * and the uniformity figures a survey reports.
 */

/** One reading taken at a grid point. */
export type SurveyPoint = {
	/** illuminance [lx] */
	lux: number;
	/** correlated colour temperature [K] */
	cct: number;
	duv: number;
	/** when it was taken [ms since the epoch] */
	t: number;
};

/** A room's grid and the readings on it. Points are row by row, row 0 along the near wall. */
export type Survey = {
	/** room width [m], along a row */
	width: number;
	/** room length [m], across the rows */
	length: number;
	cols: number;
	rows: number;
	points: (SurveyPoint | null)[];
	/** The point the stops view measures from; without one (or with no reading there), the average. */
	ref?: number | null;
};

/** Grid points are never further apart than this [m] (EN 12464-1). */
const MAX_SPACING = 10;

/**
 * The largest grid spacing EN 12464-1 allows for an area whose longer side is `d` metres:
 * p = 0.2 · 5^log₁₀(d), at most 10 m. A 1 m area gets 0.2 m, 10 m gets 1 m, 100 m gets 5 m.
 */
export function gridSpacing(d: number): number {
	return Math.min(MAX_SPACING, 0.2 * 5 ** Math.log10(d));
}

/**
 * The grid for a `width` × `length` m area: as many points along each side as the nearest
 * whole number of side / spacing, at least one, each in the middle of its cell.
 */
export function gridSize(width: number, length: number): { cols: number; rows: number; spacing: number } {
	const spacing = gridSpacing(Math.max(width, length));
	const n = (side: number) => Math.max(1, Math.round(side / spacing));
	return { cols: n(width), rows: n(length), spacing };
}

/** An empty survey of a `width` × `length` m room, or null if those aren't usable sizes. */
export function newSurvey(width: number, length: number): Survey | null {
	if (!(width > 0 && length > 0 && Number.isFinite(width) && Number.isFinite(length))) return null;
	const { cols, rows } = gridSize(width, length);
	return { width, length, cols, rows, points: Array(cols * rows).fill(null) };
}

/** Where grid point `i` is in the room [m], from the corner of the near wall's row 0, column 0. */
export function pointPosition(s: Survey, i: number): { x: number; y: number } {
	const col = i % s.cols;
	const row = Math.floor(i / s.cols);
	return { x: ((col + 0.5) * s.width) / s.cols, y: ((row + 0.5) * s.length) / s.rows };
}

/**
 * The grid points in walking order: along row 0, back along row 1, and so on, so the next point
 * is always a step away.
 */
export function walkOrder(s: Pick<Survey, 'cols' | 'rows'>): number[] {
	const order: number[] = [];
	for (let row = 0; row < s.rows; row++) {
		for (let k = 0; k < s.cols; k++) order.push(row * s.cols + (row % 2 ? s.cols - 1 - k : k));
	}
	return order;
}

/** The first point without a reading after `from` in walking order, wrapping round; null when all have one. */
export function nextEmpty(s: Survey, from: number): number | null {
	const order = walkOrder(s);
	const start = order.indexOf(from);
	for (let k = 1; k <= order.length; k++) {
		const i = order[(start + k) % order.length];
		if (!s.points[i]) return i;
	}
	return null;
}

/** How many stops (doublings of the light) `lux` is above `refLux`; negative below it. */
export function stopsFrom(lux: number, refLux: number): number {
	return lux > 0 && refLux > 0 ? Math.log2(lux / refLux) : NaN;
}

/** The illuminance the stops view measures from: the reference point's, else the survey's average. */
export function referenceLux(s: Survey): { lux: number; point: number | null } {
	const p = s.ref != null ? s.points[s.ref] : null;
	return p ? { lux: p.lux, point: s.ref } : { lux: surveyStats(s).avg, point: null };
}

export type SurveyStats = {
	/** grid points with a reading */
	n: number;
	/** average illuminant Ē [lx] */
	avg: number;
	min: number;
	max: number;
	/** uniformity U₀ = E_min / Ē (EN 12464-1) */
	u0: number;
	/** E_min / E_max */
	ud: number;
	cctMin: number;
	cctMax: number;
	/** how far apart the warmest and coolest readings are [mired] */
	miredSpread: number;
};

/** Survey figures over the points that have a reading; NaN where there are none. */
export function surveyStats(s: Survey): SurveyStats {
	const pts = s.points.filter((p): p is SurveyPoint => !!p);
	const lux = pts.map((p) => p.lux);
	const ccts = pts.map((p) => p.cct).filter((c) => Number.isFinite(c) && c > 0);
	const n = pts.length;
	const avg = n ? lux.reduce((a, b) => a + b, 0) / n : NaN;
	const min = n ? Math.min(...lux) : NaN;
	const max = n ? Math.max(...lux) : NaN;
	const cctMin = ccts.length ? Math.min(...ccts) : NaN;
	const cctMax = ccts.length ? Math.max(...ccts) : NaN;
	return {
		n,
		avg,
		min,
		max,
		u0: avg > 0 ? min / avg : NaN,
		ud: max > 0 ? min / max : NaN,
		cctMin,
		cctMax,
		miredSpread: 1e6 / cctMin - 1e6 / cctMax,
	};
}

/**
 * The survey as CSV: one line per grid point with a reading, its position in metres, and its
 * difference in stops from the reference point (or the average, without one).
 */
export function surveyCsv(s: Survey): string {
	const refLux = referenceLux(s).lux;
	const lines = ['x_m,y_m,col,row,lux,stops_vs_ref,cct_K,duv,time'];
	s.points.forEach((p, i) => {
		if (!p) return;
		const { x, y } = pointPosition(s, i);
		lines.push(
			[
				x.toFixed(2),
				y.toFixed(2),
				i % s.cols,
				Math.floor(i / s.cols),
				p.lux.toFixed(1),
				stopsFrom(p.lux, refLux).toFixed(2),
				Number.isFinite(p.cct) ? p.cct.toFixed(0) : '',
				Number.isFinite(p.duv) ? p.duv.toFixed(4) : '',
				new Date(p.t).toISOString(),
			].join(',')
		);
	});
	return `${lines.join('\n')}\n`;
}

const STORAGE_KEY = 'olm_survey';

/** The survey saved in this browser, if there is a readable one. */
export function loadSurvey(): Survey | null {
	try {
		const s = JSON.parse(localStorage.getItem(STORAGE_KEY)) as Survey | null;
		if (s && s.cols > 0 && s.rows > 0 && Array.isArray(s.points) && s.points.length === s.cols * s.rows) return s;
	} catch {
		// unreadable: start a new one
	}
	return null;
}

export function saveSurvey(s: Survey | null) {
	if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
	else localStorage.removeItem(STORAGE_KEY);
}
