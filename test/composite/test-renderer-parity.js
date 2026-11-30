/*global QUnit*/
import Sugar from '../../js/Sugar';
import { IO as Iupac } from '../../js/io/CondensedIupac';
import SugarAwareLayout from '../../js/SugarAwareLayout';
import { compose } from '../../js/Compositor';
import { CompositeMixin, SVGCompositeRenderer } from '../../js/CompositeRenderer';
import SVGRenderer from '../../js/SVGRenderer';
import Renderer from '../../js/Renderer';

class IupacSugar extends Iupac(Sugar) {}

// Instrument a renderer class to record abstract primitive calls.
function recordingMixin(BaseClass) {
  return class extends BaseClass {
    constructor(...args) {
      super(...args);
      this.primitiveCalls = [];
    }
    renderArc(container, position, opts) {
      this.primitiveCalls.push({ method: 'renderArc', fillFraction: opts.fillFraction, direction: opts.direction, species: opts.species });
      super.renderArc(container, position, opts);
    }
    renderArcThickness(container, position, opts) {
      this.primitiveCalls.push({ method: 'renderArcThickness', fillFraction: opts.fillFraction, direction: opts.direction, species: opts.species });
      super.renderArcThickness(container, position, opts);
    }
    renderWedge(container, position, opts) {
      this.primitiveCalls.push({ method: 'renderWedge', fillFraction: opts.fillFraction, direction: opts.direction });
      super.renderWedge(container, position, opts);
    }
    renderHighlightBackground(container, positions, opts) {
      this.primitiveCalls.push({ method: 'renderHighlightBackground', motifName: opts.motifName, positions });
      super.renderHighlightBackground(container, positions, opts);
    }
    renderResidueBadge(container, position, text, corner, opts) {
      this.primitiveCalls.push({ method: 'renderResidueBadge', kind: opts.kind, text });
      super.renderResidueBadge(container, position, text, corner, opts);
    }
    setResidueFill(icon, fillSpec) {
      this.primitiveCalls.push({ method: 'setResidueFill', type: fillSpec.type });
      super.setResidueFill(icon, fillSpec);
    }
  };
}

const RecordingSVGRenderer = recordingMixin(SVGCompositeRenderer);

QUnit.module('Renderer parity — abstract primitive calls', {});

QUnit.test('SVGCompositeRenderer calls setResidueFill for each non-suppressed residue', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout);
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const fillCalls = renderer.primitiveCalls.filter(c => c.method === 'setResidueFill');
    assert.ok(fillCalls.length >= 2, `setResidueFill called for each residue (${fillCalls.length})`);
    for (const call of fillCalls) {
      assert.ok(call.type, 'fill type is set');
    }
  });
});

QUnit.test('collapsed NeuAc triggers renderArcThickness, not setResidueFill', (assert) => {
  const composite = compose([
    { sequence: 'NeuAc(a2-3)Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout, {
    sialylation: 'collapsed',
  });
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const arcCalls  = renderer.primitiveCalls.filter(c => c.method === 'renderArcThickness');
    const fillCalls = renderer.primitiveCalls.filter(c => c.method === 'setResidueFill');
    assert.ok(arcCalls.length >= 1, 'arc rendered for NeuAc');
    // NeuAc itself is suppressed — fill should not be called for it
    const neuacFill = fillCalls.filter(c => c.type === 'desaturated');
    // Gal and GlcNAc get desaturated fill; NeuAc is suppressed
    assert.equal(neuacFill.length, 2, 'fill called for Gal and GlcNAc only');
  });
});

QUnit.test('explicit sialylation: no arc, NeuAc gets fill', (assert) => {
  const composite = compose([
    { sequence: 'NeuAc(a2-3)Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout, {
    sialylation: 'explicit',
  });
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const arcCalls  = renderer.primitiveCalls.filter(c => c.method === 'renderArcThickness');
    const fillCalls = renderer.primitiveCalls.filter(c => c.method === 'setResidueFill');
    assert.equal(arcCalls.length, 0, 'no arc in explicit mode');
    assert.ok(fillCalls.length >= 3, 'fill called for all 3 residues');
  });
});

