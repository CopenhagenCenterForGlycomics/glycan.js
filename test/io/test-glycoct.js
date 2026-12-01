/*global QUnit*/

import * as GlycoCT from '../../js/io/glycoct.js';
import Sugar from '../../js/Sugar.js';
import { IO as Iupac } from '../../js/io/CondensedIupac.js';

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


// G00051MO — Lewis X trisaccharide (GlcNAc + Fuc + Gal), no NeuAc
const G00051MO = `RES
1b:b-dglc-HEX-1:5
2s:n-acetyl
3b:a-lgal-HEX-1:5|6:d
4b:b-dgal-HEX-1:5
LIN
1:1d(2+1)2n
2:1o(3+1)3d
3:1o(4+1)4d
`;

// G17689DH — biantennary complex N-glycan with NeuAc and core Fuc
const G17689DH = `RES
1b:b-dglc-HEX-1:5
2s:n-acetyl
3b:b-dglc-HEX-1:5
4s:n-acetyl
5b:b-dman-HEX-1:5
6b:a-dman-HEX-1:5
7b:b-dglc-HEX-1:5
8s:n-acetyl
9b:b-dgal-HEX-1:5
10b:a-dgro-dgal-NON-2:6|1:a|2:keto|3:d
11s:n-acetyl
12b:a-dman-HEX-1:5
13b:b-dglc-HEX-1:5
14s:n-acetyl
15b:b-dgal-HEX-1:5
16b:a-dgro-dgal-NON-2:6|1:a|2:keto|3:d
17s:n-acetyl
18b:a-lgal-HEX-1:5|6:d
LIN
1:1d(2+1)2n
2:1o(4+1)3d
3:3d(2+1)4n
4:3o(4+1)5d
5:5o(3+1)6d
6:6o(2+1)7d
7:7d(2+1)8n
8:7o(4+1)9d
9:9o(3+2)10d
10:10d(5+1)11n
11:5o(6+1)12d
12:12o(2+1)13d
13:13d(2+1)14n
14:13o(4+1)15d
15:15o(3+2)16d
16:16d(5+1)17n
17:1o(6+1)18d
`;

QUnit.module('GlycoCT Builder / Writer', {});

QUnit.test('G00051MO produces correct Lewis X residues and linkages', function(assert) {
  const sugar = fromGlycoCT(G00051MO);
  const seq = sugar.sequence;
  assert.ok(seq.includes('Fuc(a1-3)[Gal(b1-4)]GlcNAc'),'Contains correct sequence');
  assert.ok(seq.includes('Gal(b1-4)'),   'Gal beta-1-4 linkage');
  assert.ok(seq.includes('Fuc(a1-3)'),   'Fuc alpha-1-3 linkage');
});

QUnit.test('G17689DH contains NeuAc', function(assert) {
  const sugar = fromGlycoCT(G17689DH);
  assert.ok(sugar.sequence.includes('NeuAc'), 'Sequence contains NeuAc');
});

QUnit.test('G17689DH contains Fuc', function(assert) {
  const sugar = fromGlycoCT(G17689DH);
  assert.ok(sugar.sequence.includes('Fuc'), 'Sequence contains Fuc');
});

QUnit.test('round-trip G00051MO: write then re-read gives identical sequence', function(assert) {
  const sugar1  = fromGlycoCT(G00051MO);
  const written = toGlycoCT(sugar1);
  const sugar2  = fromGlycoCT(written);
  assert.equal(sugar2.sequence, sugar1.sequence, 'Round-trip sequence matches');
});

QUnit.test('round-trip G17689DH (sialylated): write then re-read gives identical sequence', function(assert) {
  const sugar1  = fromGlycoCT(G17689DH);
  const written = toGlycoCT(sugar1);
  const sugar2  = fromGlycoCT(written);
  assert.equal(sugar2.sequence, sugar1.sequence, 'Round-trip sialylated sequence matches');
});

QUnit.test('unknown descriptor throws', function(assert) {
  const bad = `RES\n1b:z-dunknown-HEX-1:5\nLIN\n`;
  assert.throws(() => fromGlycoCT(bad), /Unknown descriptor/, 'Unknown descriptor throws');
});

QUnit.test('multi-block GlycoCT uses first block', function(assert) {
  const multi = G00051MO + '\n\n' + G17689DH;
  const sugar = fromGlycoCT(multi);
  const seq = sugar.sequence;
  // First block is G00051MO (Lewis X), second is G17689DH (sialylated)
  assert.ok(seq.includes('Gal(b1-4)') && seq.includes('Fuc(a1-3)') && !seq.includes('NeuAc'),
    'First block (Lewis X) parsed, not sialylated glycan');
});

const LACNAC = (galAnomer, link) => `RES
1b:b-dglc-HEX-1:5
2s:n-acetyl
3b:${galAnomer}-dgal-HEX-1:5
LIN
1:1d(2+1)2n
2:1o(${link}+1)3d`;

QUnit.test('an unknown anomer (x) reads as u and writes back as x', function(assert) {
  const sugar = fromGlycoCT(LACNAC('x', '4'));
  assert.equal(sugar.sequence, 'Gal(u1-4)GlcNAc', 'x anomer read as u');
  assert.ok(toGlycoCT(sugar).includes('x-dgal-HEX-1:5'), 'u anomer written as x');
});

