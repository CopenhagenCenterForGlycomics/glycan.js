/*global QUnit*/
import Sugar from '../../js/Sugar';
import { IO as Iupac } from '../../js/io/CondensedIupac';
import { compose } from '../../js/Compositor';
import * as Composite from '../../js/Composite';

class IupacSugar extends Iupac(Sugar) {}

QUnit.module('Motif matching', {});

// HIGHLIGHT holds an array of motifs — usually just one, but a residue
// shared between two overlapping chains (see below) carries more than one.
function names(residue) {
  return residue.getTag(Composite.HIGHLIGHT).map(m => m.name);
}

QUnit.test('Type 2 chain motif is matched and tagged', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const highlighted = composite.composition_for_tag(Composite.HIGHLIGHT);
  assert.ok(highlighted.length > 0, 'at least one residue highlighted');
  for (const r of highlighted) {
    assert.deepEqual(names(r), ['Type 2 chain']);
  }
});

QUnit.test('Polylactosamine wins over Type 2 chain by priority', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc(b1-3)Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const highlighted = composite.composition_for_tag(Composite.HIGHLIGHT);
  assert.ok(highlighted.length > 0);
  for (const r of highlighted) {
    assert.deepEqual(names(r), ['Polylactosamine']);
  }
});

QUnit.test('custom motif library overrides defaults', (assert) => {
  const customMotifs = [
    { name: 'My Motif', sequence: 'Gal(b1-4)GlcNAc', color: '#123456', priority: 50, repeats: false },
  ];
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar, motifs: customMotifs });

  const highlighted = composite.composition_for_tag(Composite.HIGHLIGHT);
  assert.ok(highlighted.length > 0);
  assert.deepEqual(names(highlighted[0]), ['My Motif']);
});

QUnit.test('first-match-wins: lower priority motif does not overwrite higher', (assert) => {
  // Polylactosamine (priority 30) should win over Type 2 chain (priority 10)
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc(b1-3)Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  for (const r of composite.composition_for_tag(Composite.HIGHLIGHT)) {
    assert.notOk(names(r).includes('Type 2 chain'));
  }
});

QUnit.test('overlapping chains sharing a branch point both tag it', (assert) => {
  // GlcNAc branches into a Type 1 (b1-3) and a Type 2 (b1-4) Gal — distinct
  // chains that share only the GlcNAc, which should carry both classifications.
  const composite = compose([
    { sequence: 'Gal(b1-3)[Gal(b1-4)]GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const root = composite.root;
  assert.equal(root.identifier, 'GlcNAc');
  assert.deepEqual(names(root).sort(), ['Type 1 chain', 'Type 2 chain']);

  const gals = root.children;
  assert.equal(gals.length, 2);
  for (const gal of gals) {
    const motifNames = names(gal);
    assert.equal(motifNames.length, 1, 'each Gal belongs to only its own chain');
    assert.ok(motifNames[0] === 'Type 1 chain' || motifNames[0] === 'Type 2 chain');
  }
});
