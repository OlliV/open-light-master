import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import planckian_xy from 'lib/planckian';
import {
	ansiBinOf,
	correction,
	daylightXy,
	deltaUpVp,
	duvOfXy,
	gelText,
	mired,
	nearestAnsiBin,
	sdcmStep,
	xy2upvp,
} from 'lib/wb';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

describe('CIE 1976 u′v′', () => {
	it('puts D65 at its published u′v′', () => {
		const [u, v] = xy2upvp(0.3127, 0.329);
		near(u, 0.1978, 5e-4);
		near(v, 0.4683, 5e-4);
	});
	it('puts illuminant A at its published u′v′', () => {
		const [u, v] = xy2upvp(0.4476, 0.4074);
		near(u, 0.256, 5e-4);
		near(v, 0.5243, 5e-4);
	});
});

describe('mired', () => {
	it('is a million over the temperature', () => {
		assert.equal(mired(5000), 200);
		assert.equal(mired(3200), 312.5);
	});
});

describe('daylight locus', () => {
	it('gives D65 at 6504 K', () => {
		const [x, y] = daylightXy(6504);
		near(x, 0.3127, 5e-4);
		near(y, 0.329, 5e-4);
	});
	it('lies a little above the Planckian locus', () => {
		const duv = duvOfXy(...daylightXy(6500));
		near(duv, 0.0032, 6e-4);
	});
});

describe('ANSI C78.377 bins', () => {
	it('places a light at a bin centre in that bin', () => {
		assert.equal(ansiBinOf(3045, 0)?.nominal, 3000);
		assert.equal(ansiBinOf(6530, 0.003)?.nominal, 6500);
	});
	it('places a too-green light in no bin', () => {
		assert.equal(ansiBinOf(3045, 0.0075), undefined);
	});
	it('finds the nearest bin for a light outside them all', () => {
		assert.equal(nearestAnsiBin(3045, 0.01).nominal, 3000);
		assert.equal(nearestAnsiBin(9000, 0).nominal, 6500);
	});
	it('agrees with the Planckian locus: 2725 K on the locus is in the 2700 K bin', () => {
		const [x, y] = planckian_xy(2725);
		near(duvOfXy(x, y), 0, 5e-4);
		assert.equal(ansiBinOf(2725, duvOfXy(x, y))?.nominal, 2700);
	});
});

describe('MacAdam steps', () => {
	it('measures a 0.0033 Δu′v′ shift as about three steps', () => {
		const a = [0.3127, 0.329] as const;
		const [u, v] = xy2upvp(...a);
		// move v′ by 0.0033 and back to xy
		const v2 = v + 0.0033;
		const d = 6 * u - 16 * v2 + 12;
		const b = [(9 * u) / d, (4 * v2) / d] as const;
		near(deltaUpVp(a, b) / sdcmStep, 3, 0.01);
	});
});

describe('correction', () => {
	it('warms daylight to tungsten by about a full CTO', () => {
		const c = correction(5500, 0, 3200);
		near(c.mired, 130.7, 0.1);
		assert.equal(gelText(c.mired), '⅞ CTO');
	});
	it('cools tungsten to daylight with CTB', () => {
		const c = correction(3200, 0, 5600);
		assert.ok(c.mired < 0);
		assert.equal(gelText(c.mired), '1 CTB');
	});
	it('removes green from a green light', () => {
		assert.ok(correction(4000, 0.005, 4000).duv < 0);
	});
	it('needs nothing for a light on target', () => {
		const c = correction(5600, 0, 5600);
		assert.equal(c.mired, 0);
		assert.equal(gelText(c.mired), 'none');
	});
});
