// Music-theory analysis over an alphaTab Score. Pure functions, no DOM.

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
// Krumhansl–Kessler key profiles
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const QUALITIES = {
  maj: { iv: [0, 4, 7], sym: '', upper: true },
  min: { iv: [0, 3, 7], sym: 'm', upper: false },
  dim: { iv: [0, 3, 6], sym: 'dim', upper: false, rn: '°' },
  sus4: { iv: [0, 5, 7], sym: 'sus4', upper: true, rn: 'sus4' },
  '7': { iv: [0, 4, 7, 10], sym: '7', upper: true, rn: '7' },
  maj7: { iv: [0, 4, 7, 11], sym: 'maj7', upper: true, rn: 'maj7' },
  m7: { iv: [0, 3, 7, 10], sym: 'm7', upper: false, rn: '7' },
  m7b5: { iv: [0, 3, 6, 10], sym: 'm7b5', upper: false, rn: 'ø7' },
  '5': { iv: [0, 7], sym: '5', upper: true }, // power chord; third resolved from key
};

const mod = (n, m = 12) => ((n % m) + m) % m;
const scaleOf = (mode) => (mode === 'major' ? MAJOR : MINOR);

// ---------- extraction ----------

/** Flatten a Score into plain note events per track. */
export function extract(score) {
  const bars = score.masterBars.map((mb) => ({
    index: mb.index,
    start: mb.start,
    duration: mb.calculateDuration(),
    num: mb.timeSignatureNumerator,
    den: mb.timeSignatureDenominator,
    section: mb.section ? (mb.section.text || mb.section.marker || '').trim() || 'Section' : null,
    keySig: mb.keySignature,
    keyMinor: mb.keySignatureType === 1,
  }));
  const tracks = [];
  score.tracks.forEach((t, ti) => {
    const notes = [];
    let percussion = false;
    for (const staff of t.staves) {
      if (staff.isPercussion) { percussion = true; continue; }
      for (const bar of staff.bars) {
        const mb = bars[bar.index];
        if (!mb) continue;
        for (const voice of bar.voices) {
          for (const beat of voice.beats) {
            if (beat.isRest) continue;
            const start = mb.start + beat.playbackStart;
            for (const n of beat.notes) {
              if (n.isDead) continue;
              const ev = { start, dur: beat.playbackDuration, midi: n.realValue, tie: n.isTieDestination };
              if (ev.tie) {
                // extend the note this one is tied from
                const prev = findLast(notes, (p) => p.midi === ev.midi && p.start + p.dur <= start + 1);
                if (prev) { prev.dur = start + ev.dur - prev.start; continue; }
              }
              notes.push(ev);
            }
          }
        }
      }
    }
    notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
    tracks.push({ index: ti, name: t.name || `Track ${ti + 1}`, percussion, notes });
  });
  return {
    title: score.title || 'Untitled',
    artist: score.artist || '',
    tempo: score.tempo,
    bars,
    tracks,
  };
}

function findLast(arr, fn) {
  for (let i = arr.length - 1; i >= 0 && i >= arr.length - 16; i--) if (fn(arr[i])) return arr[i];
  return null;
}

// ---------- key ----------

