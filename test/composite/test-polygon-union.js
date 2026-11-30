/*global QUnit*/
import { circleToPolygon, pointInPolygon, signedArea, segmentIntersection, unionTwo, unionAll } from '../../js/PolygonUnion';

QUnit.module('PolygonUnion', {});

// A result polygon is "simple" (no internal edges left over from a bad
// union) when no two non-adjacent edges cross each other.
function isSimple(poly) {
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a1 = poly[i], a2 = poly[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i || (j + 1) % n === i) continue; // adjacent edges share a vertex, not a crossing
      const b1 = poly[j], b2 = poly[(j + 1) % n];
      if (segmentIntersection(a1, a2, b1, b2)) return false;
    }
  }
  return true;
}

function square(x, y, size) {
  return [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
}

QUnit.test('pointInPolygon: basic square', (assert) => {
  const sq = square(0, 0, 10);
  assert.ok(pointInPolygon([5, 5], sq), 'centre is inside');
  assert.notOk(pointInPolygon([20, 20], sq), 'far point is outside');
  assert.notOk(pointInPolygon([-1, 5], sq), 'just outside the left edge');
});

QUnit.test('unionTwo: disjoint squares merge to nothing (null)', (assert) => {
  const result = unionTwo(square(0, 0, 10), square(100, 100, 10));
  assert.equal(result, null, 'disjoint shapes cannot become one polygon');
});

QUnit.test('unionTwo: one fully inside the other returns the outer one', (assert) => {
  const outer = square(0, 0, 10);
  const inner = square(3, 3, 2);
  assert.deepEqual(unionTwo(outer, inner), outer);
  assert.deepEqual(unionTwo(inner, outer), outer);
});

QUnit.test('unionTwo: two overlapping squares produce one simple, correctly-sized outline', (assert) => {
  const A = square(0, 0, 10);   // area 100
  const B = square(5, 5, 10);   // area 100, overlapping A in [5,10]x[5,10] (area 25)
  const result = unionTwo(A, B);
  assert.ok(result, 'squares that overlap merge into one polygon');
  assert.ok(isSimple(result), 'the merged outline has no leftover internal edges');

  const area = Math.abs(signedArea(result));
  assert.ok(Math.abs(area - 175) < 1e-6, `area is A + B - overlap = 100+100-25 = 175 (got ${area})`);

  // Every corner of A and B not inside the other should survive as a vertex
  // of the union's own boundary, and the union should contain both squares.
  for (const p of [[2, 2], [8, 8], [7, 7], [12, 12]]) {
    assert.ok(pointInPolygon(p, result), `(${p}) inside A or B is inside the union`);
  }
  assert.notOk(pointInPolygon([-1, -1], result), 'outside both squares is outside the union');
});

QUnit.test('unionTwo: a flattened circle merged with an overlapping rectangle', (assert) => {
  const circle = circleToPolygon(0, 0, 10, 48);
  // A "neck" rectangle centred on x=0, spanning y=-5..15 — overlaps the
  // circle's upper half and extends well past it, like a residue's neck.
  const neck = [[-2, -5], [2, -5], [2, 15], [-2, 15]];
  const result = unionTwo(circle, neck);
  assert.ok(result, 'circle and neck overlap and merge');
  assert.ok(isSimple(result), 'merged circle+neck outline has no internal edges');

  // Points deep inside the circle, and points along the neck above the circle, are inside the union.
  assert.ok(pointInPolygon([0, 0], result), 'circle centre is inside the union');
  assert.ok(pointInPolygon([0, 12], result), 'tip of the neck is inside the union');
  assert.ok(pointInPolygon([9, 0], result), 'near the circle edge (inside) is inside the union');
  assert.notOk(pointInPolygon([0, -11], result), 'just past the circle, opposite the neck, is outside');
  assert.notOk(pointInPolygon([20, 20], result), 'far away is outside');
});

QUnit.test('unionAll: a three-piece chain (shape-neck-shape) folds into one polygon', (assert) => {
  const shapeA = square(0, 0, 10);        // [0,10]x[0,10]
  const neck   = [[4, 8], [6, 8], [6, 22], [4, 22]]; // bridges A's top edge to shapeB
  const shapeB = square(0, 20, 10);       // [0,10]x[20,30]
  const pieces = unionAll([shapeA, neck, shapeB]);
  assert.equal(pieces.length, 1, 'the whole chain merges into exactly one polygon');
  assert.ok(isSimple(pieces[0]), 'the fully-merged chain outline has no internal edges');
  assert.ok(pointInPolygon([5, 5], pieces[0]), 'inside shapeA');
  assert.ok(pointInPolygon([5, 25], pieces[0]), 'inside shapeB');
  assert.ok(pointInPolygon([5, 15], pieces[0]), 'inside the neck between them');
  assert.notOk(pointInPolygon([5, 50], pieces[0]), 'well past shapeB is outside');
});

QUnit.test('unionAll: disconnected groups stay separate', (assert) => {
  const near = [square(0, 0, 10), square(5, 5, 10)];       // these two overlap
  const far  = [square(1000, 1000, 10)];                    // unrelated, far away
  const pieces = unionAll([...near, ...far]);
  assert.equal(pieces.length, 2, 'the overlapping pair merges; the far-away square stays on its own');
});
