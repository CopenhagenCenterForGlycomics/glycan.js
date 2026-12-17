
const C = Symbol('C');
const H = Symbol('H');
const O = Symbol('O');

const N = Symbol('N');
const P = Symbol('P');
const S = Symbol('S');

const NA = Symbol('Na');

import * as DEFAULT_MASS_PROVIDER from './mass_provider.js';
import { MONOSACCHARIDE } from './reference_monosaccharides.js';
import { TracedMonosaccharide } from './Tracing.js';
import monosaccharideData from './data/monosaccharides.js';
import { inchiToTerminii } from './InChITerminii.js';

let CURRENT_MASS_PROVIDER = DEFAULT_MASS_PROVIDER;

CURRENT_MASS_PROVIDER.importSymbols({'C' : C, 'H': H, 'O': O, 'N': N, 'P': P, 'S': S, 'NA': NA });

class RemovableAtom {
  constructor(atom) {
    this.atom = atom;
  }
}

class Derivative {
  #name = '';

  constructor(name) {
    this.#name = name;
  }

  get name() {
    return this.#name;
  }

  can_accept(atoms,position) {
    return true;
  }

  accepts_residue(monosaccharide) {
    return true;
  }

  apply(atoms) {
    return [].concat(atoms);
  }

  reducing_end(atoms) {
    return atoms;
  }

  static Apply(atoms,new_atoms) {
    let result = Array.from(atoms);
    for (let item of new_atoms) {
      if (item instanceof RemovableAtom) {
        let idx = result.indexOf(item.atom);

        if (idx < 0) {
          throw new Error('Cannot remove atom');
        } else {
          result.splice(idx,1);

        }
      } else {
        result.push(item);
      }
    }
    return result;
  }

}

class DerivativeSet {
  #derivatives = [];
  #name = '';

  constructor(name,...derivatives) {
    this.#name = name;
    for (let deriv of derivatives) {
      this.#derivatives.push(deriv);
    }
  }

  get name() {
    return this.#name;
  }

  firstValid(monosaccharide) {
    for (let deriv of this.#derivatives) {
      if (deriv.accepts_residue(monosaccharide)) {
        return deriv;
      }
    }
    return;
  }
}

class NonReducingDerivative extends Derivative {

}

class ReducingEnd extends Derivative {
  calculate_reducing_end(atoms,other_derivative,monosaccharide) {
    let result = super.apply(atoms);
    let other_derivative_atoms = other_derivative.derivative_atoms;
    let reducing_end_atoms = [ ];
    return Derivative.Apply(result, reducing_end_atoms);
  }
}

class ReducingEndFree extends ReducingEnd {
  calculate_reducing_end(atoms,other_derivative,monosaccharide) {
    let result = super.apply(atoms);
    let other_derivative_atoms = other_derivative.derivative_atoms;
    let reducing_end_atoms = [H];
    let mono_ring_atoms = monosaccharide.original ? monosaccharide.original.ring_atoms : monosaccharide.ring_atoms;

    // FIXME - is this actually brittle?
    // The free reducing end really means that
    // you are adding 18 (O+H+H) when underivatised, that caps at the start and the end

    // This code below works, but it is weird that we need to add the other_derivative_atoms here
    // when it doesn't actually have anything to do with a free reducing end.
    // in get atoms() from MonosaccharideMass, it looks like it is being removed again!

    // res = delete_composition(res, REDUCING_END_FREE.calculate_reducing_end([],derivative,this));

    // And the same in FragmentResidue and Fragmentable from Fragmentor.js

    if ((typeof monosaccharide.parent_linkage == 'undefined') || other_derivative.can_accept([O,...mono_ring_atoms].flat(),monosaccharide.parent_linkage)) {
      reducing_end_atoms = reducing_end_atoms.concat(other_derivative_atoms);
    }
    let reducing_and_non_reducing_end_atom_correction = [ O, reducing_end_atoms, [H].concat(other_derivative_atoms) ].flat();
    let reducing_end_value = Derivative.Apply(result, reducing_and_non_reducing_end_atom_correction);
    return reducing_end_value;
  }
}

