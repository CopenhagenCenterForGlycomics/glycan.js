'use strict';
import Monosaccharide from './Monosaccharide.js';
import Repeat from './Repeat.js';

import { Tracer } from './Tracing.js';

import { CachingSearcher, CacheTrace } from './Searching.js';

import get_residue_chords from './residue_chords.js';

let root_symbol = Symbol('root');

let getPropertyDescriptor = function(object,descriptor) {
  let retval = null;
  while (! (retval = Object.getOwnPropertyDescriptor(object,descriptor)) && Object.getPrototypeOf(object) ) {
    object = Object.getPrototypeOf(object);
  }
  return retval;
};

let flatten = array => [].concat.apply([], array);

let onlyUnique = function(value, index, self) {
  return self.indexOf(value) === index;
};

let has_tag = (tag,res) => res.getTag(tag);

const frozen_sequence_symbol = Symbol('frozen_sequence');
const frozen_composition_symbol = Symbol('frozen_composition');
const frozen_locations_symbol = Symbol('frozen_locations');

// Every residue's location_for_monosaccharide, in one breadth-first pass.
const all_locations = (sugar) => {
  const per_depth = new Map();
  const locations = new Map();
  for (const res of sugar.breadth_first_traversal()) {
    const depth = res.depth;
    const position = per_depth.get(depth) || 0;
    per_depth.set(depth, position + 1);
    locations.set(res, 'y'+depth+String.fromCharCode('a'.charCodeAt(0) + position));
  }
  return locations;
};

const find_repeat_unit_for_original = function(start, counter, original) {
  for (let child of start.children.filter( res => res instanceof Repeat.Monosaccharide)) {
    if (child.counter == counter && child.original == original) {
      return child;
    }
    if (child.counter > counter ) {
      continue;
    }
    let child_result = find_repeat_unit_for_original(child,counter,original);
    if (child_result) {
      return child_result;
    }
  }
};

const defaultResidueComparator = (a, b) => {
  if (a.identifier !== b.identifier) return false;
  if (a.parent_linkage !== b.parent_linkage) return false;
  if (a.anomer === 'u' || b.anomer === 'u') return true;
  return a.anomer === b.anomer;
};

const defaultRootComparator = (a, b) => {
  if (a.identifier !== b.identifier) return false;
  if (a.anomer === 'u' || b.anomer === 'u') return true;
  return a.anomer === b.anomer;
};

function bipartiteMatch(aKids, bKids, comparator) {
  const pairs = [];
  const unmatchedA = [];
  const bUsed = new Set();

  for (const aKid of aKids) {
    let matched = null;
    for (const bKid of bKids) {
      if (!bUsed.has(bKid) && comparator(aKid, bKid)) {
        matched = bKid;
        bUsed.add(bKid);
        break;
      }
    }
    if (matched !== null) {
      pairs.push([aKid, matched]);
    } else {
      unmatchedA.push(aKid);
    }
  }

  const unmatchedB = bKids.filter(b => !bUsed.has(b));
  return [pairs, unmatchedA, unmatchedB];
}

function adoptSubtree(compositeParent, sourceRes, linkage, sourceIndex, onAdopt, SugarClass) {
  const freshSugar = sourceRes.toSugar(SugarClass);
  const clonedRoot = freshSugar.root;
  compositeParent.addChild(linkage, clonedRoot);

  const sourceQueue = [sourceRes];
  const clonedQueue = [clonedRoot];
  while (sourceQueue.length > 0) {
    const origRes   = sourceQueue.shift();
    const clonedRes = clonedQueue.shift();
    onAdopt(clonedRes, origRes, sourceIndex);
    for (const child of origRes.children) {
      sourceQueue.push(child);
    }
    for (const child of clonedRes.children) {
      clonedQueue.push(child);
    }
  }
}

