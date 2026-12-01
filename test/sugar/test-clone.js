/*global QUnit*/

import Sugar from '../../js/Sugar';
import {IO as Iupac} from '../../js/CondensedIupac';

class IupacSugar extends Iupac(Sugar) {}

QUnit.module('Test that we can clone sugars', {
});

QUnit.test( 'Cloning a Sugar' , function( assert ) {
  var sugar = new IupacSugar();
  sugar.sequence = 'Gal(b1-3)GlcNAc';
  assert.ok(sugar.clone().sequence == sugar.sequence,'Clones simple disaccharide');
});

QUnit.test( 'A clone keeps branch order and unknown positions, and linkageOf reads them' , function( assert ) {
  // clone() balances each residue once, after all are added; linkageOf looks
  // the position up directly. Both must give what they gave before.
  const sequences = [
    'Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[Gal(b1-4)GlcNAc(b1-2)[Gal(b1-4)GlcNAc(b1-6)]Man(a1-6)]Man(b1-4)GlcNAc(b1-4)[Fuc(a1-6)]GlcNAc',
    'Man(a1-?)[Man(a1-?)]Man(a1-?)[Man(a1-?)]Man(b1-4)GlcNAc(b1-4)GlcNAc',
    'NeuAc(a2-3)Gal(b1-3)[NeuAc(a2-6)]GalNAc',
  ];
  for (const sequence of sequences) {
    const sugar = new IupacSugar();
    sugar.sequence = sequence;
    assert.equal(sugar.clone().sequence, sugar.sequence, sequence);
  }
  const sugar = new IupacSugar();
  sugar.sequence = 'Man(a1-?)[Man(a1-3)]Man';
  const [unknown, known] = [...sugar.root.children].sort((a, b) => sugar.root.linkageOf(a) - sugar.root.linkageOf(b));
  assert.equal(sugar.root.linkageOf(unknown), 0, 'an unknown position reads as 0');
  assert.equal(sugar.root.linkageOf(known), 3);
  assert.equal(unknown.linkageOf(known), undefined, 'not a child: undefined');
});
