'use strict';
import SVGRenderer from './SVGRenderer.js';
import CanvasRenderer from './CanvasRenderer.js';
import extractShapes from './Hatching/extractShapes.js';
import { DEFAULT_THEME, slug } from './CompositeTheme.js';
import {
  WEIGHT, SATURATION, LOG2FC, PVALUE,
  BRANCH, CORE_FUCOSE, HIGHLIGHT, SOURCES,
} from './Composite.js';

const SVGNS = 'http://www.w3.org/2000/svg';

function resolveColormap(colormap, value, range) {
  const [lo, hi] = range;
  const mid = (lo + hi) / 2;
  let t = (value - mid) / (hi - mid);
  t = Math.max(-1, Math.min(1, t));
  if (typeof colormap === 'function') return colormap(t);
  // Built-in RdBu-like: negative = blue, neutral = white, positive = red
  if (t < 0) {
    const f = -t;
    const r = Math.round(255 * (1 - f * 0.83));
    const g = Math.round(255 * (1 - f * 0.49));
    const b = 255;
    return `rgb(${r},${g},${b})`;
  } else {
    const f = t;
    const r = 255;
    const g = Math.round(255 * (1 - f * 0.49));
    const b = Math.round(255 * (1 - f * 0.86));
    return `rgb(${r},${g},${b})`;
  }
}

// A padded shape descriptor hugging the residue's *actual* icon outline,
// positioned in the same scaled coordinates as its layout position. `rawShape`
// is one entry extracted from the residue's own sugars.svg <symbol> — a
// circle ({cx, cy, r}) or anything else (rect/polygon/polyline/path), which
// all reduce to an SVG path `d` string in the icon's native 0-100 viewBox —
// so this needs no per-identifier lookup table and stays correct if the
// icon set ever changes. Padding grows the shape outward by roughly
// `padding` real pixels, applied as a uniform scale around the icon's own
// centre (50,50 in icon space) rather than per-vertex, so it doesn't
// distort asymmetric shapes (e.g. a triangle) unevenly.
function iconShapeDescriptor(rawShape, pos, padding) {
  const sx = pos.width / 100, sy = pos.height / 100; // icon space -> layout space
  const padIconSpace = padding / Math.max(sx, sy);

  if (rawShape.r !== undefined) {
    return {
      kind: 'circle',
      cx: pos.x + rawShape.cx * sx,
      cy: pos.y + rawShape.cy * sy,
      r: (rawShape.r + padIconSpace) * Math.max(sx, sy),
    };
  }

  const padScale = 1 + padIconSpace / 50;
  return {
    kind: 'path',
    d: rawShape.d,
    // translate+scale into layout space, then grow `padScale`x around the
    // icon's own centre (50,50) before that happens — as both an SVG
    // transform string and its raw components, for backends (Canvas) that
    // apply the same mapping via their own transform calls instead.
    transform: `translate(${pos.x},${pos.y}) scale(${sx},${sy}) translate(50,50) scale(${padScale}) translate(-50,-50)`,
    tx: pos.x, ty: pos.y, sx, sy, padScale,
  };
}

// renderArcThickness() is shared by sialylation arcs (species 'neuac'/'neugc')
// and fucosylation wedges (species 'fuc') — each needs its own theme colour
// variable and its own `part` token, not the sialylation arc's.
function arcThicknessStyle(species) {
  if (species === 'fuc') {
    return { colorVar: '--gjs-composite-wedge-fuc-color', partPrefix: 'wedge' };
  }
  if (species === 'neugc') {
    return { colorVar: '--gjs-composite-arc-neugc-color', partPrefix: 'arc' };
  }
  return { colorVar: '--gjs-composite-arc-neuac-color', partPrefix: 'arc' };
}

function cornerXY(position, corner, offset) {
  const { x, y, width, height } = position;
  const [v, h] = corner.split('-');
  const cx = h === 'right' ? x + width - offset : x + offset;
  const cy = v === 'bottom' ? y + height - offset : y + offset;
  return { x: cx, y: cy };
}

// ─── helpers ────────────────────────────────────────────────────────────────

/**
 * SVG arc path for a semicircle segment.
 * Angles are measured from the LEFT end of the semicircle going clockwise
 * (so 0 = left tip, π = right tip, matching the visual arc orientation).
 *
 * @param {number} cx        - centre x
 * @param {number} cy        - centre y (top of box for 'up', bottom for 'down')
 * @param {number} r         - radius
 * @param {number} startAngle - start angle in radians (0 = left)
 * @param {number} endAngle   - end angle in radians  (π = right)
 * @param {number} sweep      - 0 = counter-clockwise arc, 1 = clockwise arc
 */
