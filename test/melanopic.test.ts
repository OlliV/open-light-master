import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { alphaOpics, d65Elr, medPerEml, nonVisual } from 'lib/melanopic';
import { alphaOpicActionSpectra, blueLightHazard } from 'lib/melanopicData';
import { SPDofA, SPDofD, SPDofE } from 'lib/spdIlluminants';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

describe('data tables', () => {
	it('cover 380-780 nm in 5 nm steps and peak at 1', () => {
		assert.equal(alphaOpicActionSpectra.length, 81);
		assert.equal(blueLightHazard.length, 81);
		for (let k = 0; k < 5; k++) near(Math.max(...alphaOpicActionSpectra.map((r) => r[k])), 1, 0.01);
		assert.equal(Math.max(...blueLightHazard), 1);
	});
	it('peak where CIE S 026 says: melanopic at 490 nm, rhodopic at 507 nm', () => {
		const peak = (k: number) => {
			const col = alphaOpicActionSpectra.map((r) => r[k]);
			return 380 + 5 * col.indexOf(Math.max(...col));
		};
		assert.equal(peak(4), 490);
		assert.equal(peak(3), 505); // the nearest 5 nm step
	});
});

describe('α-opic quantities', () => {
	// D65 from the daylight basis functions at 5 nm: the α-opic ELRs should come out as the
	// standard's tabulated values, which were computed at 1 nm.
	const d65 = SPDofD(6504);
	it('give D65 an efficacy ratio of 1 for every α-opic', () => {
		const r = nonVisual(d65, 1000);
		assert.ok(r);
		for (const a of alphaOpics) {
			near(r.elr[a], d65Elr[a], 0.01 * d65Elr[a]);
			near(r.der[a], 1, 0.01);
		}
		near(r.edi.mel, 1000, 10);
	});
	it('scale with the illuminance, not the spectrum', () => {
		const a = nonVisual(SPDofA, 500);
		const b = nonVisual(
			SPDofA.map((v) => v * 37),
			500
		);
		assert.ok(a && b);
		near(a.edi.mel, b.edi.mel, 1e-9);
	});
	it('agree with the WELL EML: illuminant E has 1 melanopic lux per lux', () => {
		const r = nonVisual(SPDofE, 100);
		assert.ok(r);
		near(r.eml, 100, 1);
		near(r.edi.mel / r.eml, medPerEml, 0.005);
	});
	it('give nothing for a dark spectrum', () => {
		assert.equal(nonVisual(new Float64Array(81), 100), undefined);
	});
});

describe('blue-light hazard', () => {
	it('gives the ICNIRP time limit only above 1 W/m²', () => {
		const dim = nonVisual(SPDofD(6504), 1000);
		assert.ok(dim);
		assert.equal(dim.blueMaxTime, Number.POSITIVE_INFINITY);
		const bright = nonVisual(SPDofD(6504), 1e6);
		assert.ok(bright && bright.blueHazard > 1);
		near(bright.blueMaxTime * bright.blueHazard, 100, 1e-9);
	});
	it('rates cool light higher than warm light per lumen', () => {
		const cool = nonVisual(SPDofD(6504), 1);
		const warm = nonVisual(SPDofA, 1);
		assert.ok(cool && warm && cool.blueEfficacy > warm.blueEfficacy);
	});
});