// FIXME - I am not sure what the correct thing to do with derivatives that do not cleanly apply
// to all H atoms should do here. This code only really works below because permethylation is applied to
// all residues, and doesn't care where the derivatisation occurs on the ring
// If you take the examples of the ethyl ester or ammonia amidation, these
// are only applied to specific positions on the ring, so this will end up adding way too
// much mass

// POSSIBLE SOLUTION - treat the reducing_end_atoms as the atoms at some fictional positions on the ring for Reduced / 2AA / 2AB as apprporiate,
// and test if the derivative can be applied there.
// e.g., reducing_end_atoms = [ [O] , [OH], [OH], [H], [OH] ]

// Add the extra O to the above array so permethylation can be accepted on those elements

// delete([O,O,O], reducing_end_atoms.map( atoms => add_derivative(atoms,-1,other_derivative) ).flat() )


// Permethylation should really be a transformation of the H to CHHH

class ReducingEndReduced extends ReducingEnd {
  calculate_reducing_end(atoms,other_derivative) {
    let result = super.apply(atoms);
    let other_derivative_atoms = other_derivative.derivative_atoms;
    let reducing_end_atoms = [ O, [H].concat(other_derivative_atoms), [H].concat(other_derivative_atoms), [H], [H].concat(other_derivative_atoms) ].flat();
    return Derivative.Apply(result, reducing_end_atoms);
  }
}

class ReducingEnd2AA extends ReducingEnd {
  calculate_reducing_end(atoms,other_derivative) {
    let label = [ C, C, C, C, C, C, C, // C7
                  H, H, H, H, H, H, H, // H7
                  N,
                  O, O ]; // O2

    let result = super.apply(atoms);
    let other_derivative_atoms = other_derivative.derivative_atoms;
    let reducing_end_atoms = [ O, [H].concat(other_derivative_atoms), [H].concat(other_derivative_atoms), [H], delete_composition(label, [O,H]) ].flat();
    return Derivative.Apply(result, reducing_end_atoms);
  }
}

class ReducingEnd2AB extends ReducingEnd {
  calculate_reducing_end(atoms,other_derivative) {
    let label = [ C, C, C, C, C, C, C, // C7
                  H, H, H, H, H, H, H, H, // H8
                  N, N, // N2
                  O ];

    let result = super.apply(atoms);
    let other_derivative_atoms = other_derivative.derivative_atoms;
    let reducing_end_atoms = [ O, [H].concat(other_derivative_atoms), [H].concat(other_derivative_atoms), [H], delete_composition(label, [O,H]) ].flat();
    return Derivative.Apply(result, reducing_end_atoms);
  }
}

// Procainamide: reductive amination like 2AB, net +C13H21N3 (+219.173).
class ReducingEndProcainamide extends ReducingEnd {
    calculate_reducing_end(atoms,other_derivative) {
        let label = [ C, C, C, C, C, C, C, C, C, C, C, C, C, // C13
                      H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, // H21
                      N, N, N, // N3
                      O ];

        let result = super.apply(atoms);
        let other_derivative_atoms = other_derivative.derivative_atoms;
        let reducing_end_atoms = [ O, [H].concat(other_derivative_atoms), [H].concat(other_derivative_atoms), [H], delete_composition(label, [O,H]) ].flat();
        return Derivative.Apply(result, reducing_end_atoms);
    }
}

// RapiFluor-MS: a urea on the glycosylamine, not a reductive amination; net +C17H21N5O
// (+311.175) over the free glycan. Underivatised glycans only.
class ReducingEndRapiFluorMS extends ReducingEnd {
    calculate_reducing_end(atoms) {
        let tag = [ C, C, C, C, C, C, C, C, C, C, C, C, C, C, C, C, C, // C17
                    H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, H, // H21
                    N, N, N, N, N, // N5
                    O ];

        let result = super.apply(atoms);
        let reducing_end_atoms = [ O, H, H, tag ].flat();
        return Derivative.Apply(result, reducing_end_atoms);
    }
}

