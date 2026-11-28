/*global QUnit*/

import SVGRenderer from '../../js/SVGRenderer';
import CanvasRenderer from '../../js/CanvasRenderer';
import WobbleCanvasRenderer from '../../js/WobbleCanvasRenderer';
import Renderer from '../../js/Renderer';

QUnit.module('Renderers advertise what they can export', {
});

const formats = (renderer) => renderer.exports.map((e) => e.format);

QUnit.test( 'Each base renderer lists its formats, with no custom export by default' , function( assert ) {
  // prototypes are enough: exports/exportAs don't touch any instance state
  assert.deepEqual(formats(SVGRenderer.prototype), ['png', 'svg'], 'SVG: png + svg');
  assert.deepEqual(formats(CanvasRenderer.prototype), ['png'], 'Canvas: png only');
  assert.deepEqual(formats(WobbleCanvasRenderer.prototype), ['png', 'video'], 'Wobble: png + video');
  assert.deepEqual(formats(Renderer.prototype), [], 'base: nothing');
  assert.equal(SVGRenderer.prototype.exportAs('svg'), null, 'default export');
});
