'use strict';

// Weiler-Atherton-style boundary walk for the union of simple polygons.
// Pure geometry, no rendering concerns — used by sviewer's glycoviewer/CompositeRenderer.js to
// turn a chain's separate icon shapes + necks into one true outline, rather
// than several subpaths that merely fill without gaps (see the big comment
// in sviewer's glycoviewer/CompositeRenderer.js#renderHighlightBackground for why that's not the
// same thing: the original edges still exist inside the silhouette, so
// stroking it reveals them).
//
// Scope: every polygon here is assumed *simple* (non-self-intersecting) and
// consistently wound — true for our shapes (icon outlines + a rectangular
// neck). This does not handle arbitrary self-intersecting input, holes, or
// polygons that touch without crossing (exactly tangent/collinear edges) —
// those degenerate cases fail closed (return null / skip the merge) rather
// than risk producing wrong geometry, so callers should keep a fallback
// rendering path for when union() reports it couldn't fully merge.

const EPS = 1e-7;

function circleToPolygon(cx, cy, r, sides = 48) {
  // Matches circleSubpath's winding (sviewer's glycoviewer/CompositeRenderer.js): sweep=1,1, i.e.
  // increasing angle — same direction as polygonSubpath's point order, so a
  // flattened circle can be unioned with our other shapes consistently.
  const points = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return points;
}

function pointInPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    const crosses = ((yi > y) !== (yj > y))
      && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
    if (crosses) inside = !inside;
  }
  return inside;
}

function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

// t in (0,1) along p1->p2, u in (0,1) along p3->p4; null if parallel or the
// crossing falls at/beyond either segment's endpoints (endpoint-touching
// cases are exactly the degenerate ones this module declines to handle).
function segmentIntersection(p1, p2, p3, p4) {
  const [x1, y1] = p1, [x2, y2] = p2, [x3, y3] = p3, [x4, y4] = p4;
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < EPS) return null;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  if (t <= EPS || t >= 1 - EPS || u <= EPS || u >= 1 - EPS) return null;
  return { t, u, point: [x1 + t * (x2 - x1), y1 + t * (y2 - y1)] };
}

// Augmented walk-order for `poly`, with every intersection point (against
// the other polygon) spliced into its edges in parametric order. Each
// intersection entry is the SAME object in both polygons' lists (identity,
// not just equal coordinates), so a walk can jump from one list to the
// other at exactly that node.
function buildAugmented(polyA, polyB) {
  const insertsA = polyA.map(() => []);
  const insertsB = polyB.map(() => []);
  let any = false;

  for (let i = 0; i < polyA.length; i++) {
    const a1 = polyA[i], a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j], b2 = polyB[(j + 1) % polyB.length];
      const hit = segmentIntersection(a1, a2, b1, b2);
      if (!hit) continue;
      any = true;
      const node = { point: hit.point, isX: true };
      insertsA[i].push({ t: hit.t, node });
      insertsB[j].push({ t: hit.u, node });
    }
  }

  const build = (poly, inserts) => {
    const list = [];
    for (let i = 0; i < poly.length; i++) {
      list.push({ point: poly[i], isX: false });
      for (const { node } of inserts[i].slice().sort((a, b) => a.t - b.t)) list.push(node);
    }
    return list;
  };

  return { listA: build(polyA, insertsA), listB: build(polyB, insertsB), any };
}

// Union of exactly two simple polygons. Returns the merged outline, or null
// if they're disjoint (nothing to merge — caller keeps them separate).
function unionTwo(polyA, polyB) {
  const { listA, listB, any } = buildAugmented(polyA, polyB);

  if (!any) {
    // No crossings: either disjoint, or one fully contains the other.
    if (polyA.every(p => pointInPolygon(p, polyB))) return polyB.slice();
    if (polyB.every(p => pointInPolygon(p, polyA))) return polyA.slice();
    return null;
  }

  const indexIn = (list) => {
    const m = new Map();
    list.forEach((n, i) => { if (n.isX) m.set(n, i); });
    return m;
  };
  const indexInA = indexIn(listA), indexInB = indexIn(listB);
  const arrs = { A: listA, B: listB };
  const indexMaps = { A: indexInA, B: indexInB };
  const otherPoly = { A: polyB, B: polyA };
  const other = (l) => (l === 'A' ? 'B' : 'A');

  const startIdxA = listA.findIndex(n => !n.isX && !pointInPolygon(n.point, polyB));
  const start = startIdxA !== -1
    ? { list: 'A', idx: startIdxA }
    : { list: 'B', idx: listB.findIndex(n => !n.isX && !pointInPolygon(n.point, polyA)) };
  if (start.idx === -1) return null; // every original vertex of both is inside the other — bail rather than guess

  const result = [];
  let { list, idx } = start;
  const maxIterations = (listA.length + listB.length) * 2 + 16;

  for (let iterations = 0; ; iterations++) {
    if (iterations > maxIterations) return null; // safety valve — a bug here must not hang the renderer
    const arr = arrs[list];
    result.push(arr[idx].point);

    const nextIdx = (idx + 1) % arr.length;
    const nextNode = arr[nextIdx];
    let newList = list, newIdx = nextIdx;

    if (nextNode.isX) {
      const afterIdx = (nextIdx + 1) % arr.length;
      const midpoint = [
        (nextNode.point[0] + arr[afterIdx].point[0]) / 2,
        (nextNode.point[1] + arr[afterIdx].point[1]) / 2,
      ];
      if (pointInPolygon(midpoint, otherPoly[list])) {
        newList = other(list);
        newIdx = indexMaps[newList].get(nextNode);
      }
    }

    list = newList; idx = newIdx;
    if (list === start.list && idx === start.idx) break;
  }

  return result;
}

// Folds a list of polygons into as few pieces as possible by repeatedly
// unioning any two that overlap. Returns an array — one entry per
// disconnected group that's left (ideally just one, for a connected chain).
function unionAll(polygons) {
  let pieces = polygons.filter(p => p && p.length >= 3).map(p => p.slice());
  let mergedAny = true;
  while (mergedAny && pieces.length > 1) {
    mergedAny = false;
    outer:
    for (let i = 0; i < pieces.length; i++) {
      for (let j = i + 1; j < pieces.length; j++) {
        const u = unionTwo(pieces[i], pieces[j]);
        if (u) {
          pieces = pieces.filter((_, k) => k !== i && k !== j).concat([u]);
          mergedAny = true;
          break outer;
        }
      }
    }
  }
  return pieces;
}

export { circleToPolygon, pointInPolygon, signedArea, segmentIntersection, unionTwo, unionAll };
