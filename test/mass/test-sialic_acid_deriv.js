/*global QUnit*/

import Sugar from '../../js/Sugar';
import { Mass, C , H , O , N, DERIV_ETHYL_ESTER, DERIV_AMMONIA_AMIDATION, summarise_composition, composition_to_mass, DERIV_EEA_SIALIC_ACID, DERIV_SSAP_METHYL, REDUCING_END_2AB, REDUCING_END_FREE, REDUCING_END_REDUCED }  from '../../js/Mass';
import {IO as Iupac} from '../../js/CondensedIupac';

import Fragmentor from '../../js/Fragmentor';

class IupacSugar extends Mass(Iupac(Sugar)) {}

QUnit.module('Test that monosaccharides have the right composition', {
});

QUnit.test('Test can generate mass for NeuAc(a2-8)NeuAc(a2-3)Gal(b1-3)[NeuAc(a2-6)]GalNAc', function (assert) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  assert.close(sugar.mass,2222.7830,1e-04,'Has a defined mass');
});

QUnit.test( 'Ensure sialic acid derivatisation works for ethyl ester' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  let normal_mass = sugar.mass;
  let sialic = sugar.locate_monosaccharide('y7a');
  sialic.derivative = DERIV_ETHYL_ESTER;
  const target_delta = 28.0313;
  assert.close(sugar.mass,normal_mass+target_delta,1e-04,'Ethyl ester derivatised mass is correct');
});

QUnit.test( 'Ensure sialic acid derivatisation works for ethyl ester and 2AB' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_2AB;
  let normal_mass = sugar.mass;
  let sialic = sugar.locate_monosaccharide('y7a');
  sialic.derivative = DERIV_ETHYL_ESTER;
  const target_delta = 28.0313;
  assert.close(sugar.mass,normal_mass+target_delta,1e-04,'Ethyl ester derivatised mass is correct');
});

QUnit.test( 'Ensure sialic acid derivatisation works for ammonia amidation' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  let normal_mass = sugar.mass;
  let sialic = sugar.locate_monosaccharide('y7b');
  sialic.derivative = DERIV_AMMONIA_AMIDATION;
  const target_delta = -0.984;
  assert.close(sugar.mass,normal_mass+target_delta,1e-04,'Ammonia amidation derivatised mass is correct');
});


QUnit.test( 'Ensure sialic acid derivatisation works for ethyl ester and ammonia amidation on the same sugar' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  let normal_mass = sugar.mass;
  let sialic = sugar.locate_monosaccharide('y7b');
  sialic.derivative = DERIV_AMMONIA_AMIDATION;
  sialic = sugar.locate_monosaccharide('y7a');
  sialic.derivative = DERIV_ETHYL_ESTER;
  const target_delta = -0.984 + 28.0313;
  assert.close(sugar.mass,normal_mass+target_delta,1e-04,'Ammonia amidation derivatised mass is correct');
});

QUnit.test( 'Ensure sialic acid derivatisation works for ethyl ester and ammonia amidation on the same sugar using a derivative set' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  let normal_mass = sugar.mass;
  sugar.derivatise(DERIV_EEA_SIALIC_ACID);
  const target_delta = -0.984 + 28.0313;
  assert.close(sugar.mass,normal_mass+target_delta,1e-04,'Ammonia amidation derivatised mass is correct');
});

QUnit.test( 'Ensure sialic acid derivatisation works for ethyl ester and ammonia amidation on the same sugar using a derivative set and 2AB reducing end' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_2AB;
  let normal_mass = sugar.mass;
  sugar.derivatise(DERIV_EEA_SIALIC_ACID);
  const target_delta = -0.984 + 28.0313;
  assert.close(sugar.mass,normal_mass+target_delta,1e-04,'Linkage specific sialic acid derivatisation has the right mass');
});


QUnit.test( 'Ensure ethyl ester sialic acid derivatisation works with fragmentation' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_2AB;
  let normal_mass = Fragmentor.getFragment(sugar,'b1a').mass;
  sugar.derivatise(DERIV_ETHYL_ESTER);
  let derivatised_mass = Fragmentor.getFragment(sugar,'b1a').mass;
  const target_delta = 28.0313;
  assert.close(derivatised_mass,normal_mass+target_delta,1e-04,'We can generate fragments with the right mass');
});

QUnit.test( 'Ensure ammonia amidation sialic acid derivatisation works with fragmentation' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_2AB;
  let normal_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  sugar.derivatise(DERIV_AMMONIA_AMIDATION);
  let derivatised_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  const target_delta = -0.984;
  assert.close(derivatised_mass,normal_mass+target_delta,1e-04,'We can generate fragments with the right mass');
});

QUnit.test( 'Ensure ammonia amidation sialic acid derivatisation works with fragmentation' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_FREE;
  let normal_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  sugar.derivatise(DERIV_AMMONIA_AMIDATION);
  let derivatised_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  const target_delta = -0.984;
  assert.close(derivatised_mass,normal_mass+target_delta,1e-04,'We can generate fragments with the right mass');
});

QUnit.test( 'Ensure ammonia amidation sialic acid derivatisation works with fragmentation' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_REDUCED;
  let normal_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  sugar.derivatise(DERIV_AMMONIA_AMIDATION);
  let derivatised_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  const target_delta = -0.984;
  assert.close(derivatised_mass,normal_mass+target_delta,1e-04,'We can generate fragments with the right mass');
});

