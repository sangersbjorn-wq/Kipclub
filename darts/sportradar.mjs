// Vult de tellers (180's, 140+, 100+, hoogste finish, finish-%) aan vanuit de Sportradar Darts API v2.
// Draait in de GitHub Action na update.mjs. Zonder geheim SPORTRADAR_KEY doet het niets.
// Proefsleutel: 1000 aanvragen per 30 dagen en 1 per seconde, dus alleen ophalen als er iets te halen valt.
// Negendarters staan niet in deze bron; die blijven uit live-darts komen.
import fs from 'node:fs';
import { slug } from './update.mjs';

const KEY = process.env.SPORTRADAR_KEY;
const BASIS = 'https://api.sportradar.com/darts/trial/v2/en';
const WK = 'sr:competition:616';
const BESTAND = new URL('./data.json', import.meta.url);

const wacht = ms => new Promise(r => setTimeout(r, ms));
let vorige = 0;
async function haal(pad) {
  const nu = Date.now(); if (nu - vorige < 1200) await wacht(1200 - (nu - vorige)); vorige = Date.now();
  const r = await fetch(BASIS + pad, { headers: { 'x-api-key': KEY, accept: 'application/json' } });
  if (!r.ok) throw new Error(`Sportradar ${pad} gaf ${r.status}`);
  return r.json();
}

// Sportradar schrijft namen als "Achternaam, Voornaam".
const omdraaien = n => n.includes(',') ? n.split(',').map(s => s.trim()).reverse().join(' ') : n;

async function main() {
  if (!KEY) { console.log('Geen SPORTRADAR_KEY, overgeslagen'); return; }
  const data = JSON.parse(fs.readFileSync(BESTAND, 'utf8'));
  const gespeeld = data.matches.filter(m => m.sa != null && Math.max(m.sa, m.sb) > Math.min(m.sa, m.sb) && !m.live);
  const zonder = gespeeld.filter(m => m.xa?.t180 == null || m.xb?.t180 == null);
  const test = process.env.SR_TEST === 'true';
  // Programma: komende wedstrijden met bekende spelers maar zonder datum, hoogstens eens per 2 uur opzoeken.
  // Ook al geplande wedstrijden opnieuw controleren, want het officiële schema kan tijden nog verschuiven.
  const zonderTijd = data.matches.filter(m => m.a && m.b && m.sa == null);
  const wachtUur = zonderTijd.some(m => !m.d) ? 2 : 4;
  const planNodig = zonderTijd.length && (!data.srPlan || Date.now() - Date.parse(data.srPlan) > wachtUur * 3600e3);
  if (!zonder.length && !planNodig && !test) { console.log('Alle gespeelde wedstrijden hebben al tellers en het programma is compleet'); return; }

  if (!data.srSeason) {
    const s = await haal(`/competitions/${encodeURIComponent(WK)}/seasons.json`);
    const seizoen = (s.seasons || []).find(x => /2027|2026\/2027|26\/27/.test(x.name + ' ' + x.year)) || (s.seasons || []).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''))[0];
    if (!seizoen) throw new Error('Geen WK-seizoen gevonden');
    data.srSeason = seizoen.id;
    console.log('Seizoen', seizoen.id, seizoen.name);
  }

  const zoek = {};
  for (const [id, p] of Object.entries(data.players)) { zoek[id] = id; zoek[slug(p.n)] = id; }
  const opAchternaam = n => { const a = slug(n).split('-').slice(1).join('-'); const k = Object.keys(data.players).filter(id => id.endsWith('-' + a)); return k.length === 1 ? k[0] : null; };
  const vind = n => zoek[slug(omdraaien(n))] || opAchternaam(omdraaien(n));

  const alle = [];
  for (let start = 0; start < 400; start += 100) {
    const r = await haal(`/seasons/${encodeURIComponent(data.srSeason)}/summaries.json?start=${start}&limit=100`);
    alle.push(...(r.summaries || []));
    if ((r.summaries || []).length < 100) break;
  }

  if (planNodig) {
    data.srPlan = new Date().toISOString();
    const nl = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
    let k = 0;
    for (const s of alle) {
      const ev = s.sport_event || s;
      if (!ev.start_time || ev.start_time_confirmed === false) continue;
      const [p, q] = (ev.competitors || []).map(c => vind(c.name || ''));
      if (!p || !q) continue;
      const m = zonderTijd.find(x => (x.a === p && x.b === q) || (x.a === q && x.b === p));
      if (!m) continue;
      const [d, t] = nl.format(new Date(ev.start_time)).split(' ');
      if (m.d !== d || m.t !== t.slice(0, 5)) { m.d = d; m.t = t.slice(0, 5); k++; }
    }
    console.log(`Programma: ${k} van ${zonderTijd.length} komende wedstrijden kregen een (nieuwe) datum of tijd`);
    if (k) data.updated = new Date().toISOString();
    if (!zonder.length && !test) { fs.writeFileSync(BESTAND, JSON.stringify(data)); return; }
  }

  if (test) {
    const vb = alle.find(s => s.statistics?.totals?.competitors?.length === 2);
    console.log('TEST seizoen', data.srSeason, 'wedstrijden', alle.length, 'met stats', alle.filter(s => s.statistics).length);
    console.log('TEST voorbeeld', JSON.stringify(vb?.statistics?.totals?.competitors?.map(c => [c.name, c.statistics])));
    console.log('TEST namen niet gevonden', alle.flatMap(s => (s.sport_event?.competitors || []).map(c => c.name)).filter(n => !vind(n)).join(' | '));
    return;
  }
  let n = 0;
  for (const s of alle) {
    if (!['closed', 'ended'].includes(s.sport_event_status?.status)) continue;
    const comps = s.statistics?.totals?.competitors || [];
    if (comps.length !== 2) continue;
    const [p, q] = comps.map(c => ({ id: vind(c.name || ''), st: c.statistics || {} }));
    if (!p.id || !q.id) { console.warn('niet gevonden:', comps.map(c => c.name).join(' - ')); continue; }
    const m = zonder.find(x => (x.a === p.id && x.b === q.id) || (x.a === q.id && x.b === p.id));
    if (!m) continue;
    const omzet = st => {
      const x = {};
      if (st.average_3_darts != null) x.avg = st.average_3_darts;
      if (st.scores_180s != null) x.t180 = st.scores_180s;
      if (st.scores_140s_plus != null) x.t140 = st.scores_140s_plus;
      if (st.scores_100s_plus != null) x.t100 = st.scores_100s_plus;
      if (st.highest_checkout != null) x.hf = st.highest_checkout;
      if (st.checkout_percentage != null) x.co = st.checkout_percentage;
      if (st.checkouts_100s_plus != null) x.c100 = st.checkouts_100s_plus;
      return x;
    };
    const [sa, sb] = m.a === p.id ? [p.st, q.st] : [q.st, p.st];
    m.xa = Object.assign(m.xa || {}, omzet(sa));
    m.xb = Object.assign(m.xb || {}, omzet(sb));
    m.bronStats = 'sportradar';
    n++;
  }
  if (n) data.updated = new Date().toISOString();
  fs.writeFileSync(BESTAND, JSON.stringify(data));
  console.log(`${alle.length} wedstrijden van Sportradar gelezen, ${n} aangevuld, ${zonder.length - n} nog zonder tellers`);
}

main().catch(e => { console.log('::warning::Sportradar lukte niet: ' + e.message); });
