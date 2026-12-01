/**
 * glygen-canonical.js
 *
 * An order-independent text form of a sugar, for comparing two readings of
 * the same glycan (GlyGen's IUPAC and its GlycoCT).
 *
 * Two things make glycan.js's own .sequence unsuitable for that comparison:
 *   - siblings with the same position and residue (often two unknown "?"
 *     positions) are written in the order they were read, so one glycan can
 *     print two ways;
 *   - the IUPAC reader keeps an unknown anomer as '?', the GlycoCT reader as
 *     'u' (glycan.js's wildcard anomer).
 * Here children are sorted by their whole written subtree, and '?' anomers
 * are written as 'u'.
 *
 * Cost: linear in residues, plus a sort of each residue's children.
 */

const position = value => (value > 0 ? String(value) : '?');

function writeResidue(residue) {
    const children = residue.children.map(child => {
        const anomer = !child.anomer || child.anomer === '?' ? 'u' : child.anomer;
        const link = `(${anomer}${position(child.parent_linkage)}-${position(residue.linkageOf(child))})`;
        return writeResidue(child) + link;
    }).sort();
    return children.map(c => `[${c}]`).join('') + residue.identifier;
}

export function canonicalSequence(sugar) {
    return sugar.root ? writeResidue(sugar.root) : '';
}

// GlyGen's IUPAC ends with the reducing end's open linkage, e.g.
// "...GlcNAc(b1-" or "(?1-"; glycan.js's IUPAC has none.
export function stripReducingEnd(iupac) {
    return iupac.replace(/\([ab?]\d*-$/, '').trim();
}
