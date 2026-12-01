/*global QUnit*/
import Sugar from '../../js/Sugar';
import { IO as Iupac } from '../../js/io/CondensedIupac';
import Compositor, { compose, composeAsync } from '../../js/Compositor';
import * as Composite from '../../js/Composite';

class IupacSugar extends Iupac(Sugar) {}

QUnit.module('Compositor — tag accumulation', {});

QUnit.test('COUNT and WEIGHT sum correctly across structures', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc',            weight: 5 },
    { sequence: 'NeuAc(a2-3)Gal(b1-4)GlcNAc', weight: 7 },
    { sequence: 'Gal(b1-4)GlcNAc',            weight: 2 },
  ], { SugarClass: IupacSugar });

  const root = composite.root;
  assert.equal(root.identifier, 'GlcNAc');
  assert.equal(root.getTag(Composite.COUNT), 3);
  assert.equal(root.getTag(Composite.WEIGHT).default, 14);
  assert.closeTo(root.getTag(Composite.SATURATION).default, 1.0, 1e-9);

  const gal = root.children.find(c => c.identifier === 'Gal');
  assert.ok(gal, 'Gal present');
  assert.equal(gal.getTag(Composite.COUNT), 3);
  assert.equal(gal.getTag(Composite.WEIGHT).default, 14);

  const neuac = gal && gal.children.find(c => c.identifier === 'NeuAc');
  assert.ok(neuac, 'NeuAc present');
  assert.equal(neuac.getTag(Composite.COUNT), 1);
  assert.equal(neuac.getTag(Composite.WEIGHT).default, 7);
  assert.closeTo(neuac.getTag(Composite.SATURATION).default, 7 / 14, 1e-9);
});

QUnit.assert.closeTo = function(actual, expected, delta, message) {
  const ok = Math.abs(actual - expected) <= delta;
  this.pushResult({ result: ok, actual, expected: `${expected} ± ${delta}`, message });
};

QUnit.test('SOURCES tracks which input indices contributed', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weight: 1 },
    { sequence: 'Gal(b1-3)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const root = composite.root;
  assert.deepEqual([...root.getTag(Composite.SOURCES)].sort(), [0, 1]);

  const gals = root.children.filter(c => c.identifier === 'Gal');
  assert.equal(gals.length, 2);
  for (const g of gals) {
    assert.equal(g.getTag(Composite.SOURCES).size, 1);
  }
});

QUnit.test('single-input build produces COUNT=1, SATURATION=1', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weight: 10 },
  ], { SugarClass: IupacSugar });

  for (const res of composite.composition()) {
    assert.equal(res.getTag(Composite.COUNT), 1);
    assert.closeTo(res.getTag(Composite.SATURATION).default, 1.0, 1e-9);
  }
});

QUnit.test('zero-input build returns empty composite', (assert) => {
  const compositor = new Compositor({ SugarClass: IupacSugar });
  const composite = compositor.build();
  assert.notOk(composite.root);
  assert.equal(composite.composition().length, 0);
});

QUnit.test('add() throws on missing weight', (assert) => {
  const compositor = new Compositor({ SugarClass: IupacSugar });
  const sugar = new IupacSugar(); sugar.sequence = 'Gal(b1-4)GlcNAc';
  assert.throws(() => compositor.add(sugar, {}), /weight/);
});

QUnit.test('add() throws on incompatible root', (assert) => {
  const compositor = new Compositor({ SugarClass: IupacSugar });
  const a = new IupacSugar(); a.sequence = 'Gal(b1-4)GlcNAc';
  const b = new IupacSugar(); b.sequence = 'Glc';
  compositor.add(a, { weight: 1 });
  assert.throws(() => compositor.add(b, { weight: 1 }), /root/);
});

QUnit.test('inputs are not mutated by compose', (assert) => {
  const a = new IupacSugar(); a.sequence = 'Gal(b1-4)GlcNAc';
  const b = new IupacSugar(); b.sequence = 'NeuAc(a2-3)Gal(b1-4)GlcNAc';
  a.freeze(); b.freeze();

  const origA = a.sequence;
  const origB = b.sequence;

  new Compositor({ SugarClass: IupacSugar })
    .add(a, { weight: 1 })
    .add(b, { weight: 1 })
    .build();

  assert.equal(a.sequence, origA);
  assert.equal(b.sequence, origB);
});

QUnit.test('multi-condition weights are tracked per condition', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weights: { ctrl: 10, treated: 2 } },
    { sequence: 'Gal(b1-4)GlcNAc', weights: { ctrl:  5, treated: 8 } },
  ], { SugarClass: IupacSugar });

  const root = composite.root;
  const w = root.getTag(Composite.WEIGHT);
  assert.equal(w.ctrl, 15);
  assert.equal(w.treated, 10);

  const s = root.getTag(Composite.SATURATION);
  assert.closeTo(s.ctrl,    1.0, 1e-9);
  assert.closeTo(s.treated, 1.0, 1e-9);
});

QUnit.test('composeAsync gives what compose gives, reporting progress, and can be cancelled', async (assert) => {
  const structures = [
    'Man(a1-3)[Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc',
    'Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[Gal(b1-4)GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)[Fuc(a1-6)]GlcNAc',
    'NeuAc(a2-3)Gal(b1-4)GlcNAc(b1-2)Man(a1-3)[Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc',
    'GlcNAc(b1-2)Man(a1-3)[GlcNAc(b1-4)][GlcNAc(b1-2)Man(a1-6)]Man(b1-4)GlcNAc(b1-4)GlcNAc',
  ].map((sequence, i) => ({ sequence, weight: i + 1 }));
  const signature = c => [...c.breadth_first_traversal()]
    .map(r => `${r.identifier}(${r.anomer}${r.parent ? r.parent.linkageOf(r) : ''})${r.getTag(Composite.BRANCH) || ''}:${r.getTag(Composite.COUNT)}`).join(' ');

  const progress = [];
  // sliceMs -1: yield after every step, so every step is reported.
  const composite = await composeAsync(structures, { SugarClass: IupacSugar, sliceMs: -1, onProgress: p => progress.push(p) });
  assert.equal(signature(composite), signature(compose(structures, { SugarClass: IupacSugar })), 'same composite');
  assert.deepEqual([...new Set(progress.map(p => p.phase))], ['parse', 'merge', 'finish'], 'phases in order');
  const merges = progress.filter(p => p.phase === 'merge');
  assert.deepEqual(merges.at(-1), { phase: 'merge', step: 4, total: 4 }, 'merging ends at every structure');

  let calls = 0;
  const cancelled = await composeAsync(structures, { SugarClass: IupacSugar, sliceMs: -1, cancelled: () => ++calls > 2 });
  assert.strictEqual(cancelled, null, 'a cancelled compose resolves to null');
});
