/*global */
'use strict';
import debug from './Debug.js';

import SVGCanvas from './SVGCanvas.js';

import Renderer from './Renderer.js';

import SYMBOLS_DEF from '../sugars.svg';

const module_string='glycanjs:svgrenderer';

const log = debug(module_string);

const container_symbol = Symbol('document_container');

const SCALE = 100;

const GLYCANJSNS = 'https://glycocode.com/glycanjs';

const supported_events = 'mousemove mousedown mouseup click touchstart touchend touchmove drop dragover';

const PRECISION = 1;

const DEFAULT_PADDING= { side: 1, top: 1 };

const str = (num) => num.toFixed(PRECISION);

const upgrade_symbol_elements = (canvas,symbols) => {
  let icons = canvas.ownerDocument.createElement('div');
  icons.innerHTML = symbols.replace(/<\?.*\?>/,'');

  let ids = [...icons.querySelectorAll('defs symbol')].map( el => el.getAttribute('id'));
  for (let symbol of canvas.querySelectorAll('symbol')) {
    if (ids.indexOf(symbol.getAttribute('id')) >= 0) {
      symbol.parentNode.removeChild(symbol);
    }
  }
  for (let defs of icons.querySelectorAll('defs')) {
    canvas.appendChild(defs);
  }
};

const use_css_variables = (canvas) => {
  // data-fixed-fill opts a shape out of --fill-color theming (e.g. the
  // white background of FragmentRenderer's ring hexagons, whose icons get
  // --fill-color set to the fragment colour).
  for (let shape of canvas.querySelectorAll('symbol *[fill]:not([data-fixed-fill])')) {
    let fill = shape.getAttribute('fill');
    let strokeWidth = shape.getAttribute('stroke-width');
    let stroke = shape.getAttribute('stroke');
    if (fill) {
      shape.style.fill = `var(--fill-color,${fill})`;
    }
    if (strokeWidth) {
      shape.style.strokeWidth = `var(--stroke-width,${strokeWidth})`;
    }
    if (stroke) {
      // Deliberately a different variable from the linkage line's
      // --stroke-color below: sviewer's lite.js has a `:hover` rule on
      // residues that sets --stroke-color to highlight the LINKAGE LINE
      // when a residue is hovered. Icon shapes (this loop) also carry a
      // `glycanjs:location` attribute, matching that same hover selector -
      // sharing --stroke-color here meant hovering an icon also tinted its
      // own outline, not just the line. --icon-stroke-color keeps icon
      // outlines themable independently without that bleed-through.
      shape.style.stroke = `var(--icon-stroke-color,${stroke})`;
    }
  }
  for (let line of canvas.querySelectorAll('g[*|location] line')) {
    let strokeWidth = line.getAttribute('stroke-width');
    let stroke = line.getAttribute('stroke');
    if (strokeWidth) {
      line.style.strokeWidth = `var(--stroke-width,${strokeWidth})`;
    }
    if (stroke) {
      line.style.stroke = `var(--stroke-color,${stroke})`;
    }
  }
};

// Parsing sugars.svg (~45 KB) was the single biggest cost of creating a
// renderer: one DOMParser pass per AppendSymbols call, i.e. per glycan on a
// page full of small glycans. Parse (and apply the CSS variables) once per
// distinct symbol string, then each canvas only pays for a deep clone.
// Keyed by string content, so a re-fetched copy of the same file still hits.
const parsed_symbols_cache = new Map();

const parsed_symbols_template = (symbols_string) => {
    let template = parsed_symbols_cache.get(symbols_string);
    if (! template) {
        const doc = (new DOMParser()).parseFromString(symbols_string, 'image/svg+xml');
        template = doc.createElementNS('http://www.w3.org/2000/svg', 'defs');
        for (let symbol of doc.querySelectorAll('svg defs > *')) {
            template.appendChild(symbol);
        }
        use_css_variables(template);
        parsed_symbols_cache.set(symbols_string, template);
    }
    return template;
};

const wire_canvas_events = function(canvas,callback) {
  for (let target of supported_events.split(' ')) {
    canvas.addEventListener( target, callback, { passive: true, capture: true } );
  }
};

const handle_events = function(svg,event) {
  const ROTATE = this.rotate;
  if (event.clientX) {
    var pt=svg.createSVGPoint();
    pt.x=event.clientX;
    pt.y=event.clientY;
    let transformed = pt.matrixTransform(svg.getScreenCTM().inverse());
    let xpos = transformed.x / SCALE;
    let ypos = transformed.y / SCALE;
    event.sugarX = ROTATE ? ((-1*ypos) + 1) : xpos;
    event.sugarY = ROTATE ? xpos : ypos;
  }
};

let StaticSVGRenderer;

class SVGRenderer extends Renderer {
  constructor(container,layout) {
    log('SVGRenderer');
    super(container,layout);

    if (container && layout) {
      this[container_symbol] = container;
      this.element = this.createCanvas(container);
      this.element.canvas.setAttribute('xmlns:glycanjs',GLYCANJSNS);
      wire_canvas_events(this.element.canvas, handle_events.bind(this,this.element.canvas), {passive:true, capture: false } );
    }

  }

