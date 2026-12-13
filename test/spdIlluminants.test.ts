import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { XYZ2xy } from 'lib/CIEConv';
import { CIE1931_2DEG_CMF } from 'lib/CMF';
import { spd2XYZ } from 'lib/spd';
import { SPDofD } from 'lib/spdIlluminants';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);
const xyOf = (spd: Float64Array) => XYZ2xy(spd2XYZ(spd, CIE1931_2DEG_CMF));

describe('CIE daylight illuminant', () => {
	// CIE 015:2018 chromaticities of the standard D illuminants
	for (const [T, x, y] of [
		[5003, 0.3457, 0.3585], // D50
		[6504, 0.3127, 0.329], // D65
		[7504, 0.299, 0.3149], // D75, above 7000 K: the other branch of the xD formula
		[9300, 0.2831, 0.2972], // from the CIE xD, yD formula
	]) {
		it(`lands on the daylight locus at ${T} K`, () => {
			const [xd, yd] = xyOf(SPDofD(T));
			near(xd, x, 1e-3);
			near(yd, y, 1e-3);
		});
	}
});
