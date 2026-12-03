// Run: node test.mjs
import assert from 'node:assert/strict';
import * as alphaTab from './node_modules/@coderline/alphatab/dist/alphaTab.mjs';
import { analyze, detectKey, romanNumeral, chordFunction } from './theory.js';

// C major: | C | G | Am | F |, melody E F G (F = passing tone over C), then chord tones
// strings (std tuning): 1=E4(64) 2=B3(59) 3=G3(55) 4=D3(50) 5=A2(45) 6=E2(40)
const tex = `\\title "Test" . \\track "Lead" \\section "Verse"
:4 0.1 1.1 3.1 3.1 | 3.1 2.2 0.2 3.1 | 5.1 0.1 1.1 5.1 | 5.1 1.1 1.2 1.1 |
\\track "Rhythm" :1 (3.5 2.4 0.3 1.2) | (3.6 2.5 0.4 0.3) | (0.5 2.4 2.3 1.2) | (1.6 3.5 3.4 2.3)`;
const r = analyze(alphaTab.importer.ScoreLoader.loadAlphaTex(tex));

assert.deepEqual(r.key, { tonic: 0, mode: 'major' });
assert.equal(r.melodyIndex, 0);
assert.deepEqual(r.spans.map((s) => s.roman), ['I', 'V', 'vi', 'IV']);
assert.deepEqual(r.spans.map((s) => s.function.fn), ['tonic', 'dominant', 'tonic', 'predominant']);
assert.deepEqual(r.melody.slice(0, 3).map((n) => n.role), ['3rd', 'passing tone', '5th']);
assert.equal(r.melody[1].degree, '4');
assert.equal(r.sections[0].name, 'Verse');

// key finding on an A natural minor histogram
const aMinor = new Array(12).fill(0);
[[9, 6], [11, 2], [0, 3], [2, 2], [4, 4], [5, 2], [7, 2]].forEach(([pc, w]) => (aMinor[pc] = w));
assert.deepEqual((({ tonic, mode }) => ({ tonic, mode }))(detectKey(aMinor)[0]), { tonic: 9, mode: 'minor' });
assert.equal(romanNumeral({ root: 10, quality: 'maj', bass: 10 }, { tonic: 0, mode: 'major' }), 'bVII');
assert.equal(romanNumeral({ root: 11, quality: 'dim', bass: 11 }, { tonic: 9, mode: 'minor' }), 'ii°');
const C = { tonic: 0, mode: 'major' };
assert.deepEqual(chordFunction({ root: 2, quality: '7' }, { root: 7, quality: 'maj' }, C), { fn: 'secondary dominant', of: 'V' });
assert.deepEqual(chordFunction({ root: 5, quality: 'min' }, null, C), { fn: 'predominant', borrowed: true });
assert.equal(romanNumeral({ root: 9, quality: 'min', bass: 9 }, { tonic: 0, mode: 'minor' }), '#vi');
assert.equal(romanNumeral({ root: 7, quality: '7', bass: 11 }, C), 'V⁶₅');
assert.equal(romanNumeral({ root: 0, quality: 'maj', bass: 7 }, C), 'I⁶₄');
console.log('ok');