  // Overridable so a subclass can swap in a differently-drawing SVGCanvas
  // subclass (Fiziko/Heraldic's textured canvases, or an external package
  // like rough-glycan.js's hand-drawn one) while still getting the
  // glycanjs namespace and mouse/touch event wiring set up right above -
  // SVGCanvas's constructor always creates and appends a brand-new
  // <svg>/<symbol>, so building one outside this constructor and discarding
  // the one created here (the previous workaround, e.g. FizikoSVGRenderer.js
  // before this existed) left two SVG roots in the container and couldn't
  // re-attach this class's event wiring, which is private to this file.
  createCanvas(container) {
    return new SVGCanvas(container);
  }

  get exports() {
    return [{ format: 'png' }, { format: 'svg' }];
  }

  static get SYMBOLS() {
    return SYMBOLS_DEF;
  }


  static get GLOBAL_SCALE() {
    return SCALE;
  }

  static async AppendSymbols(element,SYMBOLS_STRING=this.SYMBOLS) {

    if (element instanceof SVGRenderer) {
      element = element.element.canvas;
    }

    const symbols_string = await Promise.resolve(SYMBOLS_STRING);
    const template = parsed_symbols_template(symbols_string);

    // A renderer canvas that copies symbols on demand (see SVGCanvas.js)
    // only needs to know about the set. Anything else - an icon palette,
    // a bare <defs>, a canvas class that hasn't opted in - gets it all.
    const lazy_canvas = SVGCanvas.lazyCanvasFor(element);
    if (lazy_canvas) {
      lazy_canvas.addSymbolSource(template);
      return;
    }

    const copy = element.ownerDocument.importNode(template, true);

    if (element instanceof SVGDefsElement) {
      // Caller-supplied <defs> may already hold other symbols - keep the
      // old behaviour of re-applying the CSS variables over all of it.
      element.append(...copy.childNodes);
      use_css_variables(element);
    } else {
      element.appendChild(copy);
    }

  }

  static fromSVGElement(element,sugar_class) {
    let renderer = new StaticSVGRenderer();
    renderer[container_symbol] = element.parentNode;
    renderer.element = new SVGCanvas(element);

    renderer.element.canvas = element;

    upgrade_symbol_elements(element,SVGRenderer.SYMBOLS);
    use_css_variables(element);

    wire_canvas_events(element, handle_events.bind(renderer,element), { passive:true, capture:false } );
    let sugar_elements = element.querySelectorAll('g');
    for (let group of sugar_elements) {
      if (! group.hasAttribute('glycanjs:sequence')) {
        continue;
      }
      let sugar = new sugar_class();
      sugar.sequence = group.getAttribute('glycanjs:sequence');
      renderer.addSugar(sugar);
      renderer.rendered.set(sugar,renderer.element.group(group));
      for (let icon of group.querySelectorAll('use')) {
        if ( ! icon.hasAttribute('glycanjs:location') ) {
          continue;
        }
        let rendered_data = { residue: { element: icon } };
        if (icon.parentNode !== group) {
          group.appendChild(icon);
        }
        renderer.rendered.set( sugar.locate_monosaccharide(icon.getAttribute('glycanjs:location')), rendered_data );
      }
      for (let link of group.querySelectorAll('g')) {
        if ( ! link.hasAttribute('glycanjs:location') ) {
          continue;
        }
        if (link.parentNode !== group) {
          group.appendChild(link);
          renderer.element.sendToBack(link);
        }
        let rendered_data = renderer.rendered.get( sugar.locate_monosaccharide(link.getAttribute('glycanjs:location')) );
        if ( ! rendered_data ) {
          console.log('ERROR loading linkage for ',sugar.sequence,'missing residue at',link.getAttribute('glycanjs:location'));
          continue;
        }
        rendered_data.linkage = link;
      }
    }
    return renderer;
  }

  resetTags() {
    for (let sugar of this.sugars) {
      let container = this.rendered.get(sugar);
      if (container.tagGroup) {
        for (let el of [...container.tagGroup.element.childNodes]) {
          container.appendChild(el);
        }
      }
    }
  }

  setupContainer(container,sugar) {
    const canvas = this.element;

    if ( ! container ) {
      container = canvas.group();
      container.setAttributeNS(null,'pointer-events','none');
      this.rendered.set(sugar,container);
    }

    container.setAttributeNS(GLYCANJSNS,'glycanjs:sequence',sugar.sequence);

    if (this.groupTag && ! container.tagGroup) {
      container.tagGroup = container.group();
      container.tagGroup.element.setAttribute('class','tagged');
    }

    // Move all nodes out of the group
    if (container.tagGroup) {
      for (let el of container.tagGroup.element.childNodes) {
        container.appendChild(el);
      }
      let tag_element_style = container.tagGroup.element.ownerDocument.defaultView.getComputedStyle(container.tagGroup.element);
      if (tag_element_style) {
        let zindex = tag_element_style.getPropertyValue('--zindex').trim() || 0;
        zindex = parseInt(zindex);
        let parent = container.tagGroup.element.parentElement;
        if (zindex < 0) {
          parent.insertBefore(container.tagGroup.element, parent.firstChild);
        }
        if (zindex > 0) {
          parent.insertBefore(container.tagGroup.element, null);
        }
      }
    }
    return container;
  }