QUnit.test('collapsed Fuc triggers renderWedge, not renderArcThickness', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)[Fuc(a1-3)]GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout, {
    fucosylation: 'collapsed',
  });
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const wedgeCalls = renderer.primitiveCalls.filter(c => c.method === 'renderWedge');
    const arcCalls   = renderer.primitiveCalls.filter(c => c.method === 'renderArcThickness');
    assert.ok(wedgeCalls.length >= 1, 'wedge rendered for Fuc');
    assert.equal(wedgeCalls[0].direction, 'left', 'Fuc(a1-3) wedge points left');
    assert.equal(arcCalls.length, 0, 'fucosylation does not use the sialylation arc primitive');
  });
});

QUnit.test('arc and wedge expose a <title> tooltip with the fill percentage', (assert) => {
  const composite = compose([
    { sequence: 'NeuAc(a2-3)Gal(b1-4)[Fuc(a1-3)]GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new SVGCompositeRenderer(el, SugarAwareLayout);
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const arcTitle   = el.querySelector('[part~="arc"] title');
    const wedgeTitle = el.querySelector('[part~="wedge"] title');
    assert.ok(arcTitle, 'arc has a tooltip');
    assert.ok(/100% filled/.test(arcTitle.textContent), `arc tooltip reports the percentage (${arcTitle.textContent})`);
    assert.ok(wedgeTitle, 'wedge has a tooltip');
    assert.ok(/100% filled/.test(wedgeTitle.textContent), `wedge tooltip reports the percentage (${wedgeTitle.textContent})`);

    // setupContainer() (SVGRenderer.js) sets pointer-events="none" on the whole
    // sugar group by default — tooltip-bearing elements must opt back in, or
    // hover (native title and our own pointer-event tooltip) never fires at all.
    assert.equal(arcTitle.parentElement.style.pointerEvents, 'auto', 'arc re-enables pointer-events');
    assert.equal(wedgeTitle.parentElement.style.pointerEvents, 'auto', 'wedge re-enables pointer-events');
  });
});

QUnit.test('motif highlight triggers renderHighlightBackground', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout);
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const bgCalls = renderer.primitiveCalls.filter(c => c.method === 'renderHighlightBackground');
    assert.ok(bgCalls.length >= 1, 'highlight background rendered for Type 2 chain');
    assert.equal(bgCalls[0].motifName, 'Type 2 chain');
  });
});

QUnit.test('overlapping chains at a branch point split, not blend, at the shared residue', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-3)[Gal(b1-4)]GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout);
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const bgCalls = renderer.primitiveCalls.filter(c => c.method === 'renderHighlightBackground');
    const type1 = bgCalls.find(c => c.motifName === 'Type 1 chain');
    const type2 = bgCalls.find(c => c.motifName === 'Type 2 chain');
    assert.ok(type1 && type2, 'both chains get their own highlight call');

    // Each chain draws a single rect hugging just its own two residues (not
    // one box spanning the whole structure) — the shared GlcNAc contributes
    // only its own half to each.
    assert.equal(type1.positions.length, 1);
    assert.equal(type2.positions.length, 1);

    const [r1] = type1.positions, [r2] = type2.positions;
    const overlapX = Math.min(r1.x + r1.width, r2.x + r2.width) - Math.max(r1.x, r2.x);
    const padding = 2 * 4; // motifPadding on each side of the split seam
    assert.ok(overlapX <= padding + 1, `rects only touch at the padded seam, not across the whole shared residue (overlap ${overlapX})`);
  });
});

QUnit.test('branch label triggers renderResidueBadge with kind=branch-label', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-3)GlcNAc', weight: 1 },
    { sequence: 'Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout);
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const badgeCalls = renderer.primitiveCalls.filter(c => c.method === 'renderResidueBadge' && c.kind === 'branch-label');
    assert.ok(badgeCalls.length >= 2, 'badge rendered for each branch-labelled residue');
  });
});

QUnit.test('differential mode: setResidueFill called with diverging type', (assert) => {
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc',
      weights: { ctrl: 10, treated: 1 },
      stats:   { log2fc: -2, pvalue: 0.001 } },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new RecordingSVGRenderer(el, SugarAwareLayout, {
    mode: 'differential',
    conditions: ['ctrl', 'treated'],
  });
  renderer.addSugar(composite);
  return renderer.refresh().then(() => {
    const divergingFills = renderer.primitiveCalls.filter(
      c => c.method === 'setResidueFill' && c.type === 'diverging'
    );
    assert.ok(divergingFills.length >= 1, 'diverging fill called in differential mode');
  });
});
