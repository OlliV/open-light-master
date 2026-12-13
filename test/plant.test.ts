import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bandShares, dli, plantMetrics, UMOL_PER_J_NM } from 'lib/plant';
import { SPDofA, SPDofD, SPDofE } from 'lib/spdIlluminants';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

describe('photon energy', () => {
	it('gives 4.18 µmol/J at 500 nm', () => {
		near(500 * UMOL_PER_J_NM, 4.18, 0.01);
	});
});

describe('PPFD from lux', () => {
	// Thimijan & Heins 1983 (HortScience 18:818) and the usual tables: about 54 lx per
	// µmol m⁻² s⁻¹ for daylight and 50 for incandescent (here CIE A)
	it('converts daylight at about 18.5 µmol per klux', () => {
		near(plantMetrics(SPDofD(6504), 1000).ppfdPerKlux, 18.5, 0.6);
	});
	it('converts incandescent light at about 20 µmol per klux', () => {
		near(plantMetrics(SPDofA, 1000).ppfdPerKlux, 20, 0.8);
	});
	it('scales with the illuminance', () => {
		const a = plantMetrics(SPDofD(5000), 1000).ppfd;
		const b = plantMetrics(SPDofD(5000), 50000).ppfd;
		near(b / a, 50, 1e-9);
	});
	it('does not depend on the spectrum’s scale', () => {
		const a = plantMetrics(SPDofE, 1000).ppfd;
		const b = plantMetrics(
			SPDofE.map((v) => v * 7),
			1000
		).ppfd;
		near(a, b, 1e-9);
	});
});

describe('bands', () => {
	it('blue + green + red is PAR', () => {
		const { pfd } = plantMetrics(SPDofD(6504), 20000);
		near(pfd.blue + pfd.green + pfd.red, pfd.par, 1e-9);
	});
	it('equal energy has more red than blue photons', () => {
		const s = bandShares(SPDofE);
		// photons go as λ: band centres 450, 550, 650 nm over 1650
		near(s.blue, (100 * 450) / 1650, 0.2);
		near(s.green, (100 * 550) / 1650, 0.2);
		near(s.red, (100 * 650) / 1650, 0.2);
	});
	it('warm light has a lower blue:red ratio than daylight', () => {
		assert.ok(plantMetrics(SPDofA, 1000).blueRed < plantMetrics(SPDofD(6504), 1000).blueRed);
	});
});

describe('DLI', () => {
	it('is PPFD times the photoperiod', () => {
		near(dli(200, 16), 11.52, 1e-9);
		near(dli(1000, 12), 43.2, 1e-9);
	});
});
