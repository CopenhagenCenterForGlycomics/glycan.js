#!/usr/bin/env node
/**
 * generate-glygen-fixture.mjs
 *
 * Builds two test fixtures from GlyGen's sequence exports, which are checked
 * in at test/io/glycan_sequences_{glycoct,iupac_condensed}.csv.gz:
 *
 *   test/fixtures/glygen-glycoct-iupac.json
 *     Structures whose GlycoCT and GlyGen IUPAC read as the same glycan.
 *     Each entry: { accession, glycoct, glygen_iupac, iupac }, where iupac is
 *     glycan.js's own sequence for the GlycoCT (the exact value the test
 *     expects) and glygen_iupac is GlyGen's text as published.
 *
 *   test/fixtures/glygen-glycoct-rejected.json
 *     Real GlycoCT that the GlycoCT Builder must refuse (alternative positions,
 *     repeats, unknown residues, ...). Each entry: { accession, glycoct, error },
 *     error being text the thrown message must contain.
 *
 * Entries are chosen for coverage, not taken in order: every feature found
 * in the data (residue, GlycoCT base type, substituent, anomer, linkage
 * position and type, reducing end, size, branching) gets up to
 * PER_FEATURE examples, then a seeded random sample fills the fixture up to
 * --max entries. The same CSVs always give the same fixtures.
 *
 * It also prints how the whole export reads, including every case where
 * GlycoCT and GlyGen IUPAC disagree, so reader gaps show up on regeneration.
 *
 * Usage:
 *   node scripts/generate-glygen-fixture.mjs [--max N]
 *
 * Cost: reads every row of the GlycoCT export (~59k) once, and the ~19k with
 * GlyGen IUPAC too a second time as IUPAC and once more round-tripped
 * through the GlycoCT Writer: about 2 seconds.
 */
import { createReadStream, writeFileSync } from 'fs';
import { createGunzip } from 'zlib';
import { fileURLToPath } from 'url';
import path from 'path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const GlycoCT = await import(path.join(ROOT, 'js/io/glycoct.js'));
const { default: Sugar } = await import(path.join(ROOT, 'js/Sugar.js'));
const { IO: Iupac } = await import(path.join(ROOT, 'js/io/CondensedIupac.js'));
const { canonicalSequence, stripReducingEnd } = await import(path.join(ROOT, 'test/io/glygen-canonical.js'));

class IupacSugar extends Iupac(Sugar) {}
// GlycoCT in, IUPAC condensed out; and any sugar written as GlycoCT.
class GlycoCTSugar extends GlycoCT.Builder(IupacSugar) {}
class GlycoCTWriter extends GlycoCT.Writer(Sugar) {}
const fromGlycoCT = text => {
    const sugar = new GlycoCTSugar();
    sugar.sequence = text;
    return sugar;
};
const toGlycoCT = sugar => {
    const writer = new GlycoCTWriter();
    writer.root = sugar.root;
    return writer.sequence;
};

const maxArg = process.argv.indexOf('--max');
const MAX = maxArg !== -1 ? parseInt(process.argv[maxArg + 1], 10) : 400;
const PER_FEATURE = 3;
const REJECTED_PER_KIND = 6;
const SEED = 20261201;

const GLYCOCT_GZ = path.join(ROOT, 'test/io/glycan_sequences_glycoct.csv.gz');
const IUPAC_GZ = path.join(ROOT, 'test/io/glycan_sequences_iupac_condensed.csv.gz');
const OUT = path.join(ROOT, 'test/fixtures/glygen-glycoct-iupac.json');
const OUT_REJECTED = path.join(ROOT, 'test/fixtures/glygen-glycoct-rejected.json');

// ── Reading the CSVs ────────────────────────────────────────────────────────

async function readGz(filePath) {
    let text = '';
    for await (const chunk of createReadStream(filePath).pipe(createGunzip())) text += chunk;
    return text;
}

// Every field is double-quoted, and no field contains a double quote.
function parseQuotedCsv(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return [];
    const unquote = s => s.replace(/^"|"$/g, '');
    const headers = lines[0].split('","').map(unquote);
    return lines.slice(1).map(line => {
        const parts = line.split('","');
        return Object.fromEntries(headers.map((h, i) => [h, unquote(parts[i] ?? '')]));
    });
}

// ── Features of one structure ───────────────────────────────────────────────