function unionMergeChildren(compositeParent, a, b, comparator, onMerge, onAdopt, SugarClass) {
  const childrenA = a.child_linkages;
  const childrenB = b.child_linkages;

  const allLinkages = [...new Set([...childrenA.keys(), ...childrenB.keys()])].sort((x, y) => x - y);

  for (const L of allLinkages) {
    const aKids = childrenA.get(L) || [];
    const bKids = childrenB.get(L) || [];

    const [pairs, unmatchedA, unmatchedB] = bipartiteMatch(aKids, bKids, comparator);

    for (const [aKid, bKid] of pairs) {
      const childComposite = aKid.clone();
      compositeParent.addChild(L, childComposite);
      onMerge(childComposite, aKid, 0);
      onMerge(childComposite, bKid, 1);
      unionMergeChildren(childComposite, aKid, bKid, comparator, onMerge, onAdopt, SugarClass);
    }

    for (const aKid of unmatchedA) {
      adoptSubtree(compositeParent, aKid, L, 0, onAdopt, SugarClass);
    }

    for (const bKid of unmatchedB) {
      adoptSubtree(compositeParent, bKid, L, 1, onAdopt, SugarClass);
    }
  }
}

// unionInto's merge: b's children into a's, in place, giving what union()
// gives:
//  - at each residue of a that b reaches, its children are re-added in the
//    order union() builds them (per position: matched, then a's unmatched,
//    then b's new, cloned);
//  - every other residue sits in a branch union() copies, and copying
//    balances (sorts) a branch. Only residues reached by the previous merge
//    (`unsorted`) can be out of that order, so those in an unmatched branch
//    are balanced here, deepest first, as the copy would.
// `visited` collects the residues of a this merge reaches.
function mergeChildrenInPlace(a, b, comparator, onMerge, onAdopt, SugarClass, unsorted, visited) {
  visited.add(a);
  const childrenA = a.child_linkages;
  const childrenB = b.child_linkages;

  const allLinkages = [...new Set([...childrenA.keys(), ...childrenB.keys()])].sort((x, y) => x - y);
  const order = [];

  for (const L of allLinkages) {
    const aKids = childrenA.get(L) || [];
    const bKids = childrenB.get(L) || [];

    const [pairs, unmatchedA, unmatchedB] = bipartiteMatch(aKids, bKids, comparator);

    for (const [aKid, bKid] of pairs) {
      onMerge(aKid, aKid, 0);
      onMerge(aKid, bKid, 1);
      mergeChildrenInPlace(aKid, bKid, comparator, onMerge, onAdopt, SugarClass, unsorted, visited);
      order.push([L, aKid]);
    }
    for (const aKid of unmatchedA) {
      balanceUnsorted(aKid, unsorted);
      order.push([L, aKid]);
    }
    for (const bKid of unmatchedB) {
      const clonedRoot = bKid.toSugar(SugarClass).root;
      const sourceQueue = [bKid];
      const clonedQueue = [clonedRoot];
      while (sourceQueue.length > 0) {
        const origRes = sourceQueue.shift();
        const clonedRes = clonedQueue.shift();
        onAdopt(clonedRes, origRes, 1);
        sourceQueue.push(...origRes.children);
        clonedQueue.push(...clonedRes.children);
      }
      order.push([L, clonedRoot]);
    }
  }

  // Re-add a's children in that order (removing them first also resets the
  // numbering of unknown positions, as on union()'s fresh residue).
  for (const [L, kid] of [...a.child_linkages].flatMap(([L, kids]) => kids.map(kid => [L, kid]))) {
    a.removeChild(L, kid);
  }
  for (const [L, kid] of order) {
    a.addChild(L, kid);
  }
}

// Balances the residues of res's branch that may be out of balanced order
// (those in `unsorted`), deepest first, as cloning the branch would. They
// form a connected part from res down, so only that part is walked.
function balanceUnsorted(res, unsorted) {
  if (!unsorted.has(res)) {
    return;
  }
  const walk = [res];
  for (let i = 0; i < walk.length; i++) {
    for (const kid of walk[i].children) {
      if (unsorted.has(kid)) {
        walk.push(kid);
      }
    }
  }
  for (let i = walk.length - 1; i >= 0; i--) {
    unsorted.delete(walk[i]);
    if (walk[i].children.length > 0) {
      walk[i].balance(false);
    }
  }
}