function pearson(a, b) {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export function pcHistogram(notes) {
  const h = new Array(12).fill(0);
  for (const n of notes) h[mod(n.midi)] += n.dur;
  return h;
}

/** Krumhansl–Schmuckler key finding. Returns ranked candidates. */
export function detectKey(hist) {
  const out = [];
  for (let t = 0; t < 12; t++) {
    const rot = hist.map((_, i) => hist[mod(i + t)]);
    out.push({ tonic: t, mode: 'major', r: pearson(rot, KK_MAJOR) });
    out.push({ tonic: t, mode: 'minor', r: pearson(rot, KK_MINOR) });
  }
  return out.sort((a, b) => b.r - a.r);
}

export const keyName = (k) => `${NOTE_NAMES[k.tonic]} ${k.mode}`;

// GP key signature (-7..7 sharps) → key
export function keyFromSignature(sig, minor) {
  const majorTonic = mod(sig * 7);
  return minor ? { tonic: mod(majorTonic - 3), mode: 'minor' } : { tonic: majorTonic, mode: 'major' };
}

// ---------- chords ----------

function inScale(rel, mode) {
  return scaleOf(mode).includes(rel) || (mode === 'minor' && rel === 11); // harmonic minor leading tone
}

function matchChord(w, bassPc, key) {
  const total = w.reduce((s, x) => s + x, 0);
  if (total <= 0) return null;
  const n = w.map((x) => x / total);
  let best = null;
  for (let root = 0; root < 12; root++) {
    for (const [q, def] of Object.entries(QUALITIES)) {
      const pcs = def.iv.map((i) => mod(root + i));
      let s = 0;
      for (let pc = 0; pc < 12; pc++) s += pcs.includes(pc) ? n[pc] : -n[pc];
      for (const pc of pcs) if (n[pc] < 0.04) s -= 0.3; // missing chord tone
      if (def.iv.length === 4) s -= 0.06; // prefer triads unless the 7th is really there
      if (q === 'sus4') s -= 0.05;
      if (root === bassPc) s += 0.12;
      if (pcs.every((pc) => inScale(mod(pc - key.tonic), key.mode))) s += 0.05;
      if (!best || s > best.score) best = { root, quality: q, score: s };
    }
  }
  if (best.quality === '5') {
    // power chord: take the diatonic third
    const rel = mod(best.root - key.tonic);
    const minorThird = inScale(mod(rel + 3), key.mode) && !inScale(mod(rel + 4), key.mode);
    best.quality = minorThird ? 'min' : 'maj';
    best.power = true;
  }
  return best;
}

const chordPcs = (c) => QUALITIES[c.quality].iv.map((i) => mod(c.root + i));

export function chordName(c) {
  if (!c) return 'N.C.';
  const sym = c.power ? '5' : QUALITIES[c.quality].sym;
  const bass = c.bass != null && c.bass !== c.root ? `/${NOTE_NAMES[c.bass]}` : '';
  return NOTE_NAMES[c.root] + sym + bass;
}

// chromatic roots / degrees, named the conventional way per mode
const CHROMATIC = {
  major: { 1: 'b2', 3: 'b3', 6: '#4', 8: 'b6', 10: 'b7' },
  minor: { 1: 'b2', 4: '#3', 6: '#4', 9: '#6', 11: '#7' },
};

/** Roman numeral of a root relative to key, e.g. 'bVII', '#IV'. Case handled by caller. */
function degreeNumeral(rel, mode) {
  if (mode === 'minor' && rel === 11) return 'VII';
  const [acc, d] = scaleDegree(rel, { tonic: 0, mode }).match(/^([b#]?)(\d)$/).slice(1);
  return acc + ROMAN[d - 1];
}

export function romanNumeral(c, key) {
  if (!c) return 'N.C.';
  const def = QUALITIES[c.quality];
  let rn = degreeNumeral(mod(c.root - key.tonic), key.mode);
  if (!def.upper) rn = rn.toLowerCase().replace(/^([b#]?)(.*)$/, (_, a, b) => a + b);
  const inv = c.bass == null || c.power ? 0 : mod(c.bass - c.root);
  if (def.iv.length === 4) {
    const fig = { 3: '⁶₅', 4: '⁶₅', 6: '⁴₃', 7: '⁴₃', 10: '⁴₂', 11: '⁴₂' }[inv];
    return rn + (fig ? def.rn.replace('7', '') + fig : def.rn);
  }
  rn += c.power ? '' : def.rn || '';
  if (def.iv[1] === inv) rn += '⁶';
  else if (def.iv[2] === inv) rn += '⁶₄';
  return rn;
}

const FUNCTION_TABLE = {
  major: { 0: 'tonic', 4: 'tonic', 9: 'tonic', 2: 'predominant', 5: 'predominant', 7: 'dominant', 11: 'dominant' },
  minor: { 0: 'tonic', 3: 'tonic', 8: 'tonic', 2: 'predominant', 5: 'predominant', 7: 'dominant', 10: 'dominant', 11: 'dominant' },
};

const isDiatonic = (c, key) => chordPcs(c).every((pc) => inScale(mod(pc - key.tonic), key.mode));

/** Harmonic function of a chord, given the next chord for secondary-dominant detection. */
export function chordFunction(c, next, key) {
  if (!c) return { fn: 'none' };
  const rel = mod(c.root - key.tonic);
  if (isDiatonic(c, key)) return { fn: FUNCTION_TABLE[key.mode][rel] || 'chromatic' };
  const dominantShape = c.quality === 'maj' || c.quality === '7';
  if (dominantShape && next && mod(next.root - c.root) === 5 && mod(next.root - key.tonic) !== 0) {
    const of = romanNumeral({ root: next.root, quality: QUALITIES[next.quality].upper ? 'maj' : next.quality === 'min' || next.quality === 'm7' ? 'min' : 'dim' }, key);
    return { fn: 'secondary dominant', of };
  }
  const parallel = { tonic: key.tonic, mode: key.mode === 'major' ? 'minor' : 'major' };
  if (isDiatonic(c, parallel)) {
    return { fn: FUNCTION_TABLE[parallel.mode][rel] || 'chromatic', borrowed: true };
  }
  return { fn: 'chromatic' };
}

/** Segment the song into harmonic spans and label chords. */
export function analyzeChords(data, key, melodyIndex) {
  const harmonyTracks = data.tracks.filter((t) => !t.percussion && t.notes.length);
  const others = harmonyTracks.filter((t) => t.index !== melodyIndex);
  const sources = others.length ? others : harmonyTracks;
  const all = sources.flatMap((t) => t.notes.map((n) => ({ ...n, w: 1 })));
  // melody contributes lightly to chord colour
  const mel = data.tracks[melodyIndex];
  if (others.length && mel) all.push(...mel.notes.map((n) => ({ ...n, w: 0.35 })));

  const segments = [];
  for (const bar of data.bars) {
    const halves = bar.num % 2 === 0 && bar.num >= 4 ? 2 : 1;
    const len = bar.duration / halves;
    for (let h = 0; h < halves; h++) segments.push({ start: bar.start + h * len, end: bar.start + (h + 1) * len });
  }

  const weigh = (seg) => {
    const w = new Array(12).fill(0);
    let bass = null;
    for (const n of all) {
      const a = Math.max(n.start, seg.start), b = Math.min(n.start + n.dur, seg.end);
      if (b <= a) continue;
      w[mod(n.midi)] += (b - a) * n.w;
      if (n.w === 1 && (!bass || n.midi < bass.midi)) bass = n;
    }
    return { w, bassPc: bass ? mod(bass.midi) : null };
  };

  let prev = null;
  const spans = [];
  for (const seg of segments) {
    const { w, bassPc } = weigh(seg);
    let c = matchChord(w, bassPc, key);
    // smoothing: keep previous chord if it explains this segment nearly as well
    if (c && prev) {
      const keep = matchChord(w.map((x, pc) => (chordPcs(prev).includes(pc) ? x * 1.15 : x)), bassPc, key);
      if (keep && keep.root === prev.root && keep.quality === prev.quality) c = { ...prev };
    }
    if (!c) c = prev; // silence: let previous chord ring
    if (c) c = { root: c.root, quality: c.quality, power: c.power, bass: bassPc };
    const last = spans[spans.length - 1];
    if (last && sameChord(last.chord, c)) last.end = seg.end;
    else spans.push({ start: seg.start, end: seg.end, chord: c });
    prev = c;
  }
  spans.forEach((s, i) => {
    s.name = chordName(s.chord);
    s.roman = romanNumeral(s.chord, key);
    s.function = chordFunction(s.chord, spans[i + 1]?.chord, key);
    if (s.function.fn === 'secondary dominant') s.roman = `${s.roman.replace(/^[b#]?[IV]+/, 'V')}/${s.function.of}`;
  });
  return spans;
}

const sameChord = (a, b) => a && b && a.root === b.root && a.quality === b.quality && a.bass === b.bass;

// ---------- melody ----------

/** Guess the melody track: high, mostly monophonic, with plenty of notes. */
export function guessMelodyTrack(data) {
  let best = null;
  for (const t of data.tracks) {
    if (t.percussion || t.notes.length < 8) continue;
    const onsets = new Set(t.notes.map((n) => n.start)).size;
    const poly = 1 - onsets / t.notes.length;
    const avg = t.notes.reduce((s, n) => s + n.midi, 0) / t.notes.length;
    const score = avg - 25 * poly + Math.log(onsets);
    if (!best || score > best.score) best = { index: t.index, score };
  }
  return best ? best.index : data.tracks.findIndex((t) => !t.percussion);
}

/** Top-line of a track (highest note per onset). */
export function melodyLine(track) {
  const byStart = new Map();
  for (const n of track.notes) {
    const cur = byStart.get(n.start);
    if (!cur || n.midi > cur.midi) byStart.set(n.start, n);
  }
  const line = [...byStart.values()].sort((a, b) => a.start - b.start).map((n) => ({ ...n }));
  for (let i = 0; i < line.length - 1; i++) line[i].dur = Math.min(line[i].dur, line[i + 1].start - line[i].start);
  return line;
}

export function scaleDegree(pc, key) {
  const rel = mod(pc - key.tonic);
  const scale = scaleOf(key.mode);
  const d = scale.indexOf(rel);
  return d >= 0 ? String(d + 1) : CHROMATIC[key.mode][rel];
}

const CHORD_ROLE = { 0: 'root', 3: '3rd', 4: '3rd', 6: '5th', 7: '5th', 10: '7th', 11: '7th', 5: '4th (sus)' };
const TENSION = { 1: 'b9', 2: '9', 3: '#9', 5: '11', 6: '#11', 8: 'b13', 9: '13', 10: 'b7', 11: '7' };

const chordAt = (spans, t) => spans.find((s) => t >= s.start && t < s.end) || null;

/**
 * Label each melody note with scale degree and its role against the chord:
 * chord tone (root/3rd/5th/7th) or a non-chord tone type.
 */
export function analyzeMelody(line, spans, key, gapLimit = 1920) {
  return line.map((n, i) => {
    const span = chordAt(spans, n.start);
    const pc = mod(n.midi);
    const out = { ...n, degree: scaleDegree(pc, key), span };
    if (!span || !span.chord) return { ...out, role: 'melody', nct: false };
    const relRoot = mod(pc - span.chord.root);
    if (chordPcs(span.chord).includes(pc)) return { ...out, role: CHORD_ROLE[relRoot] || 'chord tone', nct: false };

    const prev = i > 0 && n.start - (line[i - 1].start + line[i - 1].dur) <= gapLimit ? line[i - 1] : null;
    const next = i < line.length - 1 && line[i + 1].start - (n.start + n.dur) <= gapLimit ? line[i + 1] : null;
    const inI = prev ? n.midi - prev.midi : null;
    const outI = next ? next.midi - n.midi : null;
    const step = (x) => x != null && Math.abs(x) >= 1 && Math.abs(x) <= 2;
    const leap = (x) => x != null && Math.abs(x) > 2;
    const nextSpan = next && chordAt(spans, next.start);
    const prevSpan = prev && chordAt(spans, prev.start);
    const tones = (s) => (s && s.chord ? chordPcs(s.chord) : []);

    let role = `tension (${TENSION[relRoot] || '?'})`;
    if (inI === 0 && prevSpan !== span && tones(prevSpan).includes(pc) && step(outI)) {
      role = outI < 0 ? 'suspension' : 'retardation';
    } else if (outI === 0 && nextSpan !== span && tones(nextSpan).includes(pc)) {
      role = 'anticipation';
    } else if (step(inI) && step(outI)) {
      role = Math.sign(inI) === Math.sign(outI) ? 'passing tone' : 'neighbor tone';
    } else if (leap(inI) && step(outI) && Math.sign(inI) !== Math.sign(outI)) {
      role = 'appoggiatura';
    } else if (step(inI) && leap(outI)) {
      role = 'escape tone';
    } else if (step(outI) && tones(nextSpan).includes(mod(next.midi))) {
      role = 'appoggiatura';
    }
    return { ...out, role, nct: true };
  });
}

// ---------- top level ----------

export function analyze(score, opts = {}) {
  const data = extract(score);
  const melodyIndex = opts.melodyIndex ?? guessMelodyTrack(data);
  const pitched = data.tracks.filter((t) => !t.percussion).flatMap((t) => t.notes);
  const candidates = detectKey(pcHistogram(pitched));
  const b0 = data.bars[0];
  const fileKey = b0 && (b0.keySig !== 0 || b0.keyMinor) ? keyFromSignature(b0.keySig, b0.keyMinor) : null;
  // trust the file's key signature when it's set and the audio agrees reasonably
  let key = candidates[0];
  if (opts.key) key = opts.key;
  else if (fileKey) {
    const fk = candidates.find((c) => c.tonic === fileKey.tonic && c.mode === fileKey.mode);
    if (fk && fk.r > candidates[0].r - 0.15) key = fk;
  }
  key = { tonic: key.tonic, mode: key.mode };

  const spans = analyzeChords(data, key, melodyIndex);
  const mel = data.tracks[melodyIndex];
  const melody = mel ? analyzeMelody(melodyLine(mel), spans, key) : [];

  // sections from GP markers, else 8-bar chunks
  const sections = [];
  data.bars.forEach((b, i) => {
    if (i === 0 || b.section || (!data.bars.some((x) => x.section) && i % 8 === 0)) {
      sections.push({ name: b.section || (i === 0 && data.bars.some((x) => x.section) ? 'Intro' : `Bars ${i + 1}–${Math.min(i + 8, data.bars.length)}`), startBar: i });
    }
  });
  sections.forEach((s, i) => {
    s.endBar = (sections[i + 1]?.startBar ?? data.bars.length) - 1;
    s.start = data.bars[s.startBar].start;
    s.end = data.bars[s.endBar].start + data.bars[s.endBar].duration;
    s.chords = spans.filter((c) => c.end > s.start && c.start < s.end);
    s.melody = melody.filter((n) => n.start >= s.start && n.start < s.end);
  });

  return { ...data, key, candidates: candidates.slice(0, 4), fileKey, melodyIndex, spans, melody, sections };
}
