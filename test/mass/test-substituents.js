/*global QUnit*/

import Sugar from '../../js/Sugar';
import Fragmentor from '../../js/Fragmentor';
import { Mass, PERMETHYLATED, REDUCING_END_2AB } from '../../js/Mass';
import {IO as Iupac} from '../../js/CondensedIupac';

class IupacSugar extends Mass(Iupac(Sugar)) {}

// Local, so it doesn't replace the assert.close other test files define.
const close = (assert, number, expected, message) => {
    const result = Math.abs(number - expected) < 1e-4;
    assert.pushResult({ result, actual: number.toFixed(4), expected: `${expected.toFixed(4)} +/- 0.0001`, message });
};

// Monoisotopic masses of what a substituent adds, in place of the H of an
// OH (or NH) on its parent.
const SO3 = 79.9568;
const HPO3 = 79.9663;
const CH2 = 14.0157;    // the methyl that permethylation no longer puts there

const sugar = (sequence, { permethylated = false, reducing_end = null } = {}) => {
    const result = new IupacSugar();
    result.sequence = sequence;
    if (reducing_end) {
        result.reducing_end = reducing_end;
    }
    if (permethylated) {
        result.derivatise(PERMETHYLATED);
    }
    return result;
};

const added = (sequence, without, options) => sugar(sequence, options).mass - sugar(without, options).mass;

QUnit.module('Test that substituents (sulfate, phosphate) have mass', {
});

QUnit.test( 'Sulfate adds SO3, phosphate adds HPO3' , function( assert ) {
    close(assert, added('HSO3(u1-3)Gal', 'Gal'), SO3, 'HSO3 on an OH');
    close(assert, added('S(u1-3)Gal', 'Gal'), SO3, 'S is the same sulfate');
    close(assert, added('HSO3(u?-N)GlcN', 'GlcN'), SO3, 'HSO3 on the N of GlcN');
    close(assert, added('P(u1-6)Man', 'Man'), HPO3, 'P on an OH');
    close(assert, added('HSO3(u1-3)[HSO3(u1-6)]Gal', 'Gal'), 2 * SO3, 'Two sulfates');
});

QUnit.test( 'Substituent mass with a reducing end label' , function( assert ) {
    const options = { reducing_end: REDUCING_END_2AB };
    close(assert, added('HSO3(u1-3)Gal(b1-4)GlcNAc', 'Gal(b1-4)GlcNAc', options), SO3, '2AB labelled');
});

QUnit.test( 'Permethylation leaves the substituted position unmethylated' , function( assert ) {
    const options = { permethylated: true };
    close(assert, added('HSO3(u1-3)Gal', 'Gal', options), SO3 - CH2, 'Sulfate');
    close(assert, added('P(u1-6)Man', 'Man', options), HPO3 - CH2, 'Phosphate');
});

QUnit.test( 'Fragments carry the sulfate only when they contain it' , function( assert ) {
    for (const permethylated of [false, true]) {
        const label = permethylated ? 'permethylated' : 'underivatised';
        const sulfated = sugar('HSO3(u1-6)Gal(b1-4)GlcNAc', { permethylated });
        const fucosylated = sugar('Fuc(a1-6)Gal(b1-4)GlcNAc', { permethylated });
        const plain = sugar('Gal(b1-4)GlcNAc', { permethylated });
        const mass = (target, type) => Fragmentor.getFragment(target, type).mass;

        // Losing the sulfate leaves a free OH, just as losing a Fuc there does
        close(assert, mass(sulfated, 'y2a'), mass(fucosylated, 'y2a'), `Sulfate loss matches Fuc loss, ${label}`);
        // The Gal B ion keeps it: SO3 in place of the H (or methyl) at 6
        const shift = permethylated ? SO3 - CH2 : SO3;
        close(assert, mass(sulfated, 'b2a'), mass(plain, 'b1a') + shift, `Gal B ion carries the sulfate, ${label}`);
        // The GlcNAc Y ion does not
        close(assert, mass(sulfated, 'y1a'), mass(plain, 'y1a'), `GlcNAc Y ion has no sulfate, ${label}`);
    }
});

QUnit.test( 'No cross-ring cleavages through a substituent' , function( assert ) {
    const sulfated = sugar('HSO3(u1-6)Gal(b1-4)GlcNAc');
    const fucosylated = sugar('Fuc(a1-6)Gal(b1-4)GlcNAc');
    const types = (target) => [...Fragmentor.fragment(target, 1, f => f.type)];
    const sulfate_types = types(sulfated);

    // At the sulfate's position, x types are numbered x2a and a types a1a
    assert.notOk(sulfate_types.some( type => /^\d,\d-(x2a|a1a)$/.test(type) ), 'No cross-ring cleavage of the sulfate');
    assert.ok(sulfate_types.includes('y2a') && sulfate_types.includes('b1a'), 'Sulfate loss and the sulfate B ion are kept');
    assert.ok(types(fucosylated).some( type => /^\d,\d-(x2a|a1a)$/.test(type) ), 'A Fuc there still has its cross-ring cleavages');
});
