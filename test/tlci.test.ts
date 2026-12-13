import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SPDofA, SPDofFL1, SPDofFL2 } from 'lib/spdIlluminants';
import { adviceText, cctOf, ciede2000, daylightSpd, hueSector, qaOf, tlci, tlciReference, tlmf } from 'lib/tlci';
import { ebuCMF } from 'lib/tlciData';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

describe('CIEDE2000', () => {
	// Sharma, Wu & Dalal (2005) test data
	it('matches the published test pairs', () => {
		near(ciede2000([50, 2.6772, -79.7751], [50, 0, -82.7485]).dE, 2.0425, 1e-4);
		near(ciede2000([50, -1.3802, -84.2814], [50, 0, -82.7485]).dE, 1.0, 1e-4);
		near(ciede2000([50, 2.5, 0], [50, 0, -2.5]).dE, 4.3065, 1e-4);
		near(ciede2000([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387]).dE, 1.2644, 1e-4);
		near(ciede2000([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514]).dE, 0.9082, 1e-4);
	});
});

describe('Qa', () => {
	it('is 50 at the watershed ΔE 3.16 and 100 at no error', () => {
		near(qaOf(3.16), 50, 1e-9);
		assert.equal(qaOf(0), 100);
	});
});

describe('CCT and reference', () => {
	it('finds a daylight fluorescent on the daylight locus, slightly green (EBU example: D6434, -0.7)', () => {
		const { CCT, d } = cctOf(SPDofFL1);
		near(CCT, 6430, 15);
		near(d, -0.7, 0.05);
	});
	it('puts illuminant A on the Planckian locus', () => {
		const { CCT, d } = cctOf(SPDofA);
		near(CCT, 2848, 5);
		near(d, 0, 0.05);
	});
	it('picks Planckian, mixed and daylight references by CCT', () => {
		assert.match(tlciReference(3200).name, /^P/);
		assert.match(tlciReference(4200).name, /^M/);
		assert.match(tlciReference(5600).name, /^D/);
	});
});

describe('daylight radiator', () => {
	// Tech 3355 Appendix 2, daylight radiators, computed from the method's own SPDs
	const xyOf = (spd: Float64Array) => {
		const XYZ = [0, 1, 2].map((c) => spd.reduce((s, v, i) => s + v * ebuCMF[i][c], 0));
		const sum = XYZ[0] + XYZ[1] + XYZ[2];
		return [XYZ[0] / sum, XYZ[1] / sum];
	};
	for (const [T, x, y] of [
		[5000, 0.345747, 0.35868],
		[6500, 0.312787, 0.329205],
		[7500, 0.299101, 0.315052],
	]) {
		it(`matches the spec's chromaticity at ${T} K`, () => {
			const [xd, yd] = xyOf(daylightSpd(T));
			near(xd, x, 5e-6);
			near(yd, y, 5e-6);
		});
	}
});

describe('TLCI-2012', () => {
	it('gives a Planckian source full marks', () => {
		near(tlci(SPDofA).Q, 100, 1e-6);
	});
	it('rates a daylight fluorescent near the watershed of 50', () => {
		const r = tlci(SPDofFL1);
		near(r.Q, 50, 5);
		// with the method's own daylight table and coefficients
		assert.equal(r.reference.name, 'D6427');
		near(r.Q, 47.3, 0.05);
		near(r.dEa, 3.307, 5e-4);
		assert.equal(r.patches.filter((p) => p.used).length, 18);
	});
	it('advises the corrections of the EBU example for reds and magenta-reds', () => {
		const r = tlci(SPDofFL1).advice;
		const red = r.find((a) => a.sector === 'R');
		const mr = r.find((a) => a.sector === 'M/R');
		assert.ok(red && mr);
		assert.match(adviceText(red.L), /^\+{6,7}$/);
		assert.match(adviceText(red.H), /^\+$/);
		assert.match(adviceText(mr.H), /^\+{6,7}$/);
	});
	it('puts the primaries in their own sectors', () => {
		assert.equal(hueSector([1, 0, 0]), 0);
		assert.equal(hueSector([1, 1, 0]), 2);
		assert.equal(hueSector([0, 1, 0]), 4);
		assert.equal(hueSector([0, 0, 1]), 8);
	});
});

describe('TLMF-2013', () => {
	it('is 100 for a luminaire against itself', () => {
		near(tlmf(SPDofFL2, SPDofFL2, 'FL2').Q, 100, 1e-6);
	});
	it('counts the grey scale, so a colour cast lowers it', () => {
		const r = tlmf(SPDofFL2, SPDofA, 'A');
		assert.equal(r.patches.filter((p) => p.used).length, 24);
		assert.ok(r.Q < tlci(SPDofFL2).Q);
	});
});