  renderLinkageGroup(canvas,sugar,residue) {
    let group = canvas.group();
    const location = sugar.location_for_monosaccharide(residue);
    group.element.setAttributeNS(GLYCANJSNS,'glycanjs:location',location);
    group.element.setAttribute('part',`linkage_${location}`);
    return group;
  }

  renderLinkageLabel(canvas,x,y,text,ROTATE,short_axis_pos,LTR) {
    let label = canvas.text( x, y, text );
    label.setAttribute('font-size',str(Math.floor(SCALE/3)));
    label.firstChild.setAttribute('dy','0.75em');

    if (! ROTATE && short_axis_pos < 0) {
      label.setAttribute('text-anchor','end');
    }

    if ( ROTATE && LTR ) {
      label.setAttribute('text-anchor','end');
    }

    if (ROTATE && short_axis_pos < 0) {
      label.firstChild.setAttribute('dy','0em');
    }
    return label;
  }

  removeRendered(elements) {
    if (elements.residue) {
      elements.residue.element.parentNode.removeChild(elements.residue.element);
    }
    if (elements.linkage) {
      if (elements.linkage.element) {
        elements.linkage.element.parentNode.removeChild(elements.linkage.element);
      } else {
        elements.linkage.parentNode.removeChild(elements.linkage);
      }
    }
  }

  renderIcon(container,identifier,residue,sugar,rotation=0) {
    let symbol_prefix = this.icon_prefix ? `${this.icon_prefix}_` : '';
    // `rotation` is the angle setIconPosition will apply to this icon's own
    // transform once position is known - plain SVGCanvas.use() ignores the
    // extra argument, but FizikoSVGCanvas.use() needs it to counter-rotate
    // texture/hatch angles so they stay screen-aligned regardless of a
    // residue's own rotation (see FizikoSVGCanvas.js).
    let icon = container.use(`#${symbol_prefix}${identifier}`,0,0,1,1,rotation);
    const location = sugar.location_for_monosaccharide(residue);
    icon.setAttributeNS(GLYCANJSNS,'glycanjs:identifier',residue.identifier);
    icon.setAttributeNS(GLYCANJSNS,'glycanjs:location', location );
    icon.setAttributeNS(GLYCANJSNS,'glycanjs:parent', residue.parent ? sugar.location_for_monosaccharide(residue.parent) : '');

    icon.setAttribute('part',`residue_location_${location}`);

    return {element: icon };
  }

  setIconPosition(icon,x,y,width,height,rotate) {
    let rotate_str = '';
    if (rotate !== 0) {
      rotate_str = `rotate(${str(rotate)},${str(x + width/2)},${str(y + height/2)})`;
    }

    let transform = `${rotate_str} translate(${str(x)},${str(y)}) scale(${str(width)},${str(height)})`;
    icon.element.setAttribute('transform',transform);
  }

  screenCoordinatesFromLayout(layout) {
    let svg = this.element.canvas;
    var pt=svg.createSVGPoint();
    let xend = layout.x + layout.width;
    let yend = layout.y + layout.height;
    pt.x=layout.x*SCALE;
    pt.y=layout.y*SCALE;
    let transformed = pt.matrixTransform(svg.getScreenCTM());
    layout.x = transformed.x;
    layout.y = transformed.y;
    pt.x=xend*SCALE;
    pt.y=yend*SCALE;
    transformed = pt.matrixTransform(svg.getScreenCTM());
    layout.width = transformed.x - layout.x;
    layout.height = transformed.y - layout.y;
    return layout;
  }

  scaleToFit(padding=DEFAULT_PADDING) {
    let svg = this.element.canvas;
    let bb=svg.getBBox();
    let bbx=bb.x-(SCALE*padding.side);
    let bby=bb.y-(SCALE*padding.top);
    let bbw=bb.width+(2*SCALE*padding.side);
    let bbh=bb.height+(2*SCALE*padding.top);
    let vb=[bbx,bby,bbw,bbh];
    svg.setAttribute('viewBox', vb.join(' ') );
    svg.setAttribute('preserveAspectRatio','xMidYMid meet');
  }

}

StaticSVGRenderer = class extends SVGRenderer {

  layoutFor(residue) {
    let {x,y,width,height} = this.rendered.get(residue).residue.element.getBoundingClientRect();
    return {x,y,width,height};
  }

  screenCoordinatesFromLayout(layout) {
    return layout;
  }
};


SVGRenderer.DEFAULT_PADDING = DEFAULT_PADDING;

export { use_css_variables };

export default SVGRenderer;