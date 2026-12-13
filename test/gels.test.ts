import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cameraFilters, ccForDuv, duvPerCc, suggestGels, suggestionText } from 'lib/gels';
import { tintOn } from 'lib/tint';
import { correction } from 'lib/wb';

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} not within ${tol} of ${b}`);

describe('CC filter model', () => {
	it('lowers Duv with magenta, more at daylight than tungsten', () => {
		near(duvPerCc(3200), -0.00073, 0.0001);
		near(duvPerCc(5600), -0.00108, 0.0001);
	});
	it('asks for magenta on a green light', () => {
		const c = correction(5600, 0.01, 5600);
		near(ccForDuv(c.duv, 5600), 9.3, 1);
	});
});

describe('gel suggestions', () => {
	it('names full CTO for the conversion each maker rates it at', () => {
		// LEE 204: 6500 K to 3200 K; Rosco 3407: 5500 K to 2900 K
		const [lee] = suggestGels(correction(6500, 0, 3200).mired, 0, 'lee');
		assert.equal(suggestionText(lee), '204 Full CTO');
		const [rosco] = suggestGels(correction(5500, 0, 2900).mired, 0, 'rosco');
		assert.equal(suggestionText(rosco), '3407 Full CTO');
	});
	it('takes ¾ CTO from 5600 K to 3200 K, as a full CTO overshoots it', () => {
		const [lee] = suggestGels(correction(5600, 0, 3200).mired, 0, 'lee');
		assert.equal(suggestionText(lee), '285 ¾ CTO');
	});
	it('names full CTB for daylight-from-tungsten', () => {
		const [lee] = suggestGels(correction(3200, 0, 5600).mired, 0, 'lee');
		assert.equal(suggestionText(lee), '201 Full CTB');
	});
	it('stacks two gels when one is not close', () => {
		const [lee] = suggestGels(159 + 109, 0, 'lee');
		assert.deepEqual(
			lee.ct.map((g) => g.code),
			['204', '205']
		);
	});
	it('adds minus green for a green light', () => {
		const [lee] = suggestGels(0, 15, 'lee');
		assert.equal(suggestionText(lee), '248 ½ Minus Green');
	});
	it('names nothing for no correction, and no brand for generic', () => {
		assert.equal(suggestionText(suggestGels(2, 0.5, 'lee')[0]), 'none');
		assert.equal(suggestGels(100, 10, 'generic').length, 0);
		assert.equal(suggestGels(100, 10, 'both').length, 2);
	});
});

describe('lens filters', () => {
	it('gives 85B for daylight film under tungsten-to-daylight', () => {
		assert.deepEqual(cameraFilters(131, 0), { lb: 'LBA 13', wratten: '85B', cc: 'none' });
		assert.deepEqual(cameraFilters(-131, 30), { lb: 'LBB 13', wratten: '80A', cc: 'CC 30M' });
		assert.equal(cameraFilters(0, -5).cc, 'CC 05G');
	});
});

describe('tint scales', () => {
	it('reads Adobe tint as is, and the others positive for a green light', () => {
		const green = { tint: 24, CCT: 5600, Duv: 0.008 };
		assert.equal(tintOn('adobe', green), 24);
		near(tintOn('fixture', green), 0.25, 0.03);
		near(tintOn('alexa', green), 2, 0.2);
	});
	it('gives a full gel as ±1 G/M and ±8 ALEXA CC', () => {
		const full = { tint: 0, CCT: 3200, Duv: -30 * duvPerCc(3200) };
		near(tintOn('fixture', full), 1, 1e-6);
		near(tintOn('alexa', full), 8, 1e-5);
	});
	it('has no tint before a reading', () => {
		assert.ok(Number.isNaN(tintOn('fixture', { tint: 0, CCT: 0, Duv: 0 })));
	});
});