const make_derivative =(name,accept= v => v,deriv_atoms=[],base=Derivative, acceptance_test = r => true ) => {
  let new_derivative = class extends base {
    constructor() {
      super(name);
    }

    get derivative_atoms() {
      return deriv_atoms;
    }

    accepts_residue(monosaccharide) {
      return acceptance_test(monosaccharide);
    }

    can_accept(atoms,position) {
      return accept(atoms,position);
    }
    apply(atoms) {
      let result = super.apply(atoms);
      return Derivative.Apply(result,deriv_atoms);
    }

  }
  return Object.freeze(new new_derivative());
}

const can_accept_permethylation = (atoms) => {
  return (atoms.indexOf(O) >= 0 && atoms.indexOf(H) >= 0) || (atoms.indexOf(N) >= 0 && atoms.indexOf(H) >= 0);
}

const UNDERIVATISED = make_derivative('Underivatised');
const PERMETHYLATED = make_derivative('Permethylated',can_accept_permethylation,[C,H,H]);

const REDUCING_END_FREE = (Object.freeze(new ReducingEndFree('Free')));

const REDUCING_END_REDUCED = (Object.freeze(new ReducingEndReduced('Reduced')));

const REDUCING_END_2AA = (Object.freeze(new ReducingEnd2AA('2-aminobenzoic acid (2AA)')));

const REDUCING_END_2AB = (Object.freeze(new ReducingEnd2AB('2-aminobenzamide (2AB)')));

const REDUCING_END_PROCAINAMIDE = (Object.freeze(new ReducingEndProcainamide('Procainamide (ProA)')));

const REDUCING_END_RAPIFLUOR_MS = (Object.freeze(new ReducingEndRapiFluorMS('RapiFluor-MS (RFMS)')));

// NeuAc ethyl ester: COOH → COOC₂H₅ on α2,6-linked NeuAc.
// Net mass change: +C₂H₄ (+28.031 Da).
// C1 only (+2C +4H at position 1).
const DERIV_ETHYL_ESTER = make_derivative('Ethyl ester',
  (a, p) => p == 1,
  [C, C, H, H, H, H],
  NonReducingDerivative,
  r => r.monosaccharide === MONOSACCHARIDE.NeuAc && r.parent && r.parent.linkageOf(r) == 6);

// NeuAc ammonia amidation: COOH → CONH₂ on α2,3-linked NeuAc.
// Net mass change: +H +N −O (−0.984 Da).
// C1 only (+1H +1N −1O at position 1).
const DERIV_AMMONIA_AMIDATION = make_derivative('Ammonia amidation',
  (a, p) => p == 1,
  [H, N, new RemovableAtom(O)],
  NonReducingDerivative,
  r => r.monosaccharide === MONOSACCHARIDE.NeuAc && r.parent && r.parent.linkageOf(r) == 3);


// Composite sets for EAP protocol:
// PMID: 31086181
const DERIV_EEA_SIALIC_ACID = Object.freeze(new DerivativeSet('Ethyl esterification protocol with amidation PMID:31086181', DERIV_ETHYL_ESTER, DERIV_AMMONIA_AMIDATION));

// ── SSAP (linkage-specific sialic acid permethylation) derivatives ────────────

// NeuAc 1,7-lactone: intramolecular ester between C1 carboxylate and C7-OH,
// formed selectively on α2,3-linked NeuAc. Net mass change: −H₂O (−18.011 Da).
//
// Three positions are modified:
//   C1 (COOH, 2 oxygens): remove 1 O → ester carbonyl only
//   C7 (OH, 1 oxygen):    remove 1 H → C7-OH loses H into water
//   C9 (HOH, 1 oxygen):   remove 1 H → mass-bookkeeping correction for the
//                          fixed [C,H] base at C1 that cannot be removed via
//                          the terminii model
//
// The O-count in apply() distinguishes C1 (≥2 O) from C7/C9 (1 O).
const DERIV_LACTONE = Object.freeze(new (class extends NonReducingDerivative {
  constructor() { super('Lactone'); }
  accepts_residue(r) {
    return r.monosaccharide === MONOSACCHARIDE.NeuAc && r.parent && r.parent.linkageOf(r) == 3;
  }
  can_accept(atoms, position) {
    return position === 1 || position === 7 || position === 9;
  }
  apply(atoms) {
    const result = super.apply(atoms);
    const removable = result.filter(a => a === O).length >= 2
      ? new RemovableAtom(O)   // C1: lose carboxylate –OH oxygen
      : new RemovableAtom(H);  // C7/C9: lose H
    return Derivative.Apply(result, [removable]);
  }
})());

