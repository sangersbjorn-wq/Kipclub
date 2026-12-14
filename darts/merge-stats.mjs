// Voegt statistieken van live-darts (uitvoer van live-darts-browser.js) toe aan darts/data.json.
// Gebruik: node darts/merge-stats.mjs stats.json
import fs from 'node:fs';
import { slug } from './update.mjs';

const BESTAND = new URL('./data.json', import.meta.url);
const data = JSON.parse(fs.readFileSync(BESTAND, 'utf8'));
const lijst = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const zoek = {};
for (const [id, p] of Object.entries(data.players)) { zoek[id] = id; zoek[slug(p.n)] = id; if (p.mc) zoek[p.mc] = id; }
// Achternaam als laatste redmiddel (live-darts schrijft soms andere voornamen).
const opAchternaam = n => { const a = slug(n).split('-').slice(1).join('-'); const k = Object.keys(data.players).filter(id => id.endsWith('-' + a)); return k.length === 1 ? k[0] : null; };
const r1 = {}; data.matches.filter(m => m.r === 1).forEach(m => { r1[m.a] = m.i; r1[m.b] = m.i; });
data.statsUrls = data.statsUrls || [];
let n = 0;
for (const w of lijst) {
  const a = zoek[slug(w.na)] || opAchternaam(w.na), b = zoek[slug(w.nb)] || opAchternaam(w.nb);
  if (!a || !b || !w.ronde) { console.warn('niet gevonden:', w.na, w.nb); continue; }
  const i = r1[a] >> (w.ronde - 1);
  const m = data.matches.find(q => q.r === w.ronde && q.i === i);
  if (!m || ![m.a, m.b].includes(a) || ![m.a, m.b].includes(b)) { console.warn('geen wedstrijd in schema:', w.na, w.nb, w.ronde); continue; }
  const om = m.a === b;
  m.xa = Object.assign(m.xa || {}, om ? w.xb : w.xa);
  m.xb = Object.assign(m.xb || {}, om ? w.xa : w.xb);
  if (w.nine?.length) m.nine = w.nine.map(p => om ? 3 - p : p); else delete m.nine;
  if (!data.statsUrls.includes(w.url)) data.statsUrls.push(w.url);
  n++;
}
if (n) data.updated = new Date().toISOString();
fs.writeFileSync(BESTAND, JSON.stringify(data));
console.log(`${n} van ${lijst.length} wedstrijden aangevuld`);