QUnit.test( 'Ensure linkage specific sialic acid derivatisation works with fragmentation' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_2AB;
  let normal_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  sugar.derivatise(DERIV_EEA_SIALIC_ACID);
  let derivatised_mass = Fragmentor.getFragment(sugar,'b1b').mass;
  const target_delta = -0.984;
  assert.close(derivatised_mass,normal_mass+target_delta,1e-04,'We can generate fragments with the right mass');
});

QUnit.test( 'Ensure linkage specific sialic acid derivatisation works with fragmentation' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
  sugar.reducing_end = REDUCING_END_2AB;
  let normal_mass = Fragmentor.getFragment(sugar,'b1a').mass;
  sugar.derivatise(DERIV_EEA_SIALIC_ACID);
  let derivatised_mass = Fragmentor.getFragment(sugar,'b1a').mass;
  const target_delta = 28.0313;
  assert.close(derivatised_mass,normal_mass+target_delta,1e-04,'We can generate fragments with the right mass');
});

// A sialic acid's carboxyl derivative belongs to the residue: every fragment
// holding the NeuAc carries it, whichever residue the fragment is rooted at.
// (It used to reach only fragments rooted at the NeuAc, and the SSAP lactone,
// having no derivative atoms, gave those a NaN mass.)

const SIALYLATED = 'NeuAc(a2-6)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc';
const ETHYL_ESTER_DELTA = 28.0313;
const AMIDATION_DELTA = -0.984;
const METHYL_ESTER_DELTA = 14.0157;
const LACTONE_DELTA = -18.0106;

const fragmentDelta = (derivative, type) => {
  let sugar = new IupacSugar();
  sugar.sequence = SIALYLATED;
  sugar.reducing_end = REDUCING_END_2AB;
  let normal_mass = Fragmentor.getFragment(sugar, type).mass;
  sugar.derivatise(derivative);
  return Fragmentor.getFragment(sugar, type).mass - normal_mass;
};

QUnit.test( 'Linkage specific sialic acid derivatisation carries into B ions not rooted at the sialic acid' , function( assert ) {
  assert.close(fragmentDelta(DERIV_EEA_SIALIC_ACID, 'b2a'), ETHYL_ESTER_DELTA, 1e-03, 'NeuAc(a2-6)Gal B ion carries the ethyl ester');
  assert.close(fragmentDelta(DERIV_EEA_SIALIC_ACID, 'b2b'), AMIDATION_DELTA, 1e-03, 'NeuAc(a2-3)Gal B ion carries the amidation');
});

QUnit.test( 'Linkage specific sialic acid derivatisation carries into Y ions that keep a sialic acid' , function( assert ) {
  // y6a keeps the a2-3 NeuAc (Man(a1-6) arm), y6b the a2-6 one (Man(a1-3) arm)
  assert.close(fragmentDelta(DERIV_EEA_SIALIC_ACID, 'y6a'), AMIDATION_DELTA, 1e-03, 'Y ion keeps the amidation only');
  assert.close(fragmentDelta(DERIV_EEA_SIALIC_ACID, 'y6b'), ETHYL_ESTER_DELTA, 1e-03, 'Y ion keeps the ethyl ester only');
});

QUnit.test( 'SSAP lactone and methyl ester give finite, derivatised fragment masses' , function( assert ) {
  assert.close(fragmentDelta(DERIV_SSAP_METHYL, 'b1a'), METHYL_ESTER_DELTA, 1e-03, 'a2-6 NeuAc B ion carries the methyl ester');
  assert.close(fragmentDelta(DERIV_SSAP_METHYL, 'b2a'), METHYL_ESTER_DELTA, 1e-03, 'NeuAc(a2-6)Gal B ion carries the methyl ester');
  assert.close(fragmentDelta(DERIV_SSAP_METHYL, 'b1b'), LACTONE_DELTA, 1e-03, 'a2-3 NeuAc B ion carries the lactone');
  assert.close(fragmentDelta(DERIV_SSAP_METHYL, 'b2b'), LACTONE_DELTA, 1e-03, 'NeuAc(a2-3)Gal B ion carries the lactone');
  assert.close(fragmentDelta(DERIV_SSAP_METHYL, 'y6a'), LACTONE_DELTA, 1e-03, 'Y ion keeps the lactone only');
  assert.close(fragmentDelta(DERIV_SSAP_METHYL, 'y6b'), METHYL_ESTER_DELTA, 1e-03, 'Y ion keeps the methyl ester only');
});

QUnit.test( 'Every fragment of an SSAP-derivatised glycan has a finite mass' , function( assert ) {
  let sugar = new IupacSugar();
  sugar.sequence = SIALYLATED;
  sugar.reducing_end = REDUCING_END_2AB;
  sugar.derivatise(DERIV_SSAP_METHYL);
  let bad = [];
  for (let frag of Fragmentor.fragment(sugar, 2)) {
    if (! Number.isFinite(frag.mass)) {
      bad.push(frag.type);
    }
  }
  assert.deepEqual(bad, [], 'No fragment mass is NaN');
});
