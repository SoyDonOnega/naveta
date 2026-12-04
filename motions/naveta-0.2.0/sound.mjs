// Adds the soundtrack to naveta.mp4: each kind of beat has its own sound, used for
// nothing else, over a very quiet music bed.
// Run from this folder after a new export: node sound.mjs
// It keeps the video stream as it is and replaces any audio, so it can run again.
//
// Sounds in sound/ are peak-normalised to -1 dB. All CC0, no credit required;
// from opengameart.org unless noted:
// - music: "Chill", Alex McCulloch (Pro Sensory), first 78 s. /content/chill-pro-sensory
// - step, land, shoe-off, shoe-drop, book-close, page-short: Kenney, 50 RPG sound effects. /content/50-rpg-sound-effects
// - glass, toggle, scroll, drop, click: Kenney, Interface Sounds. /content/interface-sounds
// - blip, jump, powerup: Kenney, 63 Digital sound effects. /content/63-digital-sound-effects-lasers-phasers-space-etc
// - typing, key: Unicae Games, Keyboard Soundpack #1. /content/keyboard-soundpack-1-typing-and-single-keystrokes
// - pencil: antumdeluge, Pencil Sounds. /content/pencil-sounds
// - camera: themightyglider, Camera. /content/camera
// - swish: artisticdude, Swishes Sound Pack. /content/swishes-sound-pack
// - whistle: splicesound, Wikimedia Commons, File:218318_splicesound_referee-whistle-blow-gymnasium.wav
// - note: made here, no file (a soft mallet tone).

import { execFileSync } from 'node:child_process';
import { readdirSync, renameSync } from 'node:fs';

const T = 76;          // length of the motion, as `const T` in naveta.html
const MUSIC_DB = -34;  // music bed level; set to null to leave the music out
const GAIN_DB = 8;     // whole mix, before the limiter

// One note per look of "the same note": it climbs a scale, then the wild look plays a chord.
const scale = [523.25, 587.33, 659.26, 698.46, 783.99, 880.0]; // C5 D5 E5 F5 G5 A5

// [time in s, sound, gain in dB, options]. Times come from the beats in naveta.html.
// Options: ss = start inside the sound, d = length, rate = speed, f = pitch of a note in Hz.
const cues = [
  // S0: the box walks in (8 steps), jumps, loses a shoe, lands in the pose of the logo, comes toward you.
  ...Array.from({ length: 8 }, (_, i) => [0.1 + (i + 1) * 0.3, 'step', i === 7 ? -15 : -18, { rate: i % 2 ? 1.75 : 1.6 }]),
  [2.65, 'jump', -14],
  [2.72, 'shoe-off', -10],                                   // the front shoe comes off
  [3.2, 'land', -6],
  [3.4, 'shoe-drop', -9],                                    // and lands beside the box
  [3.55, 'glass', -8],
  [5.15, 'swish', -5, { rate: 0.35 }],
  // S1: you write to the agent, the agent edits the .md, you tick a box.
  [9.2, 'typing', -9, { d: 0.8 }],
  [10.8, 'blip', -14, { d: 0.4 }],
  [12.2, 'toggle', -6],
  [13.4, 'typing', -9, { ss: 1, d: 0.8 }],
  [15.6, 'typing', -9, { ss: 2, d: 0.8 }],
  [16.9, 'blip', -14, { d: 0.4 }],
  // S2: each Markdown line becomes part of the page.
  ...Array.from({ length: 7 }, (_, i) => [21.3 + i * 0.6, 'page-short', -14, { rate: 1 + (i % 3) * 0.08 }]),
  // S4: the same note, seven looks.
  ...scale.map((f, i) => [28.9 + i * 2.75, 'note', -10, { f }]),
  ...[1046.5, 1318.5, 1568.0, 2093.0].map((f, i) => [45.4 + i * 0.07, 'note', -13, { f }]),
  [45.4, 'powerup', -14],
  // S5: the six features.
  [54.0, 'key', -8], [54.15, 'key', -10],                    // properties as a form
  [55.7, 'scroll', -10, { d: 0.6 }],                         // table of contents
  [57.4, 'camera', -8],                                      // pasted image
  [59.1, 'drop', -8],                                        // search finds it
  [60.8, 'pencil', -4, { d: 1.1 }],                          // PDF signature
  [62.5, 'click', -6],                                       // CSV cell
  // S6: you ask the agent; Home becomes Matchday.
  [66.6, 'typing', -9, { d: 0.9 }],
  [68.55, 'whistle', -9],
  // S7: the drawer closes.
  [73.2, 'book-close', -7],
];