// NeuAc methyl ester: COOH → COOCH₃ on α2,6-linked NeuAc after permethylation.
// Net mass change: +CH₂ (+14.016 Da).
const DERIV_METHYL_ESTER = make_derivative('Methyl ester',
  (a, p) => p == 1,
  [C, H, H],
  NonReducingDerivative,
  r => r.monosaccharide === MONOSACCHARIDE.NeuAc && r.parent && r.parent.linkageOf(r) == 6);

// NeuAc dimethylamide: COOH → CON(CH₃)₂ on α2,6-linked NeuAc.
// Net mass change: +N +2C +5H −O (+27.047 Da).
const DERIV_DIMETHYL_AMIDE = make_derivative('Dimethyl amide',
  (a, p) => p == 1,
  [N, C, C, H, H, H, H, H, new RemovableAtom(O)],
  NonReducingDerivative,
  r => r.monosaccharide === MONOSACCHARIDE.NeuAc && r.parent && r.parent.linkageOf(r) == 6);

// Composite sets for SSAP protocols:
//   DERIV_SSAP_METHYL     — α2,3 → lactone, α2,6 → methyl ester (standard SSAP)
//   DERIV_SSAP_DIMETHYL   — α2,3 → lactone, α2,6 → dimethylamide (Alley protocol)
// PMID: 28693729
const DERIV_SSAP_METHYL   = Object.freeze(new DerivativeSet('SSAP methyl ester / lactone PMID:28693729',   DERIV_METHYL_ESTER,   DERIV_LACTONE));
const DERIV_SSAP_DIMETHYL = Object.freeze(new DerivativeSet('SSAP dimethylamide / lactone PMID:28693729',  DERIV_DIMETHYL_AMIDE, DERIV_LACTONE));


const parse_atoms = (composition) => {
  if (composition === 'H') {
    return [ H ];
  }
  if (composition === 'O') {
    return [ O ];
  }

  if (composition === 'OH') {
    return [ O, H ];
  }
  if (composition === 'HOH') {
    return [ H, O, H ];
  }
  if (composition === 'OO') {
    return [ O, O ];
  }
  if (composition === 'NH2') {
    return [ N, H, H ];
  }

  if (composition === 'HH') {
    return [ H, H ];
  }

  if (composition === 'CHOHCHHOH') {
    return [ C, H, O, H, C, H, H, O, H ];
  }

  if (composition === 'HOHAc') {
    return [ H,O, H, C, O, C, H, H ];
  }

  if (composition === 'OLac') {
    // O-lactoyl: –O–CH(CH₃)–COOH (C3 substituent in MurNAc)
    return [ O, C, H, C, H, H, H, C, O, O, H ];
  }
  if (composition === 'NHAc') {
    return [ N, H, C, O, C, H, H, H ];
  }
  if (composition === 'NHGc') {
    return [ N, H, C, O, C, H, H, O, H ];
  }
};

const delete_composition = (a,objs) => {
  for (let element of objs) {
    let pos = a.indexOf(element);
    if (pos >= 0) {
      a.splice(pos,1);
    }
  }
  return a;
}

const parse_terminii = (terminii) => {
  let ring = new Map();
  for (let position of terminii.split(';')) {
    if (position.match(/^r/)) {
      ring.set(parseInt( position[1] ) ,  { atoms: [ C, H ].concat( parse_atoms(position.split(':')[1])), reducing: true });
      continue;
    }
    if (position.match(/-/)) {
      ring.set(parseInt( position[0] ) , { atoms: [ C, H ] });
      continue;
    }
    ring.set( parseInt( position[0] ), { atoms: [ C, H ].concat( parse_atoms(position.split(':')[1]) ) });
  }
  Object.freeze(ring);
  return ring;
};

