import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ansiEllipses, ellipsePoints, macadam1942, nearestAnsiEllipse, stepsFrom } from 'lib/macadam';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

/** The semi-axes and the angle of the major one [°], from an ellipse's metric. */
function axes(e: { g11: number; g12: number; g22: number }) {
	const mean = (e.g11 + e.g22) / 2;
	const r = Math.hypot((e.g11 - e.g22) / 2, e.g12);
	const theta = (Math.atan2(-2 * e.g12, e.g22 - e.g11) * 90) / Math.PI;
	return { a: 1 / Math.sqrt(mean - r), b: 1 / Math.sqrt(mean + r), theta: (theta + 180) % 180 };
}

describe('ANSI C78.376 ellipses', () => {
	// a, b and θ as ENERGY STAR's templates print them beside g11, 2g12, g22
	const printed: Record<number, [number, number, number]> = {
		2700: [0.0027, 0.0014, 53.7],
		3000: [0.00278, 0.00136, 53.22],
		3500: [0.00309, 0.00138, 54.0],
		4100: [0.00313, 0.00134, 53.72],
		5000: [0.00274, 0.00118, 59.62],
		6500: [0.00223, 0.00095, 58.57],
	};
	it('match the semi-axes and angles printed beside their coefficients', () => {
		for (const e of ansiEllipses) {
			const { a, b, theta } = axes(e);
			const [pa, pb, pt] = printed[e.cct];
			// both are rounded to two or three figures, so they agree to a few per cent
			near(a / pa, 1, 0.04);
			near(b / pb, 1, 0.04);
			near(theta, pt, 1);
		}
	});
	it('put the n-step outline exactly n steps out', () => {
		for (const e of ansiEllipses) {
			for (const p of ellipsePoints(e, 7, 12)) near(stepsFrom(e, p.x, p.y), 7, 1e-9);
		}
	});
	it('reach 7 steps along the major axis at 7 a', () => {
		const e = ansiEllipses.find((e) => e.cct === 6500)!;
		const t = (58.57 * Math.PI) / 180;
		near(stepsFrom(e, e.x + 7 * 0.00223 * Math.cos(t), e.y + 7 * 0.00223 * Math.sin(t)), 7, 0.2);
	});
	it('find the nearest centre for a light', () => {
		assert.equal(nearestAnsiEllipse(0.4578, 0.4101).ellipse.cct, 2700);
		assert.equal(nearestAnsiEllipse(0.3127, 0.329).ellipse.cct, 6500);
		near(nearestAnsiEllipse(0.38, 0.38).steps, 0, 1e-12);
	});
});

describe('MacAdam 1942 ellipses', () => {
	it('are all 25, rebuilt from their axes', () => {
		assert.equal(macadam1942.length, 25);
		// #13, near white: 10³a = 2.55, 10³b = 0.68, θ = 57.2°
		const { a, b, theta } = axes(macadam1942[12]);
		near(a, 0.00255, 1e-9);
		near(b, 0.00068, 1e-9);
		near(theta, 57.2, 1e-6);
	});
});