const files = Object.fromEntries(readdirSync('sound').map(f => [f.replace(/\.\w+$/, ''), `sound/${f}`]));
const names = [...new Set(cues.map(c => c[1]).filter(n => n !== 'note'))];
const args = ['-hide_banner', '-v', 'error', '-y', '-i', 'naveta.mp4'];
names.forEach(n => args.push('-i', files[n]));
if (MUSIC_DB !== null) args.push('-i', files.music);

const f = [];
const labels = [];
const place = (src, t, db, o) => {
  const chain = [];
  if (o.ss || o.d) chain.push(`atrim=${o.ss || 0}${o.d ? `:${(o.ss || 0) + o.d}` : ''}`, 'asetpts=PTS-STARTPTS');
  if (o.d) chain.push(`afade=t=out:st=${Math.max(0, o.d - 0.08)}:d=0.08`);
  if (o.rate) chain.push(`asetrate=${Math.round(48000 * o.rate)}`, 'aresample=48000');
  const ms = Math.round(t * 1000);
  chain.push(`volume=${db}dB`, `adelay=${ms}|${ms}`);
  f.push(`${src}${chain.join(',')}[c${labels.length}]`);
  labels.push(`[c${labels.length}]`);
};
names.forEach((n, j) => {
  const mine = cues.filter(c => c[1] === n);
  f.push(`[${j + 1}:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit=${mine.length}${mine.map((_, k) => `[s${j}_${k}]`).join('')}`);
  mine.forEach(([t, , db, o = {}], k) => place(`[s${j}_${k}]`, t, db, o));
});
// A note: a sine with two soft overtones and a quick decay, like a mallet on wood.
cues.filter(c => c[1] === 'note').forEach(([t, , db, o]) => {
  const e = `(0.6*sin(2*PI*${o.f}*t)*exp(-5*t)+0.25*sin(4*PI*${o.f}*t)*exp(-8*t)+0.1*sin(6*PI*${o.f}*t)*exp(-12*t))*min(1\\,t*200)`;
  place(`aevalsrc='${e}|${e}':s=48000:d=1.4,`, t, db, {});
});
f.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0[sfx]`);
if (MUSIC_DB !== null) {
  // The music plays to the last frame and fades over the last 2 s.
  f.push(`[${names.length + 1}:a]atrim=0:${T},asetpts=PTS-STARTPTS,volume=${MUSIC_DB}dB,afade=t=in:d=2,afade=t=out:st=${T - 2}:d=2[music]`);
  f.push(`[music][sfx]amix=inputs=2:normalize=0:duration=longest[mix]`);
} else f.push(`[sfx]anull[mix]`);
f.push(`[mix]apad,atrim=0:${T},volume=${GAIN_DB}dB,alimiter=limit=0.85:level=false[out]`);

args.push('-filter_complex', f.join(';'), '-map', '0:v', '-map', '[out]',
  '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-t', String(T),
  '-map_chapters', '-1', '-dn', '-movflags', '+faststart', 'naveta.tmp.mp4');
execFileSync('ffmpeg', args, { stdio: 'inherit' });
renameSync('naveta.tmp.mp4', 'naveta.mp4');
console.log(`naveta.mp4: ${cues.length} cues${MUSIC_DB === null ? '' : ' and music'} added.`);