// The residues the last unionInto reached (or, before the first, every
// residue): see mergeChildrenInPlace.
const unsorted_symbol = Symbol('union_unsorted');

export default class Sugar {
  constructor() {
  }

  set root(residue) {
    this[root_symbol] = residue;
  }
  get root() {
    return this[root_symbol];
  }

  static get Monosaccharide() {
    return Monosaccharide;
  }

  freeze() {
    for (let res of this.breadth_first_traversal()) {
      Object.freeze(res);
    }
    this[frozen_sequence_symbol] = this.sequence;
    this[frozen_composition_symbol] = this.composition();
    this[frozen_locations_symbol] = all_locations(this);

    Object.defineProperty(this,'composition', {
      value: (root=this.root) => {
        if (root === this.root) {
          return this[frozen_composition_symbol];
        } else {
          return this.constructor.prototype.composition.call(this,root);
        }
      }
    });


    Object.defineProperty(this,'sequence', {
      get: () => this[frozen_sequence_symbol]
    });
    Object.freeze(this);
  }

  get repeats() {
    let repeat_residues = this.composition(this.root).filter( res => res instanceof Repeat.Monosaccharide );
    return repeat_residues.map( res => res.repeat ).filter( (o,i,a) => a.indexOf(o) === i );
  }

  paths(root=this.root,start=this.leaves(root)) {
    let self = this;
    return [].concat(start).map((leaf) => Array.from(self.residues_to_root(leaf)));
  }

  leaves(root=this.root) {
    return this.composition(root).filter( mono => mono.children.length === 0);
  }

  locate_monosaccharide(location,root=this.root) {
    let [,depth,branch] = location.match(/[a-zA-Z]+|[0-9]+/g);
    depth = parseInt(depth);
    branch = branch.charCodeAt(0) - 'a'.charCodeAt(0);
    let depth_residues = this.paths(root).map( path => path.reverse()[depth - 1] ).filter( residue => residue ).filter(onlyUnique);
    if ( depth_residues.length == 1 && depth_residues[0] === root ){
      return root;
    }
    return depth_residues[branch];
  }

  // 'y<depth><letter>': the residue's depth, and its place among the
  // residues at that depth in breadth-first order. A frozen sugar's locations
  // are worked out once, when it is frozen (drawing asks for every residue's,
  // and its parent's, which cost a full traversal each).
  location_for_monosaccharide(residue) {
    const frozen = this[frozen_locations_symbol];
    if (frozen && frozen.has(residue)) {
      return frozen.get(residue);
    }
    let depth_siblings = [...this.breadth_first_traversal()].filter( res => res.depth === residue.depth );
    let branch_position = depth_siblings.indexOf(residue);
    return 'y'+residue.depth+String.fromCharCode('a'.charCodeAt(0) + branch_position);
  }

  // FIXME to use a well defined traversal alogirthm (DFS or BFS)
  composition(root=this.root) {
    let self = this;
    if ( ! root ) {
      return [];
    }
    let return_value = [ [root] ].concat(root.children.map(child => self.composition(child)));
    return return_value.reduce( (a,b) => a.concat(b) );
  }

  composition_for_tag(tag) {
    return this.composition().filter( has_tag.bind(null,tag) );
  }