const SIZE_BUCKETS = [[1, 3], [4, 6], [7, 10], [11, 15], [16, 25], [26, 40], [41, Infinity]];

function featuresOf(glycoct, sugar) {
    const features = new Set();
    for (const line of glycoct.split('\n')) {
        let m;
        if ((m = line.match(/^\d+b:([a-z])-(.*)$/))) {
            features.add(`anomer:${m[1]}`);
            features.add(`base:${m[2]}`);
        } else if ((m = line.match(/^\d+s:(.*)$/))) {
            features.add(`substituent:${m[1]}`);
        } else if ((m = line.match(/^\d+:\d+([a-z])\(([^)]*)\)\d+([a-z])$/))) {
            features.add(`linkage:${m[2]}`);
            features.add(`linkage-type:${m[1]}${m[3]}`);
        }
    }
    let size = 0;
    let maxChildren = 0;
    for (const residue of sugar.breadth_first_traversal()) {
        size += 1;
        features.add(`residue:${residue.identifier}`);
        maxChildren = Math.max(maxChildren, residue.children.length);
    }
    features.add(`reducing-end:${sugar.root.identifier}`);
    features.add(`branching:${Math.min(maxChildren, 4)}`);
    const [low, high] = SIZE_BUCKETS.find(([lo, hi]) => size >= lo && size <= hi);
    features.add(`size:${low}-${high === Infinity ? '' : high}`);
    return features;
}

// ── Seeded shuffle (mulberry32), so a regeneration picks the same entries ──

