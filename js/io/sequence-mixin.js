// The `sequence` property behind every io module's Builder / Writer mixins.
//
// withSequence(superclass, { get }) or withSequence(superclass, { set })
// returns a new subclass whose `sequence` uses the given half and keeps the
// other half from superclass, so formats mix on one class:
//
//     class GlycoCTSugar extends GlycoCT.Builder(IupacSugar) {}
//     // reads GlycoCT, writes IUPAC condensed
//
// superclass itself is left unchanged: the property goes on the subclass.
//
// Cost: one property lookup up the prototype chain, once per class defined.

const findDescriptor = (prototype, name) => {
    for (let proto = prototype; proto; proto = Object.getPrototypeOf(proto)) {
        const descriptor = Object.getOwnPropertyDescriptor(proto, name);
        if (descriptor) return descriptor;
    }
    return null;
};

export function withSequence(superclass, { get, set }) {
    const inherited = findDescriptor(superclass.prototype, 'sequence') || {};
    const subclass = class extends superclass {};
    const methods = { configurable: true };
    const getter = get || inherited.get;
    const setter = set || inherited.set;
    if (getter) methods.get = getter;
    if (setter) methods.set = setter;
    Object.defineProperty(subclass.prototype, 'sequence', methods);
    return subclass;
}
