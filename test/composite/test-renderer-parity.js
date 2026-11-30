/*global QUnit*/
import Sugar from '../../js/Sugar';
import { IO as Iupac } from '../../js/io/CondensedIupac';
import SugarAwareLayout from '../../js/SugarAwareLayout';
import { compose } from '../../js/Compositor';
import { CompositeMixin, SVGCompositeRenderer } from '../../js/CompositeRenderer';
import SVGRenderer from '../../js/SVGRenderer';
import Renderer from '../../js/Renderer';
import { segmentIntersection } from '../../js/PolygonUnion';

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
  return Promise.resolve(renderer.constructor.SYMBOLS)
    .then(() => renderer.appendSymbols())
    .then(() => renderer.refresh())
    .then(() => {
      const bgCalls = renderer.primitiveCalls.filter(c => c.method === 'renderHighlightBackground');
      const type1 = bgCalls.find(c => c.motifName === 'Type 1 chain');
      const type2 = bgCalls.find(c => c.motifName === 'Type 2 chain');
      assert.ok(type1 && type2, 'both chains get their own highlight call');

      // Each chain draws: a neck, the shared GlcNAc's own icon shape (its
      // real square outline, clipped to its half), and its own Gal's icon
      // shape (a circle, unclipped) — not one box spanning the whole
      // structure. Both the square (from sugars.svg's <rect>) and any
      // non-circle icon (diamond/triangle/etc.) reduce to 'polygon' + points
      // — only a residue with no resolvable icon falls back to a plain box.
      assert.equal(type1.positions.length, 3);
      assert.equal(type2.positions.length, 3);

      const glcnac1 = type1.positions.find(i => i.kind === 'polygon');
      const glcnac2 = type2.positions.find(i => i.kind === 'polygon');
      const gal1 = type1.positions.find(i => i.kind === 'circle');
      const gal2 = type2.positions.find(i => i.kind === 'circle');
      assert.ok(glcnac1 && glcnac2, 'GlcNAc (HexNAc) hugs its real square outline');
      assert.ok(gal1 && gal2, 'each Gal (hexose) hugs as a circle, unclipped');
      assert.ok(glcnac1.clip && glcnac2.clip, 'the shared GlcNAc is clipped under both motifs');
      assert.notOk(gal1.clip || gal2.clip, 'the exclusive Gal residues are not clipped');

      // The two halves of the shared GlcNAc should meet exactly (its clip
      // regions), not overlap across the whole residue.
      const c1 = glcnac1.clip, c2 = glcnac2.clip;
      const overlapX = Math.min(c1.x + c1.width, c2.x + c2.width) - Math.max(c1.x, c2.x);
      const overlapY = Math.min(c1.y + c1.height, c2.y + c2.height) - Math.max(c1.y, c2.y);
      assert.ok(overlapX <= 0 || overlapY <= 0, `clip halves meet, don't overlap (overlapX ${overlapX}, overlapY ${overlapY})`);
    });
});

// Flattens a `d` built only from M/L/A/Z (everything renderHighlightBackground
// ever emits) into a point list, approximating each arc with a few samples —
// just enough to compute a signed area (shoelace) and check its sign.
function flattenSubpath(d) {
  const points = [];
  const re = /([MLAZ])\s*([^MLAZ]*)/g;
  let m, cur = null;
  while ((m = re.exec(d))) {
    const [, cmd, argStr] = m;
    const nums = (argStr.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    if (cmd === 'M' || cmd === 'L') {
      cur = [nums[0], nums[1]];
      points.push(cur);
    } else if (cmd === 'A') {
      const [rx, , , , sweep, ex, ey] = nums;
      const [sx, sy] = cur;
      const cx = (sx + ex) / 2, cy = (sy + ey) / 2; // diametrically-opposite endpoints only (our case)
      const a0 = Math.atan2(sy - cy, sx - cx);
      const delta = sweep === 1 ? Math.PI : -Math.PI;
      for (let i = 1; i <= 8; i++) {
        const a = a0 + delta * (i / 8);
        points.push([cx + rx * Math.cos(a), cy + rx * Math.sin(a)]);
      }
      cur = [ex, ey];
    }
  }
  return points;
}
function shoelace(points) {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % points.length];
    s += x1 * y2 - x2 * y1;
  }
  return s;
}

function isSimplePolygon(points) {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a1 = points[i], a2 = points[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i || (j + 1) % n === i) continue; // adjacent edges share a vertex, not a crossing
      if (segmentIntersection(a1, a2, points[j], points[(j + 1) % n])) return false;
    }
  }
  return true;
}

QUnit.test('overlapping shapes merge into one true union outline, no internal edges', (assert) => {
  // Regression for a real bug: circleSubpath/capsuleSubpath wound opposite to
  // polygonSubpath, so with the default nonzero fill rule, wherever the neck
  // overlapped a residue's shape the winding numbers cancelled to zero — a
  // visible hole right where they should have blended seamlessly. Fixed the
  // winding, then went further: PolygonUnion.js computes the true geometric
  // union, so the rendered highlight is a single outline with no leftover
  // internal edges at all (visible if you stroke it), not just a
  // hole-free *fill*.
  const composite = compose([
    { sequence: 'Gal(b1-4)GlcNAc', weight: 1 },
  ], { SugarClass: IupacSugar });

  const el = document.createElement('div');
  const renderer = new SVGCompositeRenderer(el, SugarAwareLayout);
  renderer.addSugar(composite);
  return Promise.resolve(renderer.constructor.SYMBOLS)
    .then(() => renderer.appendSymbols())
    .then(() => renderer.refresh())
    .then(() => {
      const path = el.querySelector('[part~="highlight"] path');
      assert.ok(path, 'a merged highlight path was rendered');
      const d = path.getAttribute('d');

      const subpaths = d.match(/M[^M]*Z/g);
      assert.equal(subpaths && subpaths.length, 1, `circle (Gal), square (GlcNAc) and neck merge into exactly one outline (got ${subpaths && subpaths.length})`);

      const points = flattenSubpath(subpaths[0]);
      assert.ok(points.length >= 3, 'the outline has real geometry');
      assert.ok(isSimplePolygon(points), 'the merged outline is a simple polygon (no self-intersections left over from the original subpath edges)');
      // A bowtie/self-crossing mistake in the walk would tend to produce a
      // much smaller (partially cancelling) signed area than the true union.
      const area = Math.abs(shoelace(points)) / 2;
      assert.ok(area > 10000, `merged area is plausible for a two-residue chain plus neck, not a collapsed/cancelled shape (got ${area.toFixed(0)})`);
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
