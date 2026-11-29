'use strict';

import HatchingSVGCanvas from '../Hatching/HatchingSVGCanvas.js';
import ROUTED_GOTHIC_BASE64, { ROUTED_GOTHIC_NARROW_HALF_ITALIC_BASE64 } from './fonts/routedGothicFont.js';

// The Fiziko style's canvas: HatchingSVGCanvas's drawing machinery plus the
// Routed Gothic fonts. Only Fiziko loads these (165 KB of base64); the other
// hatching styles build on HatchingSVGCanvas with their own fonts.

// Base64-embedded (fonts/routedGothicFont.js) rather than referenced by
// URL, so an exported SVG (Save SVG/Preview SVG) stays self-contained -
// no dependency on the viewer having this font installed, or on the app's
// own asset host still being reachable later. Falls back to ordinary
// system fonts if the embedded font ever fails to parse/load.
const FIZIKO_FONT_FAMILY = "'Routed Gothic', Helvetica, Verdana, Arial, Sans-serif";

// Used for linkage/anomer labels ("b1-4" etc.) - narrow + half-italic
// matches the conventional italic styling of anomeric configuration
// annotations in glycan diagrams, and distinguishes them from the
// residue-name labels above at a glance.
const FIZIKO_LABEL_FONT_FAMILY = "'Routed Gothic Narrow Half Italic', Helvetica, Verdana, Arial, Sans-serif";

class FizikoSVGCanvas extends HatchingSVGCanvas {
  // SVGCanvas only copies symbols on demand for classes with their *own*
  // LAZY_SYMBOLS, so each subclass restates it (HatchingSVGCanvas's draws
  // through findSymbol, which this class doesn't change).
  static get LAZY_SYMBOLS() {
    return true;
  }

  get fontFamily() {
    return FIZIKO_FONT_FAMILY;
  }

  get labelFontFamily() {
    return FIZIKO_LABEL_FONT_FAMILY;
  }

  buildFontFaceCSS() {
    return `@font-face {
      font-family: 'Routed Gothic';
      src: url(data:font/truetype;charset=utf-8;base64,${ROUTED_GOTHIC_BASE64}) format('truetype');
    }
    @font-face {
      font-family: 'Routed Gothic Narrow Half Italic';
      src: url(data:font/truetype;charset=utf-8;base64,${ROUTED_GOTHIC_NARROW_HALF_ITALIC_BASE64}) format('truetype');
    }`;
  }
}

export default FizikoSVGCanvas;
