// Werkt darts/data.json bij met uitslagen, gemiddeldes en speeltijden van mastercaller.com.
// Draait elk half uur via .github/workflows/darts.yml. Geen externe pakketten nodig (Node 20+).
// Extra statistieken (180's, finishes, negendarters) in xa/xb/nine blijven staan; die komen uit een andere bron.
import fs from 'node:fs';

const BRON = 'https://mastercaller.com/tournaments/pdc-world-championship/2027/results';
const BESTAND = new URL('./data.json', import.meta.url);
const UA = 'kipclub-darts/1.0 (+https://github.com/sangersbjorn-wq/kipclub)';
const MAANDEN = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
const RONDE = { 'Last 128': 1, 'Last 64': 2, 'Last 32': 3, 'Last 16': 4, 'Quarter-final': 5, 'Quarter-finals': 5, 'Semi-final': 6, 'Semi-finals': 6, 'Final': 7 };

export const slug = n => n.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Leest alle wedstrijden per ronde van de uitslagenpagina, in schemavolgorde.
export function leesMastercaller(html) {
  const c = html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/\s+/g, ' ');
  const uit = [];
  for (const deel of c.split(/<h3[^>]*>\s*/).slice(1)) {
    const r = RONDE[deel.slice(0, deel.indexOf('<')).trim()];
    if (!r) continue;
    const re = /(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) - (\d\d:\d\d)|href="https:\/\/mastercaller\.com\/players\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>\s*(?:<div[^>]*>\s*([\d.]+)\s*<\/div>)?|<div[^>]*>\s*(\d{1,2})\s*<\/div>/g;
    let m, cur = null;
    while ((m = re.exec(deel))) {
      if (m[1]) { cur = { r, d: (m[3] === 'Jan' ? '2027' : '2026') + '-' + MAANDEN[m[3]] + '-' + m[2].padStart(2, '0'), t: m[4], sp: [], sc: [] }; uit.push(cur); }
      else if (m[5]) {
        if (!cur || cur.sp.length === 2) { cur = { r, sp: [], sc: [] }; uit.push(cur); }
        cur.sp.push({ p: m[5], n: (m[6].match(/<span[^>]*>([^<]*)<\/span>/) || [])[1]?.trim(), f: (m[6].match(/flags\/([a-z]+)\.svg/) || [])[1], avg: m[7] ? +m[7] : undefined });
      } else if (cur && cur.sp.length && cur.sc.length < 2) cur.sc.push(+m[8]);
    }
  }
  return uit.filter(w => w.sp.length === 2);
}

async function main() {
  const r = await fetch(BRON, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error('mastercaller gaf ' + r.status);
  const lijst = leesMastercaller(await r.text());
  if (lijst.length < 64) throw new Error('te weinig wedstrijden gevonden: ' + lijst.length);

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
    if (w.d && (!m.d || m.d !== w.d)) { m.d = w.d; m.t = w.t; }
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
  data.bron = 'mastercaller.com';
  fs.writeFileSync(BESTAND, JSON.stringify(data));
  console.log(`${lijst.length} wedstrijden gelezen, ${veranderd ? 'bijgewerkt' : 'niets nieuws'}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