  clone(visitor) {
    let cloned = new WeakMap();
    let cloned_repeats = new WeakMap();
    // Parents of the residues added below, in the order they first get a
    // child. Each is balanced once, deepest first, after everything is
    // added: balancing after every addChild (and up through its ancestors)
    // made cloning grow with the square of the tree, and compose(), which
    // clones a subtree for every glycan it merges, spent almost all its time
    // there. A parent's order depends only on its finished subtree, so the
    // result is the same.
    let to_balance = [];
    let balancing = new Set();
    let nodes = this.breadth_first_traversal(this.root,visitor);
    for (let node of nodes) {

      // When we are cloning, we are going to delegate the generation
      // of clones of repeat residues to the Repeat class, so we should
      // only clone the root of the repeat unit

      if ((node instanceof Repeat.Monosaccharide) && node.repeat.root !== node ) {
        continue;
      }

      if ( ! cloned.has(node) ) {
        cloned.set(node,node.clone());
      }

      let node_clone = cloned.get(node);

      // If this is the repeat root (the only time the code should reach this point)
      // we should set the clone residue to be the root of the repeat that
      // we generate when we do the cloning

      if (node_clone instanceof Repeat.Monosaccharide) {
        cloned_repeats.set( node.repeat, node_clone.repeat );
        cloned.set(node, node_clone.repeat.root );
        node_clone = cloned.get(node);
      }

      // If this is a child of a repeat, and this is a child at the end of the repeat
      // we should add them to the end of the new clone repeat

      if ((node.parent instanceof Repeat.Monosaccharide) && node.parent.repeat.children.indexOf(node) >= 0) {
        let repeat = cloned_repeats.get(node.parent.repeat);

        // We add the residue to a placeholder residue
        // so that there's a way to graft this residue and read
        // the linkage

        let res = new Monosaccharide('Root');
        res.addChild(node.parent.linkageOf(node),node_clone);
        repeat.children = repeat.children.concat( node_clone );
        continue;
      }

      // Add this child onto the parent
      if (node.parent && cloned.get(node.parent)) {
        let parent_clone = cloned.get(node.parent);
        parent_clone.addChild(node.parent.linkageOf(node),node_clone);
        if ( ! balancing.has(parent_clone) ) {
          balancing.add(parent_clone);
          to_balance.push(parent_clone);
        }
      } else {

        // In the case where the parent is a repeat monosaccharide, and the
        // parent hasn't been cloned yet, we should look for the corresponding
        // repeat unit based on counter and the original monosaccharide

        if (node.parent && (node.parent instanceof Repeat.Monosaccharide)) {
          let new_repeat = cloned_repeats.get(node.parent.repeat);
          let res = find_repeat_unit_for_original(new_repeat.root, node.parent.counter, node.parent.original );
          res.addChild(node.parent.linkageOf(node),node_clone);
          res.balance();
        }
      }
    }
    for (let i = to_balance.length - 1; i >= 0; i--) {
      to_balance[i].balance(false);
    }
    let new_sugar = new this.constructor();
    new_sugar.root = cloned.get(this.root);
    return new_sugar;
  }

  match_sugar_pattern(pattern,comparator) {
    let return_roots = CachingSearcher.search(this,pattern,comparator);
    if (pattern.composition().map( res => res.identifier).filter( id => id === '*').length > 0) {
      return return_roots;
    }
    let return_sugars = flatten(return_roots.map( root => CacheTrace(this,pattern,root,comparator)));
    return return_sugars;
  }

  trace(template,start=this.root,comparator=(a,b) => true||a||b) {
    return Tracer.trace(this,start,template,comparator);
  }

