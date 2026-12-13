import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { calcTM30 } from 'lib/tm30';

const near = (a: number, b: number, tol: number, what: string) =>
	assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} not within ${tol} of ${b}`);

/**
 * TM-30-18 of CIE illuminants as colour-science computes them (colour_fidelity_index_ANSIIESTM3018),
 * on the same 380…780 nm, 5 nm spectra.
 */
type Ref = {
	spd: number[];
	CCT: number;
	Duv: number;
	Rf: number;
	Rg: number;
	Rfh: number[];
	Rcsh: number[];
	Rhsh: number[];
};
const refs: Record<string, Ref> = JSON.parse(
	readFileSync(new URL('./fixtures/tm30/colour-science.json', import.meta.url), 'utf8')
);

describe('TM-30-18', () => {
	for (const [name, ref] of Object.entries(refs)) {
		it(`matches colour-science for ${name}`, () => {
			const t = calcTM30(Float64Array.from(ref.spd));
			assert.ok(t);
			near(t.CCT, ref.CCT, Math.max(2, ref.CCT * 5e-4), 'CCT');
			near(t.Duv, ref.Duv, 2e-4, 'Duv');
			near(t.Rf, ref.Rf, 0.1, 'Rf');
			near(t.Rg, ref.Rg, 0.1, 'Rg');
			for (let j = 0; j < 16; j++) {
				near(t.Rfh[j], ref.Rfh[j], 0.1, `Rf,h${j + 1}`);
				// colour-science gives Rcs in percent
				near(t.Rcsh[j] * 100, ref.Rcsh[j], 0.1, `Rcs,h${j + 1} [%]`);
				near(t.Rhsh[j], ref.Rhsh[j], 0.002, `Rhs,h${j + 1}`);
			}
		});
	}

	it('returns null for darkness', () => {
		assert.equal(calcTM30(new Float64Array(81)), null);
	});
});
