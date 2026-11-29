/*global QUnit*/
'use strict';

import HatchingSVGCanvas from '../../js/Hatching/HatchingSVGCanvas';
import FizikoSVGCanvas from '../../js/Fiziko/FizikoSVGCanvas';
import HatchingSVGRenderer from '../../js/Hatching/HatchingSVGRenderer';
import FizikoSVGRenderer, { SNFGFiziko } from '../../js/Fiziko/FizikoSVGRenderer';
import HeraldicSVGCanvas from '../../js/Heraldic/HeraldicSVGCanvas';

// The Hatching split: the shared canvas embeds no font, Fiziko adds Routed
// Gothic on top, and the other styles no longer inherit it.

const makeContainer = () => document.createElement('div');
const styleOf = (canvas) => canvas.canvas.querySelector('style').textContent;

QUnit.module('Test the Hatching/Fiziko font split', {
});

QUnit.test('HatchingSVGCanvas embeds no font and uses a system stack', function(assert) {
  const canvas = new HatchingSVGCanvas(makeContainer());
  assert.equal(styleOf(canvas), '', 'no @font-face');
  assert.notOk(/Routed Gothic/.test(canvas.fontFamily), 'no Routed Gothic in fontFamily');
  assert.notOk(/Routed Gothic/.test(canvas.labelFontFamily), 'no Routed Gothic in labelFontFamily');
});

QUnit.test('FizikoSVGCanvas adds Routed Gothic', function(assert) {
  const canvas = new FizikoSVGCanvas(makeContainer());
  assert.ok(canvas instanceof HatchingSVGCanvas, 'extends HatchingSVGCanvas');
  assert.ok(/font-family: 'Routed Gothic'/.test(styleOf(canvas)), 'embeds Routed Gothic');
  assert.ok(/font-family: 'Routed Gothic Narrow Half Italic'/.test(styleOf(canvas)), 'embeds the label variant');
  assert.ok(canvas.fontFamily.startsWith("'Routed Gothic'"), 'fontFamily');
});

QUnit.test('FizikoSVGCanvas still copies symbols lazily', function(assert) {
  const canvas = new FizikoSVGCanvas(makeContainer());
  assert.ok(Object.prototype.hasOwnProperty.call(FizikoSVGCanvas, 'LAZY_SYMBOLS'), 'own LAZY_SYMBOLS');
  assert.equal(HatchingSVGCanvas.lazyCanvasFor(canvas.canvas), canvas, 'registered as a lazy canvas');
});

QUnit.test('Heraldic no longer carries Routed Gothic', function(assert) {
  const canvas = new HeraldicSVGCanvas(makeContainer());
  assert.ok(canvas instanceof HatchingSVGCanvas, 'extends HatchingSVGCanvas');
  assert.notOk(canvas instanceof FizikoSVGCanvas, 'not a FizikoSVGCanvas');
  assert.notOk(/Routed Gothic/.test(styleOf(canvas)), 'no Routed Gothic');
});

QUnit.test('Fiziko renderers sit on HatchingSVGRenderer and keep GLOBAL_SCALE', function(assert) {
  assert.ok(FizikoSVGRenderer.prototype instanceof HatchingSVGRenderer, 'FizikoSVGRenderer extends HatchingSVGRenderer');
  assert.ok(SNFGFiziko.prototype instanceof FizikoSVGRenderer, 'SNFGFiziko extends FizikoSVGRenderer');
  assert.ok(HatchingSVGRenderer.GLOBAL_SCALE > 0, 'GLOBAL_SCALE reachable');
  assert.equal(HatchingSVGRenderer.GLOBAL_SCALE, FizikoSVGRenderer.GLOBAL_SCALE, 'same GLOBAL_SCALE');
});