const calculate_a_fragment_composition = (atoms,start,end,sialic=false) => {
  if (sialic && start > 0) {
    start = start + 1;
  }
  if (sialic && end > 0) {
    end = end + 1
  }
  let result = Array.from(atoms);
  let looper = start;
  while(looper < end) {
    result[++looper] = [];
  }
  if (result[1].length > 0) {
    // console.log('Swapping keeping', result.map( (pos,i) => pos.length == 0 ? i : null ));
    result = result.map( (pos,i) => pos.length == 0 ? atoms[i] : []);
  }
  let end_fill_start = sialic? 6 : 5;
  if (end >= end_fill_start) {
    let fill = atoms.length;
    while (fill >= (end_fill_start+1)) {
      if (atoms[fill]) {
        result[fill] = atoms[fill];
      }
      fill = fill - 1;
    }
  }
  return result;
};

const summarise_composition = (composition) => {
  let c = composition.filter( v => v == C).length;
  let n = composition.filter( v => v == N).length;
  let o = composition.filter( v => v == O).length;
  let h = composition.filter( v => v == H).length;
  return { C: c, N: n, O: o, H: h };
}

const log_composition_comparison = function(message,from,to) {
  let messages = [message];
  if (from.C != to.C) {
    messages.push(`C: ${to.C - from.C}`);
  }
  if (from.H != to.H) {
    messages.push(`H: ${to.H - from.H}`);
  }
  if (from.O != to.O) {
    messages.push(`O: ${to.O - from.O}`);
  }

  if (messages.length > 1) {
    console.log(messages.join(' '));
  }

}

const parse_composition = (composition) => {
  let atoms = [];
  for (let part of composition.split(';')) {
    let [atom,number] = part.split(':');
    number = parseInt(number);
    switch (atom) {
    case 'C':
      atom = C;
      break;
    case 'H':
      atom = H;
      break;
    case 'O':
      atom = O;
      break;
    case 'N':
      atom = N;
      break;
    case 'P':
      atom = P;
      break;
    case 'S':
      atom = S;
      break;
    }
    atoms = atoms.concat( Array(number).fill(atom) );
  }
  Object.freeze(atoms);
  return atoms;
};

const load_definitions = () => {
  const parsed = {};
  for (const entry of monosaccharideData) {
    let terminiiStr;
    if (entry.inchi && !entry.terminii) {
      terminiiStr = inchiToTerminii(entry.name, entry.inchi).terminii;
    } else {
      terminiiStr = entry.terminii;
    }
    const definition = {
      name: entry.name,
      ring: parse_terminii(terminiiStr),
      type: entry.type ?? null,
      composition: entry.composition ? parse_composition(entry.composition) : null,
    };
    parsed[entry.name] = Object.freeze(definition);
  }
  return parsed;
};

const MONOSACCHARIDES = load_definitions();

// Substituents (sulfate, phosphate) are groups that take the place of the H
// of an OH or NH on their parent, not sugars: their data entries are 'ion's
// with the group's composition (S: HSO3, P: H2PO3). HSO3 is the sulfate.
const SUBSTITUENT_ALIASES = { HSO3: 'S' };

const get_substituent_group = (identifier) => {
    const def = MONOSACCHARIDES[ SUBSTITUENT_ALIASES[identifier] ?? identifier ];
    return (def && def.type === 'ion' && def.composition) ? def.composition : null;
};

// A substituent adds its group less the H it replaces (sulfate: +SO3), and
// that parent position no longer carries a derivative (e.g. the methyl of
// permethylation), as for a sugar linked there. The group itself is not
// derivatised.
const substituent_atoms = (group, derivative) => {
    const atoms = delete_composition(Array.from(group), [H]);
    const lost_derivative = (derivative.derivative_atoms ?? []).map( atom => new RemovableAtom(atom) );
    return atoms.concat(lost_derivative);
};

const get_prototype_for = (identifier) => {
  let def = MONOSACCHARIDES[ identifier ];
  if (def && def.type) {
    def = MONOSACCHARIDES[ def.type ];
  }
  return def;
}