function shuffled(items, seed) {
    let s = seed >>> 0;
    const random = () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

// ── Read the whole export ───────────────────────────────────────────────────

console.log('Reading CSV files…');
const [glycoctText, iupacText] = await Promise.all([readGz(GLYCOCT_GZ), readGz(IUPAC_GZ)]);
const iupacByAccession = new Map(parseQuotedCsv(iupacText).map(r => [r.glytoucan_ac, r.sequence_iupac_condensed]));

const agreed = [];
const mismatches = [];
const iupacFailures = [];
const roundTripFailures = [];
// Refusals, keyed by kind ("Unsupported section", "Unknown descriptor", ...)
// then by the full message with numbers taken out.
const rejectedByKind = new Map();
let total = 0;
let refusedJoined = 0;

const kindOf = message => message.replace(/^\[glycoct\]\s*/, '').replace(/\s*[:"].*$/, '');
function addRejected(accession, glycoct, message) {
    const kind = kindOf(message);
    const detail = message.replace(/\d+/g, 'N');
    if (!rejectedByKind.has(kind)) rejectedByKind.set(kind, new Map());
    const details = rejectedByKind.get(kind);
    if (!details.has(detail)) details.set(detail, []);
    details.get(detail).push({ accession, glycoct, error: kind });
}

// Every GlycoCT row is read, so the rejected fixture sees what only the
// GlycoCT export has (UND sections, compositions); only rows with GlyGen
// IUPAC too can be compared.
for (const row of parseQuotedCsv(glycoctText)) {
    const accession = row.glytoucan_ac;
    if (!accession || !row.sequence_glycoct) continue;
    const glygenIupac = iupacByAccession.get(accession);
    if (glygenIupac) total++;
    // The CSV has each GlycoCT on one line, its lines separated by spaces.
    const glycoct = row.sequence_glycoct.replace(/ /g, '\n');

    let glycoctSugar;
    try {
        glycoctSugar = fromGlycoCT(glycoct);
    } catch (err) {
        addRejected(accession, glycoct, err.message);
        if (glygenIupac) refusedJoined++;
        continue;
    }
    if (!glygenIupac) continue;

    const fromIupac = new IupacSugar();
    try {
        fromIupac.sequence = stripReducingEnd(glygenIupac);
    } catch (err) {
        iupacFailures.push({ accession, glygenIupac, error: err.message });
        continue;
    }

    const a = canonicalSequence(glycoctSugar);
    const b = canonicalSequence(fromIupac);
    if (!a || a !== b) {
        mismatches.push({ accession, glycoct: glycoctSugar.sequence, glygen: fromIupac.sequence });
        continue;
    }
    try {
        const roundTripped = fromGlycoCT(toGlycoCT(glycoctSugar));
        if (canonicalSequence(roundTripped) !== a) roundTripFailures.push({ accession, iupac: glycoctSugar.sequence, roundTripped: roundTripped.sequence });
    } catch (err) {
        roundTripFailures.push({ accession, iupac: glycoctSugar.sequence, error: err.message });
    }
    agreed.push({
        accession,
        glycoct,
        glygen_iupac: glygenIupac,
        iupac: glycoctSugar.sequence,
        features: featuresOf(glycoct, glycoctSugar),
    });
}

// ── Choose entries: rarest features first, then a random fill ──────────────

const pool = shuffled(agreed, SEED);
const featureCounts = new Map();
for (const entry of pool) {
    for (const f of entry.features) featureCounts.set(f, (featureCounts.get(f) || 0) + 1);
}
const chosen = new Set();
const chosenCounts = new Map();
const choose = entry => {
    chosen.add(entry);
    for (const f of entry.features) chosenCounts.set(f, (chosenCounts.get(f) || 0) + 1);
};
const byRarity = [...featureCounts.keys()].sort((x, y) => featureCounts.get(x) - featureCounts.get(y) || (x < y ? -1 : 1));
for (const feature of byRarity) {
    for (const entry of pool) {
        if ((chosenCounts.get(feature) || 0) >= PER_FEATURE) break;
        if (!chosen.has(entry) && entry.features.has(feature)) choose(entry);
    }
}
const coverageCount = chosen.size;
for (const entry of pool) {
    if (chosen.size >= MAX) break;
    if (!chosen.has(entry)) choose(entry);
}

const fixture = [...chosen]
    .sort((x, y) => (x.accession < y.accession ? -1 : 1))
    .map(({ features, ...entry }) => entry);

// Per kind of refusal, the shortest example of each distinct message, most
// common messages first, up to REJECTED_PER_KIND.
const shortest = entries => entries.reduce((x, y) => (y.glycoct.length < x.glycoct.length ? y : x));
const rejected = [...rejectedByKind.values()]
    .flatMap(details => [...details.values()]
        .sort((x, y) => y.length - x.length)
        .slice(0, REJECTED_PER_KIND)
        .map(shortest))
    .sort((x, y) => (x.accession < y.accession ? -1 : 1));

writeFileSync(OUT, JSON.stringify(fixture, null, 2) + '\n');
writeFileSync(OUT_REJECTED, JSON.stringify(rejected, null, 2) + '\n');

// ── Report ──────────────────────────────────────────────────────────────────

const count = details => [...details.values()].reduce((n, e) => n + e.length, 0);
console.log(`
Structures with both GlycoCT and GlyGen IUPAC: ${total}
  agree:                    ${agreed.length}
  GlycoCT refused:          ${refusedJoined}
  GlyGen IUPAC unreadable:  ${iupacFailures.length}
  GlycoCT ≠ GlyGen IUPAC:   ${mismatches.length}
  of those agreeing, GlycoCT write/read round-trip fails: ${roundTripFailures.length}`);

console.log('\nGlycoCT refusals, whole GlycoCT export:');
for (const [kind, details] of [...rejectedByKind].sort((x, y) => count(y[1]) - count(x[1]))) {
    console.log(`  ${String(count(details)).padStart(6)}  ${kind} (${details.size} distinct)`);
}
for (const [label, list] of [['GlyGen IUPAC unreadable', iupacFailures], ['GlycoCT ≠ GlyGen IUPAC', mismatches], ['Round-trip failures', roundTripFailures]]) {
    if (!list.length) continue;
    console.log(`\n${label} (first 10 of ${list.length}):`);
    for (const item of list.slice(0, 10)) console.log('  ' + JSON.stringify(item));
}

const thin = byRarity.filter(f => (chosenCounts.get(f) || 0) < PER_FEATURE);
console.log(`\nFixture: ${fixture.length} structures (${coverageCount} chosen for coverage of ${featureCounts.size} features, the rest random)`);
if (thin.length) {
    console.log(`Features with fewer than ${PER_FEATURE} examples in the whole export:`);
    for (const f of thin) console.log(`  ${f}: ${featureCounts.get(f)}`);
}
console.log(`Rejected fixture: ${rejected.length} structures, ${rejectedByKind.size} kinds of error`);
console.log(`Written → ${path.relative(ROOT, OUT)}, ${path.relative(ROOT, OUT_REJECTED)}`);