QUnit.test('an unknown position (-1) reads as unknown', function(assert) {
  assert.equal(fromGlycoCT(LACNAC('b', '-1')).sequence, 'Gal(b1-?)GlcNAc');
});

QUnit.test('an unknown ring reads as the pyranose', function(assert) {
  const lactose = ring => `RES
1b:x-dglc-HEX-${ring}
2b:b-dgal-HEX-1:5
LIN
1:1o(4+1)2d`;
  assert.equal(fromGlycoCT(lactose('x:x')).sequence, 'Gal(b1-4)Glc', 'x:x');
  assert.equal(fromGlycoCT(lactose('1:x')).sequence, 'Gal(b1-4)Glc', '1:x');
  const sialyl = fromGlycoCT(`RES
1b:x-dgal-HEX-x:x
2b:a-dgro-dgal-NON-x:x|1:a|2:keto|3:d
3s:n-acetyl
LIN
1:1o(3+2)2d
2:2d(5+1)3n`);
  assert.equal(sialyl.sequence, 'NeuAc(a2-3)Gal', 'ketose x:x reads as 2:6');
  assert.throws(() => fromGlycoCT(lactose('x:x').replace('dglc-', '')), /Unknown descriptor/, 'no stereo still refused');
});

QUnit.test('unknown positions are written as -1', function(assert) {
  const sugar = fromGlycoCT(LACNAC('b', '-1').replace('(-1+1)', '(-1+-1)'));
  assert.equal(sugar.sequence, 'Gal(b?-?)GlcNAc');
  const written = toGlycoCT(sugar);
  assert.ok(written.includes('o(-1+-1)'), 'both positions unknown, not 0 or the default 1');
  assert.equal(fromGlycoCT(written).sequence, 'Gal(b?-?)GlcNAc', 'round-trips');
});

QUnit.test('alternative positions throw instead of dropping the residue', function(assert) {
  assert.throws(() => fromGlycoCT(LACNAC('b', '3|4')), /Unsupported linkage/);
});

QUnit.test('sections other than RES and LIN throw', function(assert) {
  const withRep = `RES
1b:b-dglc-HEX-1:5
2r:r1
LIN
1:1o(4+1)2n
REP
REP1:3o(4+1)3d=-1--1
RES
3b:b-dgal-HEX-1:5`;
  assert.throws(() => fromGlycoCT(withRep), /Unsupported (section|residue)/);
  const withUnd = `${LACNAC('b', '4')}
UND
UND1:100.0:100.0
ParentIDs:1|3
SubtreeLinkageID1:o(-1+1)d
RES
4b:a-lgal-HEX-1:5|6:d`;
  assert.throws(() => fromGlycoCT(withUnd), /Unsupported section "UND"/);
});

QUnit.module('GlycoCT mixed with other formats', {});

QUnit.test('IUPAC in, GlycoCT out', function(assert) {
  class IupacToGlycoCT extends GlycoCT.Writer(IupacSugar) {}
  const sugar = new IupacToGlycoCT();
  sugar.sequence = 'Gal(b1-4)GlcNAc';
  assert.ok(sugar.sequence.startsWith('RES\n1b:x-dglc-HEX-1:5\n'), 'writes GlycoCT, the reducing end with no anomer as x');
  assert.equal(fromGlycoCT(sugar.sequence).sequence, 'Gal(b1-4)GlcNAc', 'which reads back');
});

QUnit.test('GlycoCT round-trip with GlycoCT.IO', function(assert) {
  class GlycoCTOnly extends GlycoCT.IO(Sugar) {}
  const sugar = new GlycoCTOnly();
  sugar.sequence = LACNAC('b', '4');
  assert.equal(fromGlycoCT(sugar.sequence).sequence, 'Gal(b1-4)GlcNAc');
});

QUnit.test('mixing in a format leaves the class it extends unchanged', function(assert) {
  class Before extends Iupac(Sugar) {}
  class Mixed extends GlycoCT.Builder(Before) {}
  const plain = new Before();
  plain.sequence = 'Gal(b1-4)GlcNAc';
  assert.equal(plain.sequence, 'Gal(b1-4)GlcNAc', 'Before still reads IUPAC');
  const mixed = new Mixed();
  mixed.sequence = LACNAC('b', '4');
  assert.equal(mixed.sequence, 'Gal(b1-4)GlcNAc', 'Mixed reads GlycoCT, writes IUPAC');
  class Writes extends GlycoCT.Writer(Sugar) {}
  assert.notOk(Object.getOwnPropertyDescriptor(Sugar.prototype, 'sequence'), 'Sugar itself gets no sequence');
  assert.ok(Writes);
});

QUnit.test('the reducing-end anomer survives a GlycoCT round-trip', function(assert) {
  const sugar = fromGlycoCT(LACNAC('b', '4').replace('1b:b-dglc', '1b:x-dglc'));
  assert.ok(toGlycoCT(sugar).startsWith('RES\n1b:x-dglc-HEX-1:5'), 'x root written as x, not the table default b');
});
