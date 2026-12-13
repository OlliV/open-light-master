/**
 * MacAdam ellipses on the CIE 1931 (x, y) diagram: MacAdam's 1942 discrimination ellipses, and
 * the standard ellipses that lighting uses to bin white lamps in steps (SDCM).
 *
 * An ellipse is a metric: the colour difference of (Δx, Δy) from its centre is
 * √(g11 Δx² + 2 g12 Δx Δy + g22 Δy²) steps, so the n-step ellipse is where that equals n.
 */

export type Ellipse = {
	readonly label: string;
	readonly x: number;
	readonly y: number;
	/** metric coefficients for one step, in xy */
	readonly g11: number;
	readonly g12: number;
	readonly g22: number;
};

/** An ellipse from its 1-step semi-axes a, b and the angle θ [°] of a from the x axis. */
function fromAxes(label: string, x: number, y: number, a: number, b: number, theta: number): Ellipse {
	const t = (theta * Math.PI) / 180;
	const c = Math.cos(t);
	const s = Math.sin(t);
	const ia = 1 / (a * a);
	const ib = 1 / (b * b);
	return { label, x, y, g11: c * c * ia + s * s * ib, g12: c * s * (ia - ib), g22: s * s * ia + c * c * ib };
}

/**
 * MacAdam (1942), observer PGN: x, y, 10³ a, 10³ b, θ [°], the values Silberstein and MacAdam
 * (1945) fitted to his colour matches (Wyszecki & Stiles 2000, table 2(5.4.1), "calculated").
 * a and b are one standard deviation of matching, the size the step was later named after.
 */
const macadam1942Table = [
	[0.16, 0.057, 0.94, 0.3, 62.3],
	[0.187, 0.118, 2.31, 0.44, 74.8],
	[0.253, 0.125, 2.49, 0.49, 54.8],
	[0.15, 0.68, 9.09, 2.21, 102.9],
	[0.131, 0.521, 4.67, 2.1, 110.5],
	[0.212, 0.55, 5.63, 2.3, 100.0],
	[0.258, 0.45, 4.54, 2.08, 88.5],
	[0.152, 0.365, 3.81, 1.86, 111.0],
	[0.28, 0.385, 4.26, 1.46, 74.6],
	[0.38, 0.498, 4.23, 1.32, 69.4],
	[0.16, 0.2, 2.08, 0.94, 95.4],
	[0.228, 0.25, 3.09, 0.82, 70.9],
	[0.305, 0.323, 2.55, 0.68, 57.2],
	[0.385, 0.393, 3.7, 1.48, 65.5],
	[0.472, 0.399, 3.21, 1.3, 54.0],
	[0.527, 0.35, 2.56, 1.27, 22.8],
	[0.475, 0.3, 2.89, 0.99, 29.1],
	[0.51, 0.236, 2.4, 1.15, 30.7],
	[0.596, 0.283, 2.49, 1.15, 11.1],
	[0.344, 0.284, 2.24, 0.97, 65.7],
	[0.39, 0.237, 2.43, 0.98, 44.2],
	[0.441, 0.198, 2.73, 0.9, 33.7],
	[0.278, 0.223, 2.34, 0.61, 60.3],
	[0.3, 0.163, 3.01, 0.6, 53.4],
	[0.365, 0.153, 4.12, 0.9, 38.6],
] as const;

export const macadam1942: readonly Ellipse[] = Object.freeze(
	macadam1942Table.map(([x, y, a, b, theta], i) => fromAxes(`MacAdam #${i + 1}`, x, y, a / 1e3, b / 1e3, theta))
);

/**
 * The standard 1-step ellipses of ANSI C78.376 for white (originally fluorescent) lamps, as
 * ENERGY STAR's ellipse templates give them: centre x, y and g11, 2·g12, g22. IEC 60081 has a
 * similar six, but its warm centres differ (F2700 is at 0.463, 0.420).
 */
export const ansiEllipses: readonly (Ellipse & { cct: number })[] = Object.freeze(
	(
		[
			[2700, 0.459, 0.412, 4.0e5, -3.9e5, 2.8e5],
			[3000, 0.44, 0.403, 3.9e5, -3.9e5, 2.75e5],
			[3500, 0.411, 0.393, 3.8e5, -4.0e5, 2.5e5],
			[4100, 0.38, 0.38, 3.95e5, -4.3e5, 2.6e5],
			[5000, 0.346, 0.359, 5.6e5, -5.0e5, 2.8e5],
			[6500, 0.313, 0.337, 8.6e5, -8.0e5, 4.5e5],
		] as const
	).map(([cct, x, y, g11, g12x2, g22]) => Object.freeze({ label: `${cct} K`, cct, x, y, g11, g12: g12x2 / 2, g22 }))
);

/** The colour difference of (x, y) from the ellipse's centre, in its steps. */
export function stepsFrom(e: Ellipse, x: number, y: number) {
	const dx = x - e.x;
	const dy = y - e.y;
	return Math.sqrt(e.g11 * dx * dx + 2 * e.g12 * dx * dy + e.g22 * dy * dy);
}

/** The standard ellipse whose centre is fewest steps from (x, y), and how many. */
export function nearestAnsiEllipse(x: number, y: number) {
	let best = ansiEllipses[0];
	let steps = stepsFrom(best, x, y);
	for (const e of ansiEllipses) {
		const s = stepsFrom(e, x, y);
		if (s < steps) {
			best = e;
			steps = s;
		}
	}
	return { ellipse: best, steps };
}

/**
 * The n-step ellipse as a closed polyline in (x, y). With G = L Lᵀ (Cholesky), the points
 * d = n L⁻ᵀ (cos t, sin t) are exactly those with dᵀ G d = n².
 */
export function ellipsePoints(e: Ellipse, n: number, segments = 48) {
	const l11 = Math.sqrt(e.g11);
	const l21 = e.g12 / l11;
	const l22 = Math.sqrt(e.g22 - l21 * l21);
	return Array.from({ length: segments + 1 }, (_, i) => {
		const t = (2 * Math.PI * i) / segments;
		const dy = (n * Math.sin(t)) / l22;
		const dx = (n * Math.cos(t) - l21 * dy) / l11;
		return { x: e.x + dx, y: e.y + dy };
	});
}