  *breadth_first_traversal(start=this.root,visitor=(x)=>x) {
    if (! start) {
      return;
    }
    // An index into the queue rather than shift() and concat(), which copied
    // the queue at every residue (quadratic in the size of the sugar).
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      let curr = queue[i];
      for (const child of curr.children) {
        queue.push(child);
      }
      if (visitor) {
        curr = visitor(curr);
      }
      if (curr) {
        yield curr;
      }
    }
  }

  *depth_first_traversal(start=this.root,visitor=(x)=>x) {
    if ( ! start) {
      return;
    }
    let stack = [];
    stack.push(start);
    while (stack.length > 0) {
      let curr = stack.shift();
      let children = curr.children;

      stack = children.concat(stack);

      let visited = visitor ? visitor(curr) : curr;
      if (visited) {
        yield visited;
      }
    }
  }

  *chords(n=2) {
    yield *get_residue_chords(this,n);
  }

  // Math functions

  union(other, options = {}) {
    if (!this.root && !other.root) {
      return new this.constructor();
    }
    if (!other.root) {
      const result = this.clone();
      if (options.onMerge) {
        for (const res of result.breadth_first_traversal()) {
          options.onMerge(res, res, 0);
        }
      }
      return result;
    }
    if (!this.root) {
      const result = other.clone();
      if (options.onAdopt) {
        for (const res of result.breadth_first_traversal()) {
          options.onAdopt(res, res, 1);
        }
      }
      return result;
    }

    const comparator     = options.comparator     || defaultResidueComparator;
    const rootComparator = options.rootComparator || defaultRootComparator;
    const onMerge = options.onMerge || (() => {});
    const onAdopt = options.onAdopt || (() => {});

    if (!rootComparator(this.root, other.root)) {
      throw new Error(`Cannot union sugars: incompatible roots ('${this.root.identifier}' vs '${other.root.identifier}')`);
    }

    const SugarClass = this.constructor;
    const composite = new SugarClass();
    composite.root = this.root.clone();
    onMerge(composite.root, this.root, 0);
    onMerge(composite.root, other.root, 1);

    unionMergeChildren(composite.root, this.root, other.root, comparator, onMerge, onAdopt, SugarClass);
    return composite;
  }

  // union(), merging other into this sugar in place instead of building a new
  // one: the same result (same residues, order and callbacks for other's
  // side), but only other's unmatched subtrees are cloned. union() copies
  // this whole sugar each time, so folding n glycans into a composite with it
  // cost O(n x composite size); with this, O(total size of the glycans).
  // Callbacks: onMerge(thisRes, thisRes, 0) and onMerge(thisRes, otherRes, 1)
  // for each match, onAdopt(newRes, otherRes, 1) for each residue cloned from
  // other. (union() also calls onAdopt(..., 0) for the residues it copies
  // from this sugar; here they are not copied.)
  unionInto(other, options = {}) {
    if (!other.root) {
      return this;
    }
    const onMerge = options.onMerge || (() => {});
    const onAdopt = options.onAdopt || (() => {});
    if (!this.root) {
      this.root = other.clone().root;
      const sourceQueue = [other.root];
      const clonedQueue = [this.root];
      while (sourceQueue.length > 0) {
        const origRes = sourceQueue.shift();
        const clonedRes = clonedQueue.shift();
        onAdopt(clonedRes, origRes, 1);
        sourceQueue.push(...origRes.children);
        clonedQueue.push(...clonedRes.children);
      }
      return this;
    }

    const comparator     = options.comparator     || defaultResidueComparator;
    const rootComparator = options.rootComparator || defaultRootComparator;

    if (!rootComparator(this.root, other.root)) {
      throw new Error(`Cannot union sugars: incompatible roots ('${this.root.identifier}' vs '${other.root.identifier}')`);
    }

    onMerge(this.root, this.root, 0);
    onMerge(this.root, other.root, 1);
    const unsorted = this[unsorted_symbol] || new Set(this.composition());
    const visited = new Set();
    mergeChildrenInPlace(this.root, other.root, comparator, onMerge, onAdopt, this.constructor, unsorted, visited);
    this[unsorted_symbol] = visited;
    return this;
  }

  // FIXME - Subtract - Get residues that aren't common

  *residues_to_root(start=this.root) {
    yield start;
    while(start.parent) {
      start = start.parent;
      yield start;
    }
  }

  static CopyIO(sugar) {
    // We want to copy the IO methods from
    // the given object, and apply them
    // to the current class (using an anonymous
    // class to deliver the functionality)
    let base = this;
    let parser_function = getPropertyDescriptor(sugar, 'sequence').set;
    let writer_function = getPropertyDescriptor(sugar, 'sequence').get;
    return class extends base {
      get sequence() {
        return writer_function.call(this);
      }
      set sequence(sequence) {
        parser_function.call(this,sequence);
      }
    };
  }
}
