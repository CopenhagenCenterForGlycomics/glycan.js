/*global QUnit*/

import Sugar from '../../js/Sugar';
import {IO as Iupac} from '../../js/CondensedIupac';

class IupacSugar extends Iupac(Sugar) {}

QUnit.module('Test that we can get the location of residues from a sugar', {
});

QUnit.test( 'Reads out locations on a simple sugar for individual monosaccharides' , function( assert ) {
  var sugar = new IupacSugar();
  sugar.sequence = 'Gal(b1-3)GlcNAc';
  let locations = sugar.composition().map( res => [ res.identifier, sugar.location_for_monosaccharide(res) ] );
  assert.deepEqual(locations,[ ['GlcNAc','y1a'],['Gal','y2a'] ]);
});


QUnit.test( 'Reads out locations on a simple sugar for individual monosaccharides' , function( assert ) {
  var sugar = new IupacSugar();
  sugar.sequence = 'Gal(b1-2)[Glc(b1-3)]GlcNAc';
  let locations = sugar.composition().map( res => [ res.identifier, sugar.location_for_monosaccharide(res) ] );
  assert.deepEqual(locations,[ ['GlcNAc','y1a'],['Gal','y2a'],['Glc','y2b'] ]);
});

QUnit.test( 'Reads out locations on a simple sugar for individual monosaccharides with ambiguity' , function( assert ) {
  var sugar = new IupacSugar();
  sugar.sequence = 'Gal(b1-?)[Glc(b1-?)]GlcNAc';
  let locations = sugar.composition().map( res => [ res.identifier, sugar.location_for_monosaccharide(res) ] );
  assert.deepEqual(locations,[ ['GlcNAc','y1a'],['Gal','y2a'],['Glc','y2b'] ]);
});

QUnit.test( 'Reads out locations on a simple sugar for individual monosaccharides with repeated linkages' , function( assert ) {
  var sugar = new IupacSugar();
  sugar.sequence = 'Gal(b1-2)[Glc(b1-2)]GlcNAc';
  let locations = sugar.composition().map( res => [ res.identifier, sugar.location_for_monosaccharide(res) ] );
  assert.deepEqual(locations,[ ['GlcNAc','y1a'],['Gal','y2a'],['Glc','y2b'] ]);
});

QUnit.test( 'A frozen sugar gives every residue the same location as before', function( assert ) {
  // freeze() works every location out once; drawing asks for them all.
  const sugar = new IupacSugar();
  sugar.sequence = 'NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[Gal(b1-4)GlcNAc(b1-2)[Gal(b1-4)GlcNAc(b1-6)]Man(a1-6)]Man(b1-4)GlcNAc(b1-4)[Fuc(a1-6)]GlcNAc';
  const before = sugar.composition().map(res => sugar.location_for_monosaccharide(res));
  sugar.freeze();
  const after = sugar.composition().map(res => sugar.location_for_monosaccharide(res));
  assert.deepEqual(after, before);
  assert.equal(new Set(after).size, after.length, 'each location is its own');
});
