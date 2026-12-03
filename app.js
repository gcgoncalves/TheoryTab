import * as alphaTab from './node_modules/@coderline/alphatab/dist/alphaTab.mjs';
import { analyze, keyName, NOTE_NAMES } from './theory.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TICKS_PER_BEAT = 960;
const ZOOM = 24; // default minimum px per beat before the roll scrolls
const FN_SHORT = { tonic: 'T', predominant: 'PD', dominant: 'D', 'secondary dominant': 'V/', chromatic: 'Chr', none: '' };
const FN_BG = { tonic: 'bg-tonic', predominant: 'bg-predominant', dominant: 'bg-dominant', 'secondary dominant': 'bg-secondary', chromatic: 'bg-chromatic' };
const NCT_SHORT = { 'passing tone': 'P', 'neighbor tone': 'N', appoggiatura: 'App', 'escape tone': 'E', suspension: 'Sus', retardation: 'Ret', anticipation: 'Ant' };

let score = null;
let state = {};

// ---------- file loading ----------

const drop = $('#drop');
const HILITE = ['border-accent', 'bg-accent/5'];
drop.onclick = () => $('#file').click();
$('#file').onchange = (e) => e.target.files[0] && load(e.target.files[0]);
addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add(...HILITE); });
addEventListener('dragleave', () => drop.classList.remove(...HILITE));
addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove(...HILITE); e.dataTransfer.files[0] && load(e.dataTransfer.files[0]); });

async function load(file) {
  try {
    score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await file.arrayBuffer()));
    state = {};
    render();
  } catch (err) {
    console.error(err);
    const el = $('#err');
    if (el) el.textContent = `Could not read "${file.name}": ${err.message || err}`;
    else alert(`Could not read "${file.name}": ${err.message || err}`);
  }
}

// ---------- colours ----------

