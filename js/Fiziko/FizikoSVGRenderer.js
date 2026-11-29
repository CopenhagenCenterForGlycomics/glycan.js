'use strict';

import HatchingSVGRenderer from '../Hatching/HatchingSVGRenderer.js';
import FizikoSVGCanvas from './FizikoSVGCanvas.js';


// HatchingSVGRenderer with Fiziko's canvas (Routed Gothic labels). The
// Fiziko look itself - its per-residue textures - is SNFGFiziko below.
class FizikoSVGRenderer extends HatchingSVGRenderer {
  createCanvas(container) {
    return new FizikoSVGCanvas(container);
  }
}

const FIZIKO_ANGLE = 40;

const FIZIKO_TEXTURES = {
  'galnac' : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 5, roughness: 1 },
  'glcnac' : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 5, roughness: 1 },
  'neuac' : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 5, roughness: 1 },
  'neugc' : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 5, roughness: 1 },
  'man' : { texture: 'latitude', lightAngle: FIZIKO_ANGLE, axisTilt: 75, rings: 20, roughness: 1 },
  'gal' : { texture: 'longitude', lightAngle: FIZIKO_ANGLE, axisTilt: 75, rings: 14, roughness: 1 },
  'glc' : { texture: 'latitude', lightAngle: FIZIKO_ANGLE, axisTilt: 75, rings: 20, roughness: 1 },
  'glca' : { texture: 'latitude', lightAngle: FIZIKO_ANGLE, rings: 20, roughness: 1 },
  'gala' : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 2, roughness: 1 },
  'idoa' : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 2, roughness: 1 },
  'fuc' : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 3, roughness: 1 },
  'xyl' : { texture: 'latitude', lightAngle: FIZIKO_ANGLE, axisTilt: 75, rings: 30, roughness: 1 },
  'p'   : { texture: 'shaded', lightAngle: FIZIKO_ANGLE, rings: 3, roughness: 1 },
  'rbo' : { texture: 'latitude', lightAngle: FIZIKO_ANGLE, axisTilt: 75, rings: 50, roughness: 1 },
}

class SNFGFiziko extends FizikoSVGRenderer {
  constructor(container, layout) {
    super(container, layout);
    this.element.textureFor = (ref) => {
      const clean_ref = ref.replace(/^#/,'');
      const wanted_texture = FIZIKO_TEXTURES[clean_ref] || { texture: 'shaded' };
      return wanted_texture;
    };
    //this.element.fillOverride = '#000';
  }
}

export { SNFGFiziko };

export default FizikoSVGRenderer;
