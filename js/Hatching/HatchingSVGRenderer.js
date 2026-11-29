'use strict';

import SVGRenderer from '../SVGRenderer.js';
import HatchingSVGCanvas from './HatchingSVGCanvas.js';

import SYMBOLS_DEF from '../../sugars.svg';


// Base renderer for the textured "ink" styles (Fiziko, Heraldic, Ukiyo-e,
// Haeckel, and external ones such as neon-glycan.js's neon). SVGRenderer.js's createCanvas()
// hook (added for exactly this - swap in a differently-drawing SVGCanvas
// subclass while still getting the base constructor's glycanjs namespace
// and mouse/touch event wiring) does the canvas swap; this class just needs
// the symbol set loaded afterward, which SVGRenderer's own constructor has
// no reason to know about.
class HatchingSVGRenderer extends SVGRenderer {
  constructor(container, layout) {
    super(container, layout);
    if (container && layout) {
      // The canvas copies symbols on demand, so a caller's later
      // appendSymbols() with this same set (sviewer does) costs nothing.
      SVGRenderer.AppendSymbols(this,SYMBOLS_DEF);
    }
  }

  // Overridable so a style subclass (e.g. SNFGHeraldic) can swap in a
  // differently skinned canvas - different embedded font, different
  // texture set - while reusing this constructor's canvas-swap/symbol-
  // loading mechanics as-is.
  createCanvas(container) {
    return new HatchingSVGCanvas(container);
  }
}

export default HatchingSVGRenderer;