const add_derivative = (atoms,position,derivative) => {
  let result = Array.from(atoms);
  // FIXME - the derivative should include the H, so that
  // the underivatised atoms includes the H.
  if ( derivative.can_accept(atoms,position) ) {
    result = derivative.apply(atoms) //result.concat( DERIVATISATION_DELTAS.get(derivative) )
  }
  return result;
};

const get_ring_atoms_for = (identifier,derivative=UNDERIVATISED,reducing=true) => {
  let def = get_prototype_for(identifier);
  if (def && def.ring) {
    return Object.freeze(
      Array.from(def.ring.values())
      .filter( val => reducing || (!val.reducing) )
      .map( position => Array.from(position.atoms) )
      .map( (atoms,idx) => add_derivative(atoms,idx+1,derivative) )
      .map( res => Object.freeze(res) )
    );
  }
  return Object.freeze([]);
};

const composition_to_map = (composition) => {
  let comp = new Map();
  for (let symbol of composition) {
    let curr = comp.get(symbol) || 0;
    comp.set(symbol,curr + 1);
  }
  return comp;
}

const composition_to_mass = (composition) => {
  let regular_atoms = composition.filter( atom => !(atom instanceof RemovableAtom));
  let removable_atoms = composition.filter( atom => atom instanceof RemovableAtom ).map( removable => removable.atom );
  regular_atoms = delete_composition(regular_atoms,removable_atoms);
  return Mass.MASS_PROVIDER.composition_to_mass(composition_to_map(regular_atoms));
};

const get_composition_for = (identifier,derivative) => {
  let def = get_prototype_for(identifier);
  if ( ! def ) {
    return Object.freeze([]);
  }
  const base_composition = [O];
  let derivative_composition = get_ring_atoms_for(identifier,derivative,true).flat();
  return [...base_composition, ...derivative_composition ];
};

const ReferenceComposition = (monosaccharide) => {
  return get_composition_for(monosaccharide.identifier, monosaccharide.derivative);
};

// Permethylated masses:
/*
terminii:r1:HOH;2eq:NAc;3eq:OH;4eq:OH;5eq:-;6eq:OH
name:GlcNAc

Skip r1, Then NAc,OH,OH,OH - 1 = 3*14

terminii:r1:HOH;2eq:NH2;3eq:OH;4eq:OH;5eq:-;6eq:OH
name:GalN
Skip r1, Then NH2 (2), OH, OH, OH - 1 = 4*14

terminii:r2:HOH;1ax:COOH;3ax:H;4:OH;5eq:NHAc;6eq:-;7:OH;8:OH;9:OH2
name:NeuAc
Skip r2, Then COOH,OH,NHAc,OH,OH,OH2 - 1 = 5*14

*/

/*
https://www.nist.gov/static/glyco-mass-calc/

*/

// The derivative on a residue's hydroxyls, which caps the ends a cleavage
// exposes. A carboxyl-only derivative (lactone, ester, amide on NeuAc) caps
// none: as for whole residues (MonosaccharideMass atoms), fragments use
// UNDERIVATISED for the caps and keep the carboxyl change in the residue.
const hydroxyl_derivative = (derivative) => (derivative instanceof NonReducingDerivative) ? UNDERIVATISED : derivative;

const derivative_info = Symbol('derivative')
const reducing_end_info = Symbol('reducing_end')


