import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	gridSize,
	gridSpacing,
	hexCentres,
	interpolateAt,
	newSurvey,
	nextEmpty,
	pointPosition,
	referenceLux,
	stopsFrom,
	surveyCsv,
	surveyStats,
	walkOrder,
} from 'lib/survey';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);
const reading = (lux: number, cct = 4000) => ({ lux, cct, duv: 0, t: 0 });

describe('EN 12464-1 grid', () => {
	it('spaces points 0.2 m on a 1 m area, 1 m on 10 m and 5 m on 100 m', () => {
		near(gridSpacing(1), 0.2, 1e-12);
		near(gridSpacing(10), 1, 1e-12);
		near(gridSpacing(100), 5, 1e-12);
	});
	it('never spaces points more than 10 m apart', () => {
		assert.equal(gridSpacing(10000), 10);
	});
	it('gives a 5 × 4 m office about 0.62 m spacing: 8 × 6 points', () => {
		const g = gridSize(5, 4);
		near(g.spacing, 0.2 * 5 ** Math.log10(5), 1e-12);
		assert.deepEqual([g.cols, g.rows], [8, 6]);
	});
	it('puts at least one point on a narrow side', () => {
		assert.equal(gridSize(20, 0.3).rows, 1);
	});
	it('rejects unusable room sizes', () => {
		assert.equal(newSurvey(0, 4), null);
		assert.equal(newSurvey(Number.NaN, 4), null);
	});
});

describe('grid points', () => {
	const s = newSurvey(3, 2);
	it('sit in the middle of their cells', () => {
		const { x, y } = pointPosition(s, 0);
		near(x, 3 / s.cols / 2, 1e-12);
		near(y, 2 / s.rows / 2, 1e-12);
	});
	it('are walked back and forth, row by row, each once', () => {
		const order = walkOrder({ cols: 3, rows: 2 });
		assert.deepEqual(order, [0, 1, 2, 5, 4, 3]);
	});
	it('next empty point follows the walk and wraps round', () => {
		const t = { cols: 3, rows: 2, width: 3, length: 2, points: Array(6).fill(null) };
		t.points[5] = reading(1);
		assert.equal(nextEmpty(t, 2), 4);
		t.points.fill(reading(1));
		t.points[0] = null;
		assert.equal(nextEmpty(t, 3), 0);
		t.points[0] = reading(1);
		assert.equal(nextEmpty(t, 3), null);
	});
});

describe('survey figures', () => {
	const s = {
		cols: 2,
		rows: 2,
		width: 2,
		length: 2,
		points: [reading(400, 3000), reading(500, 4000), reading(600), null],
	};
	const st = surveyStats(s);
	it('average, min and max over the readings only', () => {
		assert.equal(st.n, 3);
		near(st.avg, 500, 1e-9);
		assert.equal(st.min, 400);
		assert.equal(st.max, 600);
	});
	it('U₀ is E_min over the average', () => {
		near(st.u0, 0.8, 1e-12);
		near(st.ud, 400 / 600, 1e-12);
	});
	it('spread of colour temperature in mired', () => {
		near(st.miredSpread, 1e6 / 3000 - 1e6 / 4000, 1e-9);
	});
	it('is NaN with no readings', () => {
		const e = surveyStats(newSurvey(2, 2));
		assert.equal(e.n, 0);
		assert.ok(Number.isNaN(e.avg) && Number.isNaN(e.u0));
	});
	it('exports a CSV line per reading', () => {
		const lines = surveyCsv(s).trim().split('\n');
		assert.equal(lines.length, 4);
		assert.match(lines[1], /^0\.50,0\.50,0,0,400\.0,-0\.32,3000,/);
	});
});

describe('stops', () => {
	it('doubling the light is one stop, halving it minus one', () => {
		near(stopsFrom(800, 400), 1, 1e-12);
		near(stopsFrom(100, 400), -2, 1e-12);
		near(stopsFrom(629, 97.4), Math.log2(629 / 97.4), 1e-12);
	});
	it('is NaN without light at either end', () => {
		assert.ok(Number.isNaN(stopsFrom(0, 400)));
		assert.ok(Number.isNaN(stopsFrom(400, 0)));
	});
	const s = { cols: 2, rows: 1, width: 2, length: 1, points: [reading(200), reading(800)] };
	it('measures from the average without a reference point', () => {
		assert.deepEqual(referenceLux(s), { lux: 500, point: null });
	});
	it('measures from the reference point when it has a reading', () => {
		assert.deepEqual(referenceLux({ ...s, ref: 1 }), { lux: 800, point: 1 });
		assert.deepEqual(referenceLux({ ...s, points: [reading(200), null], ref: 1 }), { lux: 200, point: null });
	});
});

describe('interpolation', () => {
	// 2 × 1 m, two points at x = 0.5 and 1.5
	const s = { cols: 2, rows: 1, width: 2, length: 1, points: [reading(100), reading(300)] };
	const lux = (p: { lux: number }) => p.lux;
	it('gives the reading at a grid point', () => {
		assert.deepEqual(interpolateAt(s, 0.5, 0.5, lux), { value: 100, measured: 1 });
	});
	it('is linear between grid points', () => {
		near(interpolateAt(s, 1, 0.5, lux).value, 200, 1e-9);
		near(interpolateAt(s, 1.25, 0.5, lux).value, 250, 1e-9);
	});
	it('holds the outermost reading out to the wall', () => {
		near(interpolateAt(s, 0, 0, lux).value, 100, 1e-9);
		near(interpolateAt(s, 2, 1, lux).value, 300, 1e-9);
	});
	it('leaves out a missing point and says how much was measured', () => {
		const t = { ...s, points: [reading(100), null] };
		const e = interpolateAt(t, 1.25, 0.5, lux);
		near(e.value, 100, 1e-9);
		near(e.measured, 0.25, 1e-9);
		assert.deepEqual(interpolateAt(t, 1.5, 0.5, lux), { value: NaN, measured: 0 });
	});
});

describe('hex tiling', () => {
	it('covers every spot of the area within one circumradius of a centre', () => {
		const r = 0.2;
		const cs = hexCentres(3, 2, r);
		for (let x = 0; x <= 3; x += 0.07) {
			for (let y = 0; y <= 2; y += 0.07) {
				const d = Math.min(...cs.map((c) => Math.hypot(c.x - x, c.y - y)));
				assert.ok(d <= r + 1e-9, `(${x}, ${y}) is ${d} from the nearest centre`);
			}
		}
	});
});