function svgArcPathAngled(cx, cy, r, startAngle, endAngle, sweep) {
  // For 'up' arcs the semicircle opens upward, so we rotate by -π/2 and
  // mirror so that angle 0 maps to the left tip and π maps to the right tip.
  //   x = cx - r·cos(angle)   (minus because left→right)
  //   y = cy - r·sin(angle)   (minus because upward)
  const x1 = cx - r * Math.cos(startAngle);
  const y1 = cy - r * Math.sin(startAngle);
  const x2 = cx - r * Math.cos(endAngle);
  const y2 = cy - r * Math.sin(endAngle);
  const largeArc = (endAngle - startAngle) > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} ${sweep} ${x2} ${y2}`;
}

/**
 * Closed SVG sector path between two radii and two angles.
 * Used by renderArcThickness to draw the filled wedge band.
 */
function svgSectorPath(cx, cy, r1, r2, startAngle, endAngle, sweep) {
  const cos0 = Math.cos(startAngle), sin0 = Math.sin(startAngle);
  const cos1 = Math.cos(endAngle),   sin1 = Math.sin(endAngle);

  const ox1 = cx - r1 * cos0,  oy1 = cy - r1 * sin0;   // outer start
  const ox2 = cx - r1 * cos1,  oy2 = cy - r1 * sin1;   // outer end
  const ix1 = cx - r2 * cos0,  iy1 = cy - r2 * sin0;   // inner start
  const ix2 = cx - r2 * cos1,  iy2 = cy - r2 * sin1;   // inner end

  const largeArc = (endAngle - startAngle) > Math.PI ? 1 : 0;
  const antiSweep = sweep === 1 ? 0 : 1;

  return [
    `M ${ox1} ${oy1}`,
    `A ${r1} ${r1} 0 ${largeArc} ${sweep} ${ox2} ${oy2}`,
    `L ${ix2} ${iy2}`,
    `A ${r2} ${r2} 0 ${largeArc} ${antiSweep} ${ix1} ${iy1}`,
    'Z'
  ].join(' ');
}

function svgArcPathFraction(cx, cy, r, fraction, sweep) {
  // Ghost draws 0→π with sweep.
  // To fill from the left tip, we draw π→π*(1-fraction) with the OPPOSITE sweep,
  // which traces backward along the same upward curve starting from the left tip.
  return svgArcPath(cx, cy, r, Math.PI, Math.PI * (1 - fraction), 1 - sweep);
}

function fillFractionTooltip(opts) {
  const pct = Math.round((opts.fillFraction || 0) * 100);
  const name = opts.identifier || opts.species || '';
  const linkageText = (opts.linkage == null || opts.linkage === 'unknown')
    ? ''
    : ` (${opts.anomer ? opts.anomer + ', ' : ''}linkage ${opts.linkage})`;
  return `${name}${linkageText} — ${pct}% filled`;
}

const WEDGE_DIRECTION_ANGLE = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0 };

/**
 * Pie-slice path: apex at (cx, cy), fanning out to a curved (circular) outer
 * edge of the given radius, centred on the angle for `direction`.
 */
function svgWedgePath(cx, cy, radius, direction, halfAngle) {
  const centerAngle = WEDGE_DIRECTION_ANGLE[direction] ?? WEDGE_DIRECTION_ANGLE.down;
  const a1 = centerAngle - halfAngle;
  const a2 = centerAngle + halfAngle;
  const x1 = cx + radius * Math.cos(a1), y1 = cy + radius * Math.sin(a1);
  const x2 = cx + radius * Math.cos(a2), y2 = cy + radius * Math.sin(a2);
  return `M ${cx.toFixed(1)} ${cy.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius.toFixed(1)} ${radius.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

function svgSectorPathFraction(cx, cy, r, outerR, innerR, sweep, startAngle = Math.PI, endAngle = 0) {
  const ySign = sweep === 1 ? 1 : -1;

  function pt(radius, angle) {
    const x = cx + radius * Math.cos(angle);
    const y = cy + ySign * radius * Math.sin(angle);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  }

  const spanAngle = Math.abs(startAngle - endAngle);
  const largeArc = spanAngle > Math.PI ? 1 : 0;
  return [
    `M ${pt(outerR, startAngle)}`,
    `A ${outerR.toFixed(1)} ${outerR.toFixed(1)} 0 ${largeArc} ${1 - sweep} ${pt(outerR, endAngle)}`,
    `L ${pt(innerR, endAngle)}`,
    `A ${innerR.toFixed(1)} ${innerR.toFixed(1)} 0 ${largeArc} ${sweep} ${pt(innerR, startAngle)}`,
    'Z'
  ].join(' ');
}


export const CompositeMixin = (BaseRenderer) => class extends BaseRenderer {
  constructor(element, layout, options = {}) {
    super(element,layout);
    this.theme = Object.assign({}, DEFAULT_THEME, options.theme || {});
    if (options.theme && options.theme.motifColors) {
      this.theme.motifColors = { ...DEFAULT_THEME.motifColors, ...options.theme.motifColors };
    }
    this.useCssVariables = options.useCssVariables !== false;
    this.emitParts = options.emitParts !== false;
    this.compositeOptions = {
      mode:                   options.mode || 'single',
      conditions:             options.conditions || null,
      colormap:               options.colormap || 'RdBu',
      significanceThreshold:  options.significanceThreshold || 0.05,
      significanceField:      options.significanceField || 'qvalue',
      arcStyle:               options.arcStyle || 'fill',
      wedgeStyle:             options.wedgeStyle || 'fill',
      sialylation:            options.sialylation || 'collapsed',
      fucosylation:           options.fucosylation || 'collapsed',
      badges:                 options.badges || false,
      log2fcRange:            options.log2fcRange || [-3, 3],
      motifColorFn:           options.motifColorFn || null,
    };
  }

  refresh() {
    return Promise.resolve(super.refresh()).then(() => {
      const SCALE = this.constructor.GLOBAL_SCALE || 100;
      for (const sugar of this.sugars) {
        const container = this.rendered.get(sugar);
        if (!container) continue;
        this.renderDecorations(container, sugar, SCALE);
      }
    });
  }

  renderIcon(container, identifier, residue, sugar) {
    if (this._isSuppressed(residue, sugar)) {
      return null;
    }
    const icon = super.renderIcon(container, identifier, residue, sugar);
    if (!icon) return icon;

    const fillSpec = this._computeFillSpec(residue);
    this.setResidueFill(icon, fillSpec);

    const strokeSpec = this._computeStrokeSpec(residue);
    if (strokeSpec) this.setResidueStroke(icon, strokeSpec);

    return icon;
  }

  renderDecorations(container, sugar, SCALE = 100) {
    this._renderHighlights(container, sugar, SCALE);
    for (const res of sugar.composition()) {
      if (this._isSuppressed(res, sugar)) continue;
      const rawPos = this.getResiduePosition(res);
      if (!rawPos) continue;
      const pos = {
        x:      rawPos.x * SCALE,
        y:      rawPos.y * SCALE,
        width:  rawPos.width * SCALE,
        height: rawPos.height * SCALE,
      };
      this._renderArcsFor(container, sugar, res, pos);
      this._renderWedgesFor(container, sugar, res, pos);
      this._renderBranchLabelFor(container, sugar, res, pos);
      if (this.compositeOptions.badges) {
        this._renderBadgeFor(container, sugar, res, pos);
      }
    }
  }

  _isSuppressed(residue, sugar) {
    if (['NeuAc', 'NeuGc'].includes(residue.identifier)) {
      if (this.compositeOptions.sialylation === 'collapsed' && residue.parent != null) {
        return true;
      }
    }
    if (residue.identifier === 'Fuc') {
      if (this.compositeOptions.fucosylation === 'collapsed' && residue.parent != null) {
        if (residue.getTag(CORE_FUCOSE)) return false;
        return true;
      }
    }
    return false;
  }

  _fillFractionFor(child, parent) {
    const mode = this.compositeOptions.mode;
    const cond = (this.compositeOptions.conditions && this.compositeOptions.conditions[0]) || 'default';
    if (mode === 'single') {
      const childWeight  = (child.getTag(WEIGHT)  || {})[cond] || 0;
      const parentWeight = (parent.getTag(WEIGHT) || {})[cond] || 1;
      return Math.min(1, childWeight / parentWeight);
    }
    if (mode === 'differential') {
      const log2fc = child.getTag(LOG2FC) || 0;
      const [lo, hi] = this.compositeOptions.log2fcRange;
      return Math.min(1, Math.abs(log2fc) / Math.max(Math.abs(lo), Math.abs(hi)));
    }
    return 1;
  }

  _renderArcsFor(container, sugar, residue, pos) {
    if (this.compositeOptions.sialylation !== 'collapsed') return;

    for (const kid of residue.children) {
      if (!['NeuAc', 'NeuGc'].includes(kid.identifier)) continue;
      const linkage    = residue.linkageOf(kid);
      let direction = linkage === 3 ? 'down' : linkage === 6 ? 'up' : 'down';
      const fillFraction = this._fillFractionFor(kid, residue);
      const color = kid.identifier === 'NeuAc'
        ? this.theme.arcColorNeuAc
        : this.theme.arcColorNeuGc;

      this.renderArcThickness(container, pos, {
        direction,
        fillFraction,
        color,
        arcStart: linkage === 3 ? 5*Math.PI/6 : linkage === 6 ? 1*Math.PI/3 : 0,
        arcLength: Math.PI / 3,
        species: kid.identifier.toLowerCase(),
        identifier: kid.identifier,
        anomer: kid.anomer,
        style: this.compositeOptions.arcStyle,
        strokeStyle: (linkage > 0 && linkage <= 100) ? 'solid' : 'dashed',
        strokeWidth: this.theme.arcStrokeWidth,
        linkage: linkage || 'unknown',
      });
    }
  }

  _renderWedgesFor(container, sugar, residue, pos) {
    if (this.compositeOptions.fucosylation !== 'collapsed') return;

    for (const kid of residue.children) {
      if (kid.identifier !== 'Fuc') continue;
      if (kid.getTag(CORE_FUCOSE)) continue;

      const linkage    = residue.linkageOf(kid);
      const direction  = linkage === 2 ? 'down'
        : linkage === 3 ? 'left'
        : linkage === 4 ? 'up'
        : 'down';
      const fillFraction = this._fillFractionFor(kid, residue);

      this.renderWedge(container, pos, {
        direction,
        fillFraction,
        color: this.theme.wedgeColorFuc,
        identifier: kid.identifier,
        anomer: kid.anomer,
        style: this.compositeOptions.wedgeStyle,
        linkage: linkage || 'unknown',
      });
    }
  }

  // Highlights hug each residue's own icon outline (circle/square/diamond/
  // triangle — see highlightShapeFor()), connected chain-member to
  // chain-member by a thick "neck" line, rather than one box over the whole
  // chain's bounding area — so the shading follows the actual residues and
  // the path they form, bends included, instead of a loose rectangle with
  // empty corners. A residue that belongs to more than one motif (e.g. a
  // branch point shared by an overlapping Type 1 and Type 2 chain) is split
  // in half along the two chains' edges, instead of one motif silently
  // claiming the whole residue.
  _renderHighlights(container, sugar, SCALE = 100) {
    const positionOf = (res) => {
      const rawPos = this.getResiduePosition(res);
      if (!rawPos) return null;
      return {
        x:      rawPos.x * SCALE,
        y:      rawPos.y * SCALE,
        width:  rawPos.width * SCALE,
        height: rawPos.height * SCALE,
      };
    };

    const residuesByMotif = new Map(); // motif -> Set<residue>
    for (const res of sugar.composition()) {
      const motifs = res.getTag(HIGHLIGHT);
      if (!motifs || motifs.length === 0) continue;
      for (const motif of motifs) {
        if (!residuesByMotif.has(motif)) residuesByMotif.set(motif, new Set());
        residuesByMotif.get(motif).add(res);
      }
    }

    // At a residue shared between motifs, a motif's "neighbour" there is
    // whichever adjacent residue (parent or child) also carries that motif —
    // i.e. the direction its chain actually continues in from this point.
    const neighborsOf = (res, motif) => {
      const out = [];
      if (res.parent && (res.parent.getTag(HIGHLIGHT) || []).includes(motif)) out.push(res.parent);
      for (const child of res.children) {
        if ((child.getTag(HIGHLIGHT) || []).includes(motif)) out.push(child);
      }
      return out;
    };

    // Precompute how to split every shared residue's own shape, once per
    // residue, from *all* the motifs meeting there at once — not from one
    // motif's single edge considered in isolation, which (e.g. when every
    // sibling sits mostly above its parent) can pick the wrong axis and have
    // two motifs' "halves" mostly overlap instead of sitting side by side.
    // Each half is a clip region, not a resized shape — hugely oversized
    // beyond the residue's own bounds except at the split line(s), so it
    // reliably clips any icon shape (circle/diamond/triangle/rect) to just
    // the side facing that motif's own continuation.
    const MARGIN = 1e6;
    const clipByResidue = new Map(); // residue -> Map(motif -> clip rect)
    for (const res of sugar.composition()) {
      const motifs = res.getTag(HIGHLIGHT);
      if (!motifs || motifs.length < 2) continue;
      const pos = positionOf(res);
      if (!pos) continue;
      const cx = pos.x + pos.width / 2, cy = pos.y + pos.height / 2;

      const perMotif = motifs.map(motif => {
        const neighbors = neighborsOf(res, motif).map(positionOf).filter(Boolean);
        if (neighbors.length === 0) return { motif, dx: 0, dy: 0 };
        const nx = neighbors.reduce((a, p) => a + p.x + p.width / 2, 0) / neighbors.length;
        const ny = neighbors.reduce((a, p) => a + p.y + p.height / 2, 0) / neighbors.length;
        return { motif, dx: nx - cx, dy: ny - cy };
      });

      const spread = (arr) => Math.max(...arr) - Math.min(...arr);
      const axis = spread(perMotif.map(e => e.dx)) >= spread(perMotif.map(e => e.dy)) ? 'x' : 'y';
      perMotif.sort((a, b) => axis === 'x' ? a.dx - b.dx : a.dy - b.dy);

      const n = perMotif.length;
      const slice = new Map();
      perMotif.forEach(({ motif }, i) => {
        if (axis === 'x') {
          const w = pos.width / n, x0 = pos.x + i * w;
          slice.set(motif, {
            x: i === 0 ? x0 - MARGIN : x0, y: pos.y - MARGIN,
            width: w + (i === 0 ? MARGIN : 0) + (i === n - 1 ? MARGIN : 0),
            height: pos.height + MARGIN * 2,
          });
        } else {
          const h = pos.height / n, y0 = pos.y + i * h;
          slice.set(motif, {
            x: pos.x - MARGIN, y: i === 0 ? y0 - MARGIN : y0,
            width: pos.width + MARGIN * 2,
            height: h + (i === 0 ? MARGIN : 0) + (i === n - 1 ? MARGIN : 0),
          });
        }
      });
      clipByResidue.set(res, slice);
    }

    const padding = this.theme.motifPadding || 4;
    const neckWidthFactor = this.theme.motifNeckWidthFactor || 0.35;

    const shapeFor = (res, motif, pos) => {
      const shape = this.highlightShapeFor(container, res, pos, padding) || {
        kind: 'rect',
        x: pos.x - padding, y: pos.y - padding,
        width: pos.width + padding * 2, height: pos.height + padding * 2,
      };
      const clipMap = clipByResidue.get(res);
      if (clipMap && clipMap.has(motif)) shape.clip = clipMap.get(motif);
      return shape;
    };

    for (const [motif, resSet] of residuesByMotif) {
      const items = [];
      const added = new Set();
      const addShape = (res) => {
        if (added.has(res)) return;
        added.add(res);
        const pos = positionOf(res);
        if (pos) items.push(shapeFor(res, motif, pos));
      };

      for (const res of resSet) {
        const parent = res.parent;
        if (!parent || !resSet.has(parent)) continue;
        const resPos = positionOf(res), parentPos = positionOf(parent);
        if (!resPos || !parentPos) continue;

        items.push({
          kind: 'neck',
          x1: resPos.x + resPos.width / 2, y1: resPos.y + resPos.height / 2,
          x2: parentPos.x + parentPos.width / 2, y2: parentPos.y + parentPos.height / 2,
          width: Math.min(resPos.width, parentPos.width) * neckWidthFactor,
        });
        addShape(res);
        addShape(parent);
      }

      // Residues with no same-motif neighbour (isolated single-residue
      // motifs) still get their own hugging shape.
      for (const res of resSet) addShape(res);

      if (items.length === 0) continue;

      const anyResidue = resSet.values().next().value;
      const color = (this.compositeOptions.motifColorFn
        ? this.compositeOptions.motifColorFn(motif.name, anyResidue)
        : null) || (this.theme.motifColors && this.theme.motifColors[motif.name]) || motif.color || '#eee';

      this.renderHighlightBackground(container, items, {
        color,
        opacity: this.theme.motifOpacity,
        cornerRadius: this.theme.motifCornerRadius,
        motifName: motif.name,
      });
    }
  }

  _renderBranchLabelFor(container, sugar, residue, pos) {
    const label = residue.getTag(BRANCH);
    if (!label) return;
    this.renderResidueBadge(container, pos, label, this.theme.branchLabelCorner, {
      kind: 'branch-label',
      fontSize: this.theme.branchLabelFontSize,
      fontFamily: this.theme.branchLabelFontFamily,
      fontWeight: this.theme.branchLabelFontWeight,
      color: this.theme.branchLabelColor,
      offset: this.theme.branchLabelOffset,
    });
  }

  _renderBadgeFor(container, sugar, residue, pos) {
    const count = residue.getTag(SOURCES);
    if (count == null) return;
    const text = String(count instanceof Set ? count.size : count);
    this.renderResidueBadge(container, pos, text, this.theme.countBadgeCorner, {
      kind: 'count',
      fontSize: this.theme.countBadgeFontSize,
      fontFamily: this.theme.countBadgeFontFamily,
      color: this.theme.countBadgeColor,
      offset: this.theme.branchLabelOffset,
    });
  }

  _computeFillSpec(residue) {
    const mode = this.compositeOptions.mode;
    const cond = (this.compositeOptions.conditions && this.compositeOptions.conditions[0]) || 'default';

    if (mode === 'single') {
      const saturation = (residue.getTag(SATURATION) || {})[cond];
      if (saturation == null) return { type: 'solid', color: null, opacity: 1 };
      return {
        type: 'desaturated',
        saturation,
      };
    }

    if (mode === 'differential') {
      const log2fc = residue.getTag(LOG2FC);
      if (log2fc == null) {
        return { type: 'solid', color: this.theme.divergingNeutralFill, opacity: 0.5 };
      }
      return {
        type: 'diverging',
        value: log2fc,
        range: this.compositeOptions.log2fcRange,
        colormap: this.compositeOptions.colormap,
      };
    }

    return { type: 'solid', color: null, opacity: 1 };
  }

  _computeStrokeSpec(residue) {
    if (this.compositeOptions.mode !== 'differential') return null;

    const pvalue = residue.getTag(PVALUE);
    const threshold = this.compositeOptions.significanceThreshold;

    if (pvalue == null || isNaN(pvalue)) {
      return { type: 'dashed', color: this.theme.nonSignificantStrokeColor, width: this.theme.nonSignificantStrokeWidth };
    }
    if (pvalue < threshold) {
      return { type: 'solid', color: this.theme.significanceStrokeColor, width: this.theme.significanceStrokeWidth };
    }
    return { type: 'dashed', color: this.theme.nonSignificantStrokeColor, width: this.theme.nonSignificantStrokeWidth };
  }
};

function svgArcPath(cx, cy, r, startAngle, endAngle, sweep) {
  const x1 = cx + r * Math.cos(startAngle);
  const y1 = cy - r * Math.sin(startAngle) * (sweep === 1 ? 1 : -1);
  const x2 = cx + r * Math.cos(endAngle);
  const y2 = cy - r * Math.sin(endAngle) * (sweep === 1 ? 1 : -1);
  const largeArc = (endAngle - startAngle) > Math.PI ? 1 : 0;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${largeArc} ${sweep} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

class SVGCompositeRendererClass extends CompositeMixin(SVGRenderer) {
  _emitStyledAttribute(element, cssProp, varName, themeValue) {
    if (this.useCssVariables) {
      element.style[cssProp] = `var(${varName}, ${themeValue})`;
    } else {
      element.style[cssProp] = String(themeValue);
    }
  }

  _addPart(element, ...tokens) {
    if (!this.emitParts) return;
    const existing = element.getAttribute('part') || '';
    const parts = new Set(existing.split(/\s+/).filter(Boolean));
    for (const t of tokens) parts.add(t);
    element.setAttribute('part', [...parts].join(' '));
  }

  // Native <title> tooltip (SVG-only; Canvas has no element to attach one to).
  // Needs pointer-events re-enabled here because setupContainer()
  // (SVGRenderer.js) sets pointer-events="none" on the whole sugar's group
  // by default — without this, hover never reaches the element at all.
  _addTooltip(element, text) {
    if (!element || !element.ownerDocument || !text) return;
    element.style.pointerEvents = 'auto';
    const title = element.ownerDocument.createElementNS(SVGNS, 'title');
    title.textContent = text;
    element.appendChild(title);
  }

  _svgPathElement(container, d) {
    let doc;
    if (container.canvas) {
      doc = container.canvas.ownerDocument;
    } else if (container.element) {
      doc = container.element.ownerDocument;
    } else {
      return null;
    }
    const path = doc.createElementNS(SVGNS, 'path');
    path.setAttribute('d', d);
    if (container.appendChild) {
      container.appendChild(path);
    }
    return path;
  }

  renderArc(container, position, opts) {
    const cx        = position.x + position.width / 2;
    const cy        = opts.direction === 'up' ? position.y : position.y + position.height;
    const r         = position.width * this.theme.arcRadiusFactor;
    const sweep     = opts.direction === 'up' ? 0 : 1;
    const species   = opts.species || 'neuac';
    const colorVar  = species === 'neugc'
      ? '--gjs-composite-arc-neugc-color'
      : '--gjs-composite-arc-neuac-color';
    const sw        = (opts.strokeWidth || 3) + 'px';

    // Ghost: full semicircle, faint
    const ghostPath = svgArcPath(cx, cy, r, 0, Math.PI, sweep);
    const ghost = this._svgPathElement(container, ghostPath);
    if (ghost) {
      ghost.setAttribute('fill', 'none');
      this._emitStyledAttribute(ghost, 'stroke', colorVar, opts.color);
      ghost.style.strokeOpacity = '0.2';
      this._emitStyledAttribute(ghost, 'strokeWidth', '--gjs-composite-arc-stroke-width', sw);
      this._addPart(ghost, 'arc', `arc-${opts.linkage}`, `arc-${species}`);
    }

    if (opts.fillFraction > 0) {
      // Filled portion: left→right using corrected helper
      const filledPath = svgArcPathFraction(cx, cy, r, opts.fillFraction, sweep);
      const filled = this._svgPathElement(container, filledPath);
      if (filled) {
        filled.setAttribute('fill', 'none');
        this._emitStyledAttribute(filled, 'stroke', colorVar, opts.color);
        this._emitStyledAttribute(filled, 'strokeWidth', '--gjs-composite-arc-stroke-width', sw);
        if (opts.strokeStyle === 'dashed') {
          filled.setAttribute('stroke-dasharray', this.theme.arcUnknownLinkageDash);
        }
        this._addPart(filled, 'arc', `arc-${opts.linkage}`, `arc-${species}`);
      }
    }
  }

  renderArcThickness(container, position, opts) {
    const cx = position.x + position.width / 2;
    const cy = opts.direction === 'up' ? position.y + position.height / 2 : position.y + 0.5*position.height;
    const r  = position.width * this.theme.arcRadiusFactor;

    const toInternal = (a) => Math.PI / 2 - a;

    // arcStart: 0=top, π/2=right, π=bottom (clockwise)
    // arcLength: how much of the circle to cover, clockwise
    const arcStart  = opts.arcStart  ?? Math.PI;
    const arcLength = opts.arcLength ?? Math.PI;
    const startAngle = toInternal(arcStart);
    const endAngle   = toInternal(arcStart + arcLength);  // add = clockwise
    const sweep      = 1;                      // always 1; ySign in pt() handles up/down flipping

    const species = opts.species || 'neuac';
    const { colorVar, partPrefix } = arcThicknessStyle(species);
    const partTokens = partPrefix === 'wedge'
      ? ['wedge', `wedge-${opts.linkage}`]
      : ['arc', `arc-${opts.linkage}`, `arc-${species}`];

    const minT = opts.minThickness ?? this.theme.arcMinThickness;
    const maxT = opts.maxThickness ?? this.theme.arcMaxThickness;

    const wedgeOuter = r + maxT / 2;
    const wedgeInner = r - minT / 2;

    const tooltipText = fillFractionTooltip(opts);

    const ghostPath = svgSectorPathFraction(cx, cy, r, wedgeOuter, wedgeInner, sweep, startAngle, endAngle);
    const ghost = this._svgPathElement(container, ghostPath);
    if (ghost) {
      this._emitStyledAttribute(ghost, 'fill', colorVar, opts.color);
      ghost.setAttribute('stroke', 'black');
      ghost.setAttribute('stroke-width', '0.5');
      ghost.style.opacity = '0.15';
      this._addPart(ghost, ...partTokens);
      this._addTooltip(ghost, tooltipText);
    }

    if (opts.fillFraction > 0) {
      const outerR     = wedgeInner + (wedgeOuter - wedgeInner) * opts.fillFraction;
      const filledPath = svgSectorPathFraction(cx, cy, r, outerR, wedgeInner, sweep, startAngle, endAngle);
      const filled = this._svgPathElement(container, filledPath);
      if (filled) {
        this._emitStyledAttribute(filled, 'fill', colorVar, opts.color);
        filled.setAttribute('stroke', 'none');
        this._addPart(filled, ...partTokens);
        this._addTooltip(filled, tooltipText);
      }
    }
  }

  renderWedge(container, position, opts) {
    const cx = position.x + position.width / 2;
    const cy = position.y + position.height / 2;
    const r  = position.width * this.theme.wedgeLengthFactor;
    const halfAngle = (this.theme.wedgeAngleWidth || Math.PI / 6) / 2;
    const tooltipText = fillFractionTooltip(opts);

    // Ghost: full-size outline, so you can see how much of the wedge is filled in.
    const ghost = this._svgPathElement(container, svgWedgePath(cx, cy, r, opts.direction, halfAngle));
    if (ghost) {
      this._emitStyledAttribute(ghost, 'fill', '--gjs-composite-wedge-fuc-color', opts.color);
      ghost.style.fillOpacity = '0.15';
      ghost.setAttribute('stroke', 'black');
      ghost.setAttribute('stroke-width', '0.5');
      this._addPart(ghost, 'wedge', `wedge-${opts.linkage}`);
      this._addTooltip(ghost, tooltipText);
    }

    if (opts.fillFraction > 0) {
      const filledPath = svgWedgePath(cx, cy, r * opts.fillFraction, opts.direction, halfAngle);
      const filled = this._svgPathElement(container, filledPath);
      if (filled) {
        this._emitStyledAttribute(filled, 'fill', '--gjs-composite-wedge-fuc-color', opts.color);
        filled.setAttribute('stroke', 'none');
        this._addPart(filled, 'wedge', `wedge-${opts.linkage}`);
        this._addTooltip(filled, tooltipText);
      }
    }
  }

  highlightShapeFor(container, residue, pos, padding) {
    if (!container.findSymbol) return null;
    const symbol = container.findSymbol(residue.identifier.toLowerCase());
    if (!symbol) return null;
    const [rawShape] = extractShapes(symbol);
    if (!rawShape) return null;
    return iconShapeDescriptor(rawShape, pos, padding);
  }

  renderHighlightBackground(container, items, opts) {
    if (!items || items.length === 0 || !container.group) return;

    // Each item (a residue's own shape, or a "neck" bridging two adjacent
    // ones) is its own element, grouped under a single opacity — so same-
    // colour shapes that overlap (e.g. a neck meeting a residue shape) read
    // as one continuous blob instead of visibly darkening where they meet.
    const group = container.group();
    const motifSlug = slug(opts.motifName || '');
    const fillVar   = `--gjs-composite-motif-${motifSlug}`;
    this._emitStyledAttribute(group.element, 'fill', fillVar, opts.color);
    this._emitStyledAttribute(group.element, 'stroke', fillVar, opts.color);
    this._emitStyledAttribute(group.element, 'opacity', '--gjs-composite-motif-opacity', String(opts.opacity || 0.3));
    this._addPart(group.element, 'highlight', `highlight-${motifSlug}`);

    const doc = group.element.ownerDocument;
    let clipCounter = 0;
    const applyClip = (el, clipRect) => {
      if (!clipRect) return;
      const id = `gjs-motif-clip-${Date.now().toString(36)}-${clipCounter++}`;
      const clipPath = doc.createElementNS(SVGNS, 'clipPath');
      clipPath.setAttribute('id', id);
      const rect = doc.createElementNS(SVGNS, 'rect');
      rect.setAttribute('x', clipRect.x); rect.setAttribute('y', clipRect.y);
      rect.setAttribute('width', clipRect.width); rect.setAttribute('height', clipRect.height);
      clipPath.appendChild(rect);
      group.appendChild(clipPath);
      el.setAttribute('clip-path', `url(#${id})`);
    };

    for (const item of items) {
      let el;
      if (item.kind === 'circle') {
        el = doc.createElementNS(SVGNS, 'circle');
        el.setAttribute('cx', item.cx); el.setAttribute('cy', item.cy); el.setAttribute('r', item.r);
        el.setAttribute('stroke', 'none');
      } else if (item.kind === 'path') {
        el = doc.createElementNS(SVGNS, 'path');
        el.setAttribute('d', item.d);
        if (item.transform) el.setAttribute('transform', item.transform);
        el.setAttribute('stroke', 'none');
      } else if (item.kind === 'rect') {
        el = doc.createElementNS(SVGNS, 'rect');
        el.setAttribute('x', item.x); el.setAttribute('y', item.y);
        el.setAttribute('width', item.width); el.setAttribute('height', item.height);
        el.setAttribute('rx', String(opts.cornerRadius || 8));
        el.setAttribute('stroke', 'none');
      } else if (item.kind === 'neck') {
        el = doc.createElementNS(SVGNS, 'line');
        el.setAttribute('x1', item.x1); el.setAttribute('y1', item.y1);
        el.setAttribute('x2', item.x2); el.setAttribute('y2', item.y2);
        el.setAttribute('stroke-width', item.width);
        el.setAttribute('stroke-linecap', 'round');
      } else {
        continue;
      }
      this._addPart(el, 'highlight', `highlight-${motifSlug}`);
      applyClip(el, item.clip);
      group.appendChild(el);
    }

    container.sendToBack(group);
  }

  renderResidueBadge(container, position, text, corner, opts) {
    const { x, y } = cornerXY(position, corner, opts.offset || 2);
    const label = container.text ? container.text(x, y, text) : null;
    if (!label) return;

    if (opts.kind === 'branch-label') {
      this._emitStyledAttribute(label, 'fill', '--gjs-composite-branch-label-color', opts.color || this.theme.branchLabelColor);
      this._emitStyledAttribute(label, 'fontSize', '--gjs-composite-branch-label-font-size', (opts.fontSize || 12) + 'px');
      this._emitStyledAttribute(label, 'fontFamily', '--gjs-composite-branch-label-font-family', opts.fontFamily || this.theme.branchLabelFontFamily);
      this._emitStyledAttribute(label, 'fontWeight', '--gjs-composite-branch-label-font-weight', opts.fontWeight || this.theme.branchLabelFontWeight);
      this._addPart(label, 'branch-label', `branch-label-${text}`);
    } else if (opts.kind === 'count') {
      this._emitStyledAttribute(label, 'fill', '--gjs-composite-count-badge-color', opts.color || this.theme.countBadgeColor);
      this._emitStyledAttribute(label, 'fontSize', '--gjs-composite-count-badge-font-size', (opts.fontSize || 10) + 'px');
      this._addPart(label, 'count-badge');
    } else if (opts.kind === 'significance') {
      this._addPart(label, 'significance-badge');
    }
  }

  setResidueFill(icon, fillSpec) {
    if (!icon || !icon.element) return;
    const el = icon.element;

    if (fillSpec.type === 'desaturated') {
      const opacity = this.theme.saturationMinOpacity + (1 - this.theme.saturationMinOpacity) * fillSpec.saturation;
      this._emitStyledAttribute(el, 'fillOpacity', '--gjs-composite-residue-opacity', String(opacity));
      el.setAttribute('data-fill-type', 'desaturated');
      el.setAttribute('data-saturation', String(fillSpec.saturation));
    } else if (fillSpec.type === 'diverging') {
      const color = resolveColormap(fillSpec.colormap, fillSpec.value, fillSpec.range);
      this._emitStyledAttribute(el, 'fill', '--gjs-composite-diverging-fill', color);
      el.setAttribute('data-fill-type', 'diverging');
    } else if (fillSpec.type === 'solid' && fillSpec.color) {
      this._emitStyledAttribute(el, 'fill', '--gjs-composite-residue-fill', fillSpec.color);
      el.style.fillOpacity = String(fillSpec.opacity != null ? fillSpec.opacity : 1);
    }
  }

  setResidueStroke(icon, strokeSpec) {
    if (!icon || !icon.element || !strokeSpec) return;
    const el = icon.element;

    if (strokeSpec.type === 'solid') {
      this._emitStyledAttribute(el, 'stroke', '--gjs-composite-sig-stroke-color', strokeSpec.color);
      this._emitStyledAttribute(el, 'strokeWidth', '--gjs-composite-sig-stroke-width', strokeSpec.width + 'px');
      this._addPart(el, 'residue-significant');
    } else if (strokeSpec.type === 'dashed') {
      this._emitStyledAttribute(el, 'stroke', '--gjs-composite-nonsig-stroke-color', strokeSpec.color);
      el.style.strokeDasharray = this.theme.nonSignificantStrokeDash;
      this._addPart(el, 'residue-not-significant');
    }
  }
}

class CanvasCompositeRendererClass extends CompositeMixin(CanvasRenderer) {
  renderArc(container, position, opts) {
    const ctx = this.element && this.element.context;
    if (!ctx) return;

    const cx = position.x + position.width / 2;
    const cy = opts.direction === 'up' ? position.y : position.y + position.height;
    const r  = position.width * this.theme.arcRadiusFactor;
    const startAngle   = opts.direction === 'up' ? Math.PI : 0;
    const endAngle     = opts.direction === 'up' ? 2 * Math.PI : Math.PI;
    const ccw = false;

    if (opts.style === 'fill') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAngle, endAngle, ccw);
      ctx.strokeStyle = opts.color;
      ctx.globalAlpha = 0.2;
      ctx.lineWidth = opts.strokeWidth || 3;
      ctx.stroke();
      ctx.restore();

      const span = endAngle - startAngle;
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAngle, startAngle + span * opts.fillFraction, ccw);
      ctx.strokeStyle = opts.color;
      ctx.lineWidth = opts.strokeWidth || 3;
      if (opts.strokeStyle === 'dashed') ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, r, startAngle, endAngle, ccw);
      ctx.strokeStyle = opts.color;
      ctx.lineWidth = this.theme.arcMinThickness + (this.theme.arcMaxThickness - this.theme.arcMinThickness) * opts.fillFraction;
      ctx.stroke();
    }
  }

  renderArcThickness(container, position, opts) {
    const ctx = this.element && this.element.context;
    if (!ctx) return;

    const cx = position.x + position.width / 2;
    const cy = position.y + 0.5 * position.height;
    const r  = position.width * this.theme.arcRadiusFactor;

    const toInternal = (a) => Math.PI / 2 - a;
    const arcStart  = opts.arcStart  ?? Math.PI;
    const arcLength = opts.arcLength ?? Math.PI;
    const startAngle = toInternal(arcStart);
    const endAngle   = toInternal(arcStart + arcLength);  // < startAngle (add = clockwise, see svgSectorPathFraction)

    const minT = opts.minThickness ?? this.theme.arcMinThickness;
    const maxT = opts.maxThickness ?? this.theme.arcMaxThickness;

    const wedgeOuter = r + maxT / 2;
    const wedgeInner = r - minT / 2;

    // Canvas' y axis points down like SVG's, and startAngle > endAngle here,
    // so the short way round from start to end is the decreasing-angle (anticlockwise=true) direction.
    const sector = (outerR, innerR) => {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, endAngle, true);
      ctx.arc(cx, cy, innerR, endAngle, startAngle, false);
      ctx.closePath();
    };

    ctx.save();
    ctx.fillStyle = opts.color;
    ctx.strokeStyle = 'black';
    ctx.lineWidth = 0.5;
    ctx.globalAlpha = 0.15;
    sector(wedgeOuter, wedgeInner);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (opts.fillFraction > 0) {
      const outerR = wedgeInner + (wedgeOuter - wedgeInner) * opts.fillFraction;
      ctx.save();
      ctx.fillStyle = opts.color;
      sector(outerR, wedgeInner);
      ctx.fill();
      ctx.restore();
    }
  }

  renderWedge(container, position, opts) {
    const ctx = this.element && this.element.context;
    if (!ctx) return;

    const cx = position.x + position.width / 2;
    const cy = position.y + position.height / 2;
    const r  = position.width * this.theme.wedgeLengthFactor;
    const halfAngle = (this.theme.wedgeAngleWidth || Math.PI / 6) / 2;
    const centerAngle = WEDGE_DIRECTION_ANGLE[opts.direction] ?? WEDGE_DIRECTION_ANGLE.down;

    const pieSlice = (radius) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, centerAngle - halfAngle, centerAngle + halfAngle, false);
      ctx.closePath();
    };

    // Ghost: full-size outline, so you can see how much of the wedge is filled in.
    ctx.save();
    ctx.fillStyle = opts.color;
    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = 'black';
    ctx.lineWidth = 0.5;
    pieSlice(r);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (opts.fillFraction > 0) {
      ctx.save();
      ctx.fillStyle = opts.color;
      pieSlice(r * opts.fillFraction);
      ctx.fill();
      ctx.restore();
    }
  }

  highlightShapeFor(container, residue, pos, padding) {
    const entry = this.symbols && this.symbols[residue.identifier.toLowerCase()];
    const rawShape = entry && entry.paths && entry.paths[0];
    if (!rawShape) return null;
    return iconShapeDescriptor(rawShape, pos, padding);
  }

  renderHighlightBackground(container, items, opts) {
    const ctx = this.element && this.element.context;
    if (!ctx || !items || items.length === 0) return;

    const r = opts.cornerRadius || 8;

    // One subpath per residue/edge inside a single fill() call, so same-colour
    // overlaps (e.g. a neck meeting a residue shape) don't visibly darken —
    // nonzero-winding fill paints the union once, not once per subpath.
    // ('path'-kind items need their own local transform to position icon-space
    // coordinates, so those are drawn — and clipped, when shared — separately.)
    const addSimpleShape = (item) => {
      if (item.kind === 'circle') {
        ctx.moveTo(item.cx + item.r, item.cy);
        ctx.arc(item.cx, item.cy, item.r, 0, Math.PI * 2);
      } else if (item.kind === 'rect') {
        const { x, y, width: w, height: h } = item;
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      } else if (item.kind === 'neck') {
        // A thick line as a filled capsule (two round caps), not a stroke —
        // so it shares this fill() call instead of its own separate blend.
        const dx = item.x2 - item.x1, dy = item.y2 - item.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len * item.width / 2, ny = dx / len * item.width / 2;
        const a1 = Math.atan2(ny, nx), a2 = Math.atan2(-ny, -nx);
        ctx.moveTo(item.x1 + nx, item.y1 + ny);
        ctx.lineTo(item.x2 + nx, item.y2 + ny);
        ctx.arc(item.x2, item.y2, item.width / 2, a1, a2, false);
        ctx.lineTo(item.x1 - nx, item.y1 - ny);
        ctx.arc(item.x1, item.y1, item.width / 2, a2, a1, false);
        ctx.closePath();
      }
    };

    ctx.save();
    ctx.globalAlpha = opts.opacity || 0.3;
    ctx.fillStyle = opts.color;
    ctx.beginPath();
    for (const item of items) {
      if (item.kind === 'path' || item.clip) continue;
      addSimpleShape(item);
    }
    ctx.fill();
    ctx.restore();

    for (const item of items) {
      if (item.kind !== 'path' && !item.clip) continue;
      ctx.save();
      if (item.clip) {
        ctx.beginPath();
        ctx.rect(item.clip.x, item.clip.y, item.clip.width, item.clip.height);
        ctx.clip();
      }
      ctx.globalAlpha = opts.opacity || 0.3;
      ctx.fillStyle = opts.color;
      if (item.kind === 'path') {
        ctx.translate(item.tx, item.ty);
        ctx.scale(item.sx, item.sy);
        ctx.translate(50, 50);
        ctx.scale(item.padScale, item.padScale);
        ctx.translate(-50, -50);
        ctx.fill(new Path2D(item.d));
      } else {
        ctx.beginPath();
        addSimpleShape(item);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  renderResidueBadge(container, position, text, corner, opts) {
    const ctx = this.element && this.element.context;
    if (!ctx) return;

    const { x, y } = cornerXY(position, corner, opts.offset || 2);
    const fontSize   = opts.fontSize || 12;
    const fontFamily = opts.fontFamily || 'sans-serif';
    const fontWeight = opts.fontWeight || 'normal';
    ctx.save();
    ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
    ctx.fillStyle = opts.color || '#222';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  setResidueFill(icon, fillSpec) {
    if (!icon) return;
    if (!this._pendingFills) this._pendingFills = new Map();
    this._pendingFills.set(icon, fillSpec);
  }

  setResidueStroke(icon, strokeSpec) {
    if (!icon) return;
    if (!this._pendingStrokes) this._pendingStrokes = new Map();
    this._pendingStrokes.set(icon, strokeSpec);
  }
}

export const SVGCompositeRenderer    = SVGCompositeRendererClass;
export const CanvasCompositeRenderer = CanvasCompositeRendererClass;