const Mass = (base) => {

  class MonosaccharideMass extends base.Monosaccharide {
    get mass() {
      return composition_to_mass(this.atoms);
    }

    get derivative() {
      if (! this[derivative_info] ) {
        this[derivative_info] = UNDERIVATISED;
      }
      return this[derivative_info];
    }

    set derivative(derivative) {
      let valid_derivative = derivative.accepts_residue(this);

      if (!valid_derivative) {
        return;
      }
      this[derivative_info] = derivative;
      return;
    }

    get reducing_end() {
      if (! this[reducing_end_info]) {
        this[reducing_end_info] = REDUCING_END_FREE;
      }
      return this[reducing_end_info];
    }

    set reducing_end(reduction) {
      this[reducing_end_info] = reduction;
    }

    get is_substituent() {
      return get_substituent_group(this.identifier) !== null;
    }

    get atoms() {
      const group = get_substituent_group(this.identifier);
      if (group) {
        const derivative = (this.derivative instanceof NonReducingDerivative) ? UNDERIVATISED : this.derivative;
        return substituent_atoms(group, derivative);
      }

      let res = [O,...this.ring_atoms].flat();

      // We should remove the reducing end atoms from the composition
      // for all residues, and then add it back on to the
      // root at the end

      // res = delete_composition(res,this.derivative.reducing_end_atoms);
      let derivative = this.derivative;
      if (this.derivative instanceof NonReducingDerivative) {
        derivative = UNDERIVATISED;
      }
      res = delete_composition(res, REDUCING_END_FREE.calculate_reducing_end([],derivative,this));

      return res;

    }

    get ring_atoms() {
      return get_ring_atoms_for(this.identifier, this.derivative);
    }

    get proto() {
      return (MONOSACCHARIDES[this.identifier] || {}).type;
    }

    clone() {
      let cloned = super.clone();
      cloned[reducing_end_info] = this[reducing_end_info];
      cloned[derivative_info] = this[derivative_info];
      return cloned;
    }
  }

  return class SugarMass extends base {
    static get Monosaccharide() { return MonosaccharideMass; }

    get atoms() {
      if ( ! this.root ) {
        return [];
      }

      const monosaccharide_atoms = this.composition().
                                      map( res => res instanceof TracedMonosaccharide ? res.original : res ).
                                      map( res => res.atoms ).flat();

      // Only the parent sugar gets to add back in the reducing end atoms
      const reducing_end_deriv = this.root ? this.root.reducing_end : null;
      const other_derivative = this.root.derivative;
      const result = reducing_end_deriv.calculate_reducing_end(monosaccharide_atoms,other_derivative,this.root);

      return result;
    }

    get mass() {
      return composition_to_mass(this.atoms);
    }

    set reducing_end(reduction=REDUCING_END_FREE) {
      if (! this.root) {
        return;
      }
      this.root.reducing_end = reduction;
    }

    get reducing_end() {
      return this.root ? this.root.reducing_end : null;
    }

    derivatise(derivative) {
      for (let res of this.composition()) {
        if (derivative instanceof DerivativeSet) {
          let valid_derivative = derivative.firstValid(res);
          if (!valid_derivative) {
            continue;
          }
          res.derivative = valid_derivative;
        } else {
          res.derivative = derivative;
        }
      }
    }
  };
};

Object.defineProperty(Mass, 'MASS_PROVIDER', {
  set(provider) {
    CURRENT_MASS_PROVIDER = provider;
    CURRENT_MASS_PROVIDER.importSymbols({'C' : C, 'H': H, 'O': O, 'N': N, 'P': P, 'S': S, 'NA': NA });
  },
  get() {
    return CURRENT_MASS_PROVIDER;
  }
});


export { C, H, O, N, P, S, NA,
         Mass,
         REDUCING_END_REDUCED, REDUCING_END_2AB, REDUCING_END_2AA, REDUCING_END_FREE,
         REDUCING_END_PROCAINAMIDE, REDUCING_END_RAPIFLUOR_MS,
         DERIV_ETHYL_ESTER, DERIV_AMMONIA_AMIDATION, DERIV_EEA_SIALIC_ACID,
         DERIV_LACTONE, DERIV_METHYL_ESTER, DERIV_DIMETHYL_AMIDE,
         DERIV_SSAP_METHYL, DERIV_SSAP_DIMETHYL,
         UNDERIVATISED, PERMETHYLATED,
         calculate_a_fragment_composition,
         summarise_composition,
         composition_to_mass,
         composition_to_map,
         delete_composition,
         ReferenceComposition,
         parse_terminii,
         parse_composition,
         parse_atoms,
         make_derivative,
         MONOSACCHARIDES,
         RemovableAtom,
         get_ring_atoms_for,
         hydroxyl_derivative,
       };