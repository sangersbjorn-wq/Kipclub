// Werkt darts/data.json bij met uitslagen, gemiddeldes en speeltijden van mastercaller.com (reserve: Wikipedia).
// Draait elk half uur via .github/workflows/darts.yml. Geen externe pakketten nodig (Node 20+).
// Extra statistieken (180's, finishes, negendarters) in xa/xb/nine blijven staan; die komen uit een andere bron.
import fs from 'node:fs';

const BRON = 'https://mastercaller.com/tournaments/pdc-world-championship/2027/results';
const WIKI = 'https://en.wikipedia.org/w/index.php?title=2027_PDC_World_Darts_Championship&action=raw';
const BESTAND = new URL('./data.json', import.meta.url);
const UA = 'kipclub-darts/1.0 (+https://github.com/sangersbjorn-wq/kipclub)';
const MAANDEN = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
const RONDE = { 'Last 128': 1, 'Last 64': 2, 'Last 32': 3, 'Last 16': 4, 'Quarter-final': 5, 'Quarter-finals': 5, 'Semi-final': 6, 'Semi-finals': 6, 'Final': 7 };

export const slug = n => n.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const ontsnap = s => s.replace(/&#0?39;|&#8217;|&apos;/g, "'").replace(/&amp;/g, '&');

// Leest alle wedstrijden per ronde van de uitslagenpagina, in schemavolgorde.
// Elke wedstrijd staat in een eigen blok <div class="flex flex-col"> onder een <h3> met de ronde.
export function leesMastercaller(html) {
  const c = html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/\s+/g, ' ');
  const uit = [];
  let r = 0;
  const stukken = c.split(/(?=<h3[^>]*>)|(?=<div class="flex flex-col"> <div class="relative">)/);
  for (const st of stukken) {
    const h3 = st.match(/^<h3[^>]*>\s*([^<]+?)\s*</);
    if (h3) { r = RONDE[h3[1]] || 0; continue; }
    if (!r || !st.startsWith('<div class="flex flex-col"> <div class="relative">')) continue;
    const dm = st.match(/(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) - (\d\d:\d\d)/);
    const sp = [...st.matchAll(/href="https:\/\/mastercaller\.com\/players\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>\s*(?:<div[^>]*>\s*([\d.]+)\s*<\/div>)?/g)]
      .map(m => ({ p: m[1], n: ontsnap((m[2].match(/<span[^>]*>([^<]*)<\/span>/) || [])[1]?.trim() || ''), f: (m[2].match(/flags\/([a-z]+)\.svg/) || [])[1], avg: m[3] ? +m[3] : undefined }));
    if (sp.length !== 2) continue;
    const sc = [...st.matchAll(/rounded-md[^"]*">\s*(\d{1,2})\s*</g)].map(m => +m[1]);
    const w = { r, sp, sc: sc.length === 2 ? sc : [] };
    if (dm) { w.d = (dm[3] === 'Jan' ? '2027' : '2026') + '-' + MAANDEN[dm[3]] + '-' + dm[2].padStart(2, '0'); w.t = dm[4]; }
    uit.push(w);
  }
  return uit;
}

// Reservebron: het schema (Draw) op Wikipedia, met scores en gemiddeldes per wedstrijd.
// Acht secties met RD1-RD4 (ronde 1 t/m 4) en daarna de Finals met RD1-RD3 (kwartfinale t/m finale).
export function leesWikipedia(tekst) {
  const begin = tekst.indexOf('===Finals==='), eind = tekst.indexOf('== Tournament statistics');
  const draw = tekst.slice(begin, eind > begin ? eind : undefined);
  const blokken = draw.split(/(?=\{\{8TeamBracket|\{\{#invoke:bracket)/).filter(b => b.startsWith('{{'));
  const uit = [];
  for (const b of blokken) {
    const extra = b.startsWith('{{8TeamBracket') ? 4 : 0;
    const team = {}, score = {};
    for (const m of b.matchAll(/RD(\d)-team(\d+)\s*=[ \t]*([^\n]*?)[ \t]*(?=\|\s*RD\d|\n|$)/g)) {
      const v = m[3];
      const sjabloon = v.match(/\{\{PDCFlag\|([^}]*)\}\}/);
      let n = '', avg = '';
      if (sjabloon) {
        const delen = sjabloon[1].split('|').map(x => x.trim());
        n = (delen.find(x => x.startsWith('txt=')) || '').slice(4) || delen.find(x => x && !x.includes('=')) || '';
        avg = (delen.find(x => x.startsWith('avg=')) || '').slice(4);
      } else {
        const link = v.match(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/);
        if (link) n = (link[2] || link[1]).replace(/\s*\(.*\)$/, '');
      }
      n = n.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').trim();
      team[m[1] + '-' + +m[2]] = { n: ontsnap(n), avg: /^\d/.test(avg) ? +avg : undefined };
    }
    for (const m of b.matchAll(/RD(\d)-score(\d+)\s*=[ \t]*(\d*)/g)) score[m[1] + '-' + +m[2]] = m[3];
    for (const k of Object.keys(team)) {
      const [rd, n] = k.split('-').map(Number);
      if (n % 2 === 0) continue;
      const x = team[k], y = team[rd + '-' + (n + 1)];
      if (!y || !x.n || !y.n) continue;
      const sa = score[k], sb = score[rd + '-' + (n + 1)];
      uit.push({ r: rd + extra, sp: [x, y], sc: sa !== '' && sb !== '' && sa !== undefined && sb !== undefined ? [+sa, +sb] : [] });
    }
  }
  return uit;
}

async function haal(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(url + ' gaf ' + r.status);
  return r.text();
}

async function leesBron() {
  try {
    const lijst = leesMastercaller(await haal(BRON));
    if (lijst.length < 64) throw new Error('te weinig wedstrijden gevonden: ' + lijst.length);
    return { lijst, bron: 'mastercaller.com' };
  } catch (e) {
    console.warn('mastercaller lukt niet, reserve Wikipedia:', e.message);
    const lijst = leesWikipedia(await haal(WIKI));
    if (lijst.length < 64) throw new Error('Wikipedia: te weinig wedstrijden gevonden: ' + lijst.length);
    return { lijst, bron: 'wikipedia' };
  }
}

async function main() {
  const { lijst, bron } = await leesBron();

  const data = JSON.parse(fs.readFileSync(BESTAND, 'utf8'));
  const P = data.players;
  const zoek = {};
  for (const [id, p] of Object.entries(P)) { zoek[id] = id; zoek[slug(p.n)] = id; if (p.mc) zoek[p.mc] = id; }
  const r1 = {}; data.matches.filter(m => m.r === 1).forEach(m => { r1[m.a] = m.i; r1[m.b] = m.i; });
  const bo = { 1: 5, 2: 5, 3: 7, 4: 7, 5: 9, 6: 11, 7: 13 };
  const voorAlles = JSON.stringify(data.matches);

  for (const w of lijst) {
    const [x, y] = w.sp;
    const a = zoek[x.p] || zoek[slug(x.n || '')], b = zoek[y.p] || zoek[slug(y.n || '')];
    if (!a || !b || r1[a] === undefined || r1[b] === undefined) { console.warn('onbekende speler:', x.p, y.p); continue; }
    P[a].mc = x.p; P[b].mc = y.p;
    if (x.f) P[a].f = x.f; if (y.f) P[b].f = y.f;
    const i = r1[a] >> (w.r - 1);
    if ((r1[b] >> (w.r - 1)) !== i) { console.warn('past niet in schema:', x.p, y.p, w.r); continue; }
    let m = data.matches.find(q => q.r === w.r && q.i === i);
    if (!m) { m = { r: w.r, i }; data.matches.push(m); }
    // Speler a is altijd de bovenste in het schema.
    const om = w.r === 1 ? m.a === b : r1[a] > r1[b];
    m.a = om ? b : a; m.b = om ? a : b;
    // Tijden uit de eerste ronde komen al per wedstrijd; mastercaller geeft het blok van het hele uur.
    if (w.d && (m.d !== w.d || (w.t && m.t !== w.t))) { m.d = w.d; m.t = w.t; }
    if (w.sc.length === 2) {
      const [sa, sb] = om ? [w.sc[1], w.sc[0]] : w.sc;
      const klaar = Math.max(sa, sb) >= (bo[w.r] + 1) / 2;
      m.sa = sa; m.sb = sb;
      if (klaar) delete m.live; else m.live = true;
      const [va, vb] = om ? [y.avg, x.avg] : [x.avg, y.avg];
      if (va !== undefined) { m.xa = Object.assign(m.xa || {}, { avg: va }); m.xb = Object.assign(m.xb || {}, { avg: vb }); }
    }
  }
  data.matches.sort((p, q) => p.r - q.r || p.i - q.i);
  const veranderd = JSON.stringify(data.matches) !== voorAlles;
  if (veranderd) data.updated = new Date().toISOString();
  data.bron = bron;
  fs.writeFileSync(BESTAND, JSON.stringify(data));
  console.log(`${lijst.length} wedstrijden gelezen via ${bron}, ${veranderd ? 'bijgewerkt' : 'niets nieuws'}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.log("::warning::Bijwerken lukte niet: " + e.message); });