const degreeBg = (deg) => {
  const d = String(deg).match(/\d/);
  return d ? `bg-d${d[0]}` : 'bg-dx';
};
const romanDegree = (rn) => {
  const m = rn.match(/^[b#]?(vii|vi|v|iv|iii|ii|i)/i);
  return m ? ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'].indexOf(m[1].toLowerCase()) + 1 : 0;
};

// ---------- render ----------

const CARD = 'rounded-xl border border-line bg-panel p-4';
const CARD_H = 'mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted';
const SELECT = 'w-full rounded-md border border-line bg-panel2 px-2.5 py-1.5 text-ink sm:w-auto';
const LABEL = 'flex flex-col gap-1 text-xs text-muted sm:flex-row sm:items-center sm:gap-2';
const dot = (bg) => `<span class="mr-1.5 inline-block size-2.5 rounded-full align-middle ${bg}"></span>`;
const kv = (k, v) => `<div class="flex justify-between gap-2 py-0.5"><span class="truncate">${k}</span><b class="font-semibold">${v}</b></div>`;

function render() {
  const r = analyze(score, state);
  state.melodyIndex = r.melodyIndex;
  $('#app').innerHTML = `
    ${songHeader(r)}
    ${summary(r)}
    ${legend()}
    ${r.sections.map((s) => sectionView(s, r)).join('')}
  `;
  $('#keySel').onchange = (e) => {
    const [t, m] = e.target.value.split(':');
    state.key = t === 'auto' ? undefined : { tonic: +t, mode: m };
    render();
  };
  $('#melSel').onchange = (e) => { state.melodyIndex = +e.target.value; render(); };
  $('#zoom').oninput = (e) => {
    state.zoom = +e.target.value;
    // only the roll widths depend on zoom; no need to re-analyse
    document.querySelectorAll('[data-beats]').forEach((el) => (el.style.minWidth = `${el.dataset.beats * state.zoom}px`));
  };
}

function songHeader(r) {
  const keyOpts = [`<option value="auto:">Auto</option>`];
  for (const mode of ['major', 'minor']) for (let t = 0; t < 12; t++) {
    const sel = state.key && state.key.tonic === t && state.key.mode === mode ? 'selected' : '';
    keyOpts.push(`<option value="${t}:${mode}" ${sel}>${NOTE_NAMES[t]} ${mode}</option>`);
  }
  const melOpts = r.tracks.filter((t) => !t.percussion && t.notes.length)
    .map((t) => `<option value="${t.index}" ${t.index === r.melodyIndex ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  return `
  <div class="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
    <div class="min-w-0">
      <h2 class="truncate text-2xl font-bold sm:text-3xl">${esc(r.title)}</h2>
      <div class="text-muted">${esc(r.artist)}</div>
    </div>
    <div class="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-4">
      <label class="${LABEL}">Key <select id="keySel" class="${SELECT}">${keyOpts.join('')}</select></label>
      <label class="${LABEL}">Melody track <select id="melSel" class="${SELECT}">${melOpts}</select></label>
      <label class="${LABEL} col-span-2">Zoom <input id="zoom" type="range" min="8" max="120" value="${state.zoom || ZOOM}" class="w-full accent-accent sm:w-32"></label>
    </div>
  </div>`;
}

function summary(r) {
  const mb = r.bars[0];
  const total = r.spans.reduce((s, c) => s + (c.end - c.start), 0) || 1;
  const pct = (d) => Math.round((d / total) * 100);
  const fnDur = {};
  for (const c of r.spans) fnDur[c.function.fn] = (fnDur[c.function.fn] || 0) + (c.end - c.start);
  const fns = Object.entries(fnDur).sort((a, b) => b[1] - a[1]);
  const fnBar = fns.map(([fn, d]) => `<div title="${fn} ${pct(d)}%" class="${FN_BG[fn] || 'bg-dx'}" style="width:${(d / total) * 100}%"></div>`).join('');
  const fnList = fns.map(([fn, d]) => kv(dot(FN_BG[fn] || 'bg-dx') + fn, `${pct(d)}%`)).join('');

  const counts = {};
  for (const c of r.spans) counts[c.roman] = (counts[c.roman] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([rn, n]) => kv(dot(`bg-d${romanDegree(rn) || 'x'}`) + esc(rn), `${n}×`)).join('');

  const roles = {};
  for (const n of r.melody) {
    const k = n.nct ? n.role.replace(/ \(.*/, '') : 'chord tone';
    roles[k] = (roles[k] || 0) + 1;
  }
  const roleList = Object.entries(roles).sort((a, b) => b[1] - a[1])
    .map(([k, n]) => kv(k, `${Math.round((n / (r.melody.length || 1)) * 100)}%`)).join('');

  const alt = r.candidates.slice(1, 3).map((c) => `${keyName(c)} (${c.r.toFixed(2)})`).join(', ');
  return `
  <div class="mb-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
    <div class="${CARD}"><h3 class="${CARD_H}">Key</h3>
      <div class="text-2xl font-semibold">${keyName(r.key)}</div>
      <div class="text-xs text-muted">${state.key ? 'set manually' : r.fileKey ? `file key signature: ${keyName(r.fileKey)}` : 'detected from pitch content'}</div>
      <div class="text-xs text-muted">alternatives: ${alt}</div>
      <div class="mt-1.5 text-xs text-muted">${r.tempo} BPM · ${mb ? `${mb.num}/${mb.den}` : ''} · ${r.bars.length} bars</div>
    </div>
    <div class="${CARD}"><h3 class="${CARD_H}">Harmonic function</h3><div class="my-2 flex h-2.5 overflow-hidden rounded-full bg-panel2">${fnBar}</div>${fnList}</div>
    <div class="${CARD}"><h3 class="${CARD_H}">Most used chords</h3>${top}</div>
    <div class="${CARD}"><h3 class="${CARD_H}">Melody notes</h3>${roleList || '<div class="text-xs text-muted">no melody</div>'}</div>
  </div>`;
}

function legend() {
  const sw = 'mr-1 inline-flex h-3.5 w-4.5 items-center justify-center rounded-sm align-middle text-[10px] font-bold text-black';
  const degs = [1, 2, 3, 4, 5, 6, 7].map((d) => `<span class="${sw} bg-d${d}">${d}</span>`).join('');
  const fns = Object.entries(FN_SHORT).filter(([k]) => k !== 'none').map(([k, s]) => `<span>${dot(FN_BG[k])}${s} = ${k}</span>`).join('');
  return `<details open class="mb-5 text-xs text-muted">
    <summary class="mb-2 cursor-pointer select-none">Legend</summary>
    <div class="flex flex-wrap gap-x-3.5 gap-y-1.5">
      <span>Scale degree ${degs}</span>
      <span><span class="${sw} border-[1.5px] border-dashed border-muted"></span>non-chord tone</span>
      ${Object.entries(NCT_SHORT).map(([k, s]) => `<span>${s} = ${k}</span>`).join('')}
      ${fns}
    </div></details>`;
}

const ROW = 13; // px per semitone in the melody lane

function sectionView(sec, r) {
  // horizontal positions are % of the roll, so it stretches to fit the screen;
  // the roll only scrolls once it would drop below `zoom` px per beat
  const span = sec.end - sec.start;
  const x = (t) => ((t - sec.start) / span) * 100;
  const beats = span / TICKS_PER_BEAT;
  const mel = sec.melody;
  const hi = mel.length ? Math.max(...mel.map((n) => n.midi)) + 1 : 72;
  const lo = mel.length ? Math.min(...mel.map((n) => n.midi)) - 1 : 60;
  const melTop = 18;
  const melH = (hi - lo + 1) * ROW;
  const chordTop = melTop + melH + 18;
  const height = chordTop + 58;

  const grid = [];
  for (let b = sec.startBar; b <= sec.endBar; b++) {
    const bar = r.bars[b];
    grid.push(`<div class="absolute inset-y-0 border-l border-line" style="left:${x(bar.start)}%"></div><div class="absolute top-0 pl-1 text-[10px] text-muted" style="left:${x(bar.start)}%">${b + 1}</div>`);
    const beatLen = (TICKS_PER_BEAT * 4) / bar.den;
    for (let i = 1; i < bar.num; i++) grid.push(`<div class="absolute bottom-0 top-[18px] border-l border-dashed border-white/5" style="left:${x(bar.start + i * beatLen)}%"></div>`);
  }

  const notes = mel.map((n) => {
    const tip = `${NOTE_NAMES[n.midi % 12]}${Math.floor(n.midi / 12) - 1} · scale degree ${n.degree}\n${n.nct ? 'Non-chord tone: ' : 'Chord tone: '}${n.role}${n.span ? ` over ${n.span.name} (${n.span.roman})` : ''}`;
    const left = x(n.start), w = x(n.start + n.dur) - left, top = melTop + (hi - n.midi) * ROW;
    const bg = degreeBg(n.degree);
    const look = n.nct
      ? `border-[1.5px] border-dashed ${bg.replace('bg-', 'border-')} ${bg.replace('bg-', 'text-')}`
      : `${bg} text-black`;
    const tag = n.nct && NCT_SHORT[n.role] ? `<div class="absolute whitespace-nowrap text-[8px] text-muted" style="left:${left}%;top:${top + ROW}px">${NCT_SHORT[n.role]}</div>` : '';
    return `<div title="${esc(tip)}" class="absolute flex h-3 min-w-1.5 items-center overflow-hidden whitespace-nowrap rounded-[3px] pl-0.5 text-[9px] font-bold hover:z-10 hover:outline-2 hover:outline-white ${look}" style="left:${left}%;width:calc(${w}% - 1px);top:${top}px">${esc(n.degree)}</div>${tag}`;
  }).join('');

  const chords = sec.chords.map((c) => {
    const s = x(Math.max(c.start, sec.start)), e = x(Math.min(c.end, sec.end));
    const f = c.function;
    const chromatic = f.fn === 'secondary dominant' || f.fn === 'chromatic' || f.borrowed;
    const fnLabel = f.fn === 'secondary dominant' ? `V/${f.of}` : FN_SHORT[f.fn] + (f.borrowed ? '*' : '');
    const tip = `${c.name} — ${c.roman}\nFunction: ${f.fn}${f.borrowed ? ' (borrowed from parallel mode)' : ''}${f.of ? ` of ${f.of}` : ''}`;
    const stripes = chromatic ? 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(0_0_0/.12)_6px_12px)]' : '';
    return `<div title="${esc(tip)}" class="@container absolute flex h-14 flex-col justify-between overflow-hidden rounded-md px-1.5 py-1 text-black hover:z-10 hover:outline-2 hover:outline-white bg-d${romanDegree(c.roman) || 'x'} ${stripes}" style="left:${s}%;width:calc(${e - s}% - 2px);top:${chordTop}px">
      <span class="truncate text-sm font-extrabold @[4rem]:text-lg">${esc(c.roman)}</span>
      <span class="truncate text-[11px] font-semibold opacity-80">${esc(c.name)}</span>
      ${fnLabel ? `<span class="absolute right-1 top-1 hidden rounded-sm bg-black/25 px-1 text-[9px] font-extrabold text-white @[3.5rem]:block">${esc(fnLabel)}</span>` : ''}</div>`;
  }).join('');

  const prog = sec.chords.map((c) => c.roman).join(' – ');
  return `
  <section class="mb-4 overflow-hidden rounded-xl border border-line bg-panel">
    <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line px-4 py-3">
      <h3 class="text-base font-semibold">${esc(sec.name)}</h3>
      <span class="text-xs text-muted">bars ${sec.startBar + 1}–${sec.endBar + 1}</span>
      <span class="w-full break-words font-mono text-xs text-muted sm:w-auto">${esc(prog)}</span>
    </div>
    <div class="overflow-x-auto px-4 pb-3.5 pt-2.5">
      <div class="relative w-full" data-beats="${beats}" style="min-width:${beats * (state.zoom || ZOOM)}px;height:${height}px">
        ${grid.join('')}
        <div class="absolute inset-x-0 rounded bg-[repeating-linear-gradient(to_bottom,rgb(255_255_255/.02)_0_13px,transparent_13px_26px)]" style="top:${melTop}px;height:${melH}px"></div>
        ${notes}${chords}
      </div>
    </div>
  </section>`;
}
