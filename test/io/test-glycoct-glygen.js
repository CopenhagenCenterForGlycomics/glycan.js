/*global QUnit*/
/**
 * test-glycoct-glygen.js
 *
 * Regression tests on real GlyGen data. The fixtures are made by
 * scripts/generate-glygen-fixture.mjs from the GlyGen exports in test/io/
 * (see there for how entries are chosen):
 *
 *   glygen-glycoct-iupac.json     400 structures covering every residue,
 *                                 substituent, anomer, linkage and size found
 *   glygen-glycoct-rejected.json  real GlycoCT fromGlycoCT() must refuse
 *
 * Suites:
 *   1. GlycoCT → IUPAC: a GlycoCT.Builder(IupacSugar) reads glycoct and
 *      writes exactly iupac
 *   2. GlyGen IUPAC: GlyGen's own text reads as the same glycan as its GlycoCT
 *   3. IUPAC → GlycoCT → IUPAC round-trip gives the same glycan
 *   4. Refusals: each rejected entry throws, naming why
 *
 * Suites 2 and 3 compare canonicalSequence()s, which ignore the order of
 * siblings with the same position and the '?'/'u' spelling of an unknown
 * anomer (see glygen-canonical.js).
 *
 * Regenerate the fixtures after changing the readers:
 *   node scripts/generate-glygen-fixture.mjs
 */

import * as GlycoCT from '../../js/io/glycoct.js';
import Sugar from '../../js/Sugar.js';
import { IO as Iupac } from '../../js/io/CondensedIupac.js';
import { canonicalSequence, stripReducingEnd } from './glygen-canonical.js';
import fixture from '../fixtures/glygen-glycoct-iupac.json';
import rejected from '../fixtures/glygen-glycoct-rejected.json';

class IupacSugar extends Iupac(Sugar) {}
// GlycoCT in, IUPAC condensed out; and any sugar written as GlycoCT.
class GlycoCTSugar extends GlycoCT.Builder(IupacSugar) {}
class GlycoCTWriter extends GlycoCT.Writer(Sugar) {}
const fromGlycoCT = text => {
    const sugar = new GlycoCTSugar();
    sugar.sequence = text;
    return sugar;
};
const toGlycoCT = sugar => {
    const writer = new GlycoCTWriter();
    writer.root = sugar.root;
    return writer.sequence;
};

const readIupac = sequence => {
    const sugar = new IupacSugar();
    sugar.sequence = sequence;
    return sugar;
};

// Runs check(entry) on every entry; reports only the failures, then a total.
function eachEntry(assert, entries, check) {
    let failed = 0;
    for (const entry of entries) {
        try {
            const problem = check(entry);
            if (problem) {
                assert.ok(false, `${entry.accession}: ${problem}`);
                failed++;
            }
        } catch (err) {
            assert.ok(false, `${entry.accession}: threw ${err.message}`);
            failed++;
        }
    }
    assert.ok(entries.length > 0 && failed === 0, `${entries.length - failed}/${entries.length} passed`);
}

QUnit.module('GlycoCT ↔ IUPAC (GlyGen fixture)', () => {

    QUnit.test('GlycoCT → IUPAC for all fixture entries', assert => {
        eachEntry(assert, fixture, ({ glycoct, iupac }) => {
            const actual = fromGlycoCT(glycoct).sequence;
            return actual === iupac ? null : `GlycoCT read as ${actual}, expected ${iupac}`;
        });
    });

    QUnit.test("GlyGen's IUPAC reads as the same glycan as its GlycoCT", assert => {
        eachEntry(assert, fixture, ({ glygen_iupac, iupac }) => {
            const fromGlygen = canonicalSequence(readIupac(stripReducingEnd(glygen_iupac)));
            const expected = canonicalSequence(readIupac(iupac));
            return fromGlygen === expected ? null : `${glygen_iupac} read as ${fromGlygen}, expected ${expected}`;
        });
    });

    QUnit.test('IUPAC → GlycoCT → IUPAC round-trip for all fixture entries', assert => {
        eachEntry(assert, fixture, ({ iupac }) => {
            const sugar = readIupac(iupac);
            const roundTripped = fromGlycoCT(toGlycoCT(sugar));
            const expected = canonicalSequence(sugar);
            const actual = canonicalSequence(roundTripped);
            return actual === expected ? null : `round-trip gave ${roundTripped.sequence}`;
        });
    });

    QUnit.test('fixture covers unknown anomers and unknown positions', assert => {
        assert.ok(fixture.some(e => /^\d+b:x-/m.test(e.glycoct)), 'an x- anomer');
        assert.ok(fixture.some(e => /\(-1\+/.test(e.glycoct)), 'a -1 position');
        assert.ok(fixture.some(e => /\(\d\+2\)/.test(e.glycoct)), 'a ketose (sialic acid) linkage');
    });

});

QUnit.module('GlycoCT refusals (GlyGen fixture)', () => {

    QUnit.test('GlycoCT that cannot be read exactly throws, naming why', assert => {
        assert.ok(rejected.length > 0, 'fixture has entries');
        for (const { accession, glycoct, error } of rejected) {
            assert.throws(() => fromGlycoCT(glycoct), err => err.message.includes(error), `${accession}: ${error}`);
        }
    });

});
