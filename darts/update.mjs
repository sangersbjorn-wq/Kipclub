// Werkt darts/data.json bij met uitslagen en statistieken van live-darts.com.
// Draait elk half uur via .github/workflows/darts.yml. Geen externe pakketten nodig (Node 20+).
import fs from 'node:fs';

const BASIS = 'https://www.live-darts.com';
const OVERZICHT = ['/nl/pdc-nieuws/wk-darts/speelschema-wk-darts-2027/', '/nl/toernooi/pdc-world-championship-26-27/'];
const BESTAND = new URL('./data.json', import.meta.url);
const UA = 'Mozilla/5.0 (compatible; kipclub-darts/1.0; +https://github.com/sangersbjorn-wq/kipclub)';
const RONDE = { 'Laatste 128': 1, 'Laatste 64': 2, 'Laatste 32': 3, 'Laatste 16': 4, 'Kwartfinale': 5, 'Kwartfinales': 5, 'Halve finale': 6, 'Halve finales': 6, 'Finale': 7 };
const STAT = { '3-dartsgemiddelde': 'avg', "180's": 't180', '140+': 't140', '100+': 't100', 'Hoogste finish': 'hf', 'Finishpercentage': 'co' };

export const slug = n => n.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const tekst = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&#8217;/g, "'").replace(/\s+/g, ' ').trim();
const getal = s => parseFloat(String(s).replace('%', '').replace(',', '.')) || 0;

// Haalt alles wat we nodig hebben uit één wedstrijdpagina.
export function leesWedstrijd(html) {
  const h1 = html.match(/<h1 class="ld-pagehead__title">([\s\S]*?)<\/h1>/);
  if (!h1) return null;
  const titel = tekst(h1[1].split('<span class="screen-reader-text">')[0]);
  const [na, nb] = titel.split(/\s+vs\s+/);
  const rondeTxt = (h1[1].match(/·\s*([^<]+)<\/span>/) || [])[1]?.trim();
  const tijd = (html.match(/<time datetime="([^"]+)"/) || [])[1];
  const chip = tekst((html.match(/ld-entityhead__meta">\s*<span class="ld-chip[^"]*">([^<]*)</) || [])[1] || '');
  const sb = html.match(/<section class="ld-scoreboard"[\s\S]*?<\/section>/);
  const w = { na, nb, ronde: RONDE[rondeTxt] || 0, tijd, status: chip.toLowerCase() };
  if (sb) {
    const sc = [...sb[0].matchAll(/<b>(\d+)<\/b>/g)].map(m => +m[1]);
    if (sc.length === 2) { w.sa = sc[0]; w.sb = sc[1]; }
    const ds = [...sb[0].matchAll(/\/darter\/([a-z0-9-]+)\//g)].map(m => m[1]);
    const fl = [...sb[0].matchAll(/class="fi fi-([a-z-]+)"/g)].map(m => m[1]);
    w.da = ds[0]; w.db = ds[1]; w.fa = fl[0]; w.fb = fl[1];
  }
  const xa = {}, xb = {};
  for (const m of html.matchAll(/<li[^>]*><span class="ld-cmp__va[^"]*">([^<]*)<\/span><span class="ld-cmp__label">([^<]*)<\/span><span class="ld-cmp__vb[^"]*">([^<]*)<\/span>/g)) {
    const k = STAT[tekst(m[2])]; if (k) { xa[k] = getal(m[1]); xb[k] = getal(m[3]); }
  }
  if (Object.keys(xa).length) { w.xa = xa; w.xb = xb; }
  const legs = [...html.matchAll(/<li class="ld-legs__leg is-p(\d)[^"]*">[\s\S]*?ld-legs__darts">(\d+) pijlen/g)].map(m => [+m[1], +m[2]]);
  w.nine = legs.filter(l => l[1] === 9).map(l => l[0]);
  return w;
}

export function wedstrijdLinks(html) {
  return [...new Set([...html.matchAll(/\/nl\/wedstrijd\/[a-z0-9-]+-pdc-world-championship-26-27-\d{4}-\d\d-\d\d\//g)].map(m => m[0]))];
}

// UTC-tijd naar Nederlandse datum en tijd (dec/jan: wintertijd, UTC+1).
function nl(iso) {
  const d = new Date(new Date(iso).getTime() + 3600e3).toISOString();
  return [d.slice(0, 10), d.slice(11, 16)];
}

async function haal(pad) {
  const r = await fetch(BASIS + pad, { headers: { 'user-agent': UA, 'accept-language': 'nl' } });
  if (!r.ok) throw new Error(pad + ' gaf ' + r.status);
  await new Promise(x => setTimeout(x, 800));
  return r.text();
}

async function main() {
  const data = JSON.parse(fs.readFileSync(BESTAND, 'utf8'));
  const P = data.players;
  const zoek = {};
  for (const [id, p] of Object.entries(P)) { zoek[id] = id; zoek[slug(p.n)] = id; if (p.ld) zoek[p.ld] = id; }
  const r1 = {}; data.matches.filter(m => m.r === 1).forEach(m => { r1[m.a] = m.i; r1[m.b] = m.i; });
  data.urls = data.urls || {};
  const klaar = new Set(Object.entries(data.urls).filter(([, v]) => v === 'klaar').map(([k]) => k));

  let links = [];
  for (const p of OVERZICHT) { try { links.push(...wedstrijdLinks(await haal(p))); } catch (e) { console.warn(e.message); } }
  links = [...new Set(links)];
  const nu = Date.now();
  let gewijzigd = 0;
  for (const link of links) {
    if (klaar.has(link)) continue;
    const dag = link.match(/(\d{4}-\d\d-\d\d)\/$/)[1];
    const bekend = data.urls[link];
    // Toekomstige wedstrijden met bekende spelers hoeven we maar af en toe te lezen.
    if (bekend === 'gepland' && new Date(dag + 'T23:59:59Z').getTime() - nu > 36e5 * 24 && new Date().getUTCHours() % 6) continue;
    let w;
    try { w = leesWedstrijd(await haal(link)); } catch (e) { console.warn(e.message); continue; }
    if (!w || !w.ronde) continue;
    const a = zoek[w.da] || zoek[slug(w.na || '')], b = zoek[w.db] || zoek[slug(w.nb || '')];
    if (!a || !b || r1[a] === undefined || r1[b] === undefined) { data.urls[link] = 'onbekend'; continue; }
    if (w.da) P[a].ld = w.da; if (w.db) P[b].ld = w.db;
    if (w.fa) P[a].f = w.fa; if (w.fb) P[b].f = w.fb;
    const i = r1[a] >> (w.ronde - 1);
    if ((r1[b] >> (w.ronde - 1)) !== i) { console.warn('past niet in schema:', link); continue; }
    let m = data.matches.find(x => x.r === w.ronde && x.i === i);
    if (!m) { m = { r: w.ronde, i }; data.matches.push(m); }
    // Speler a is altijd de bovenste in het schema.
    const omgekeerd = r1[a] > r1[b] || (w.ronde === 1 && m.a === b);
    const voor = JSON.stringify(m);
    m.a = omgekeerd ? b : a; m.b = omgekeerd ? a : b;
    if (w.tijd) [m.d, m.t] = nl(w.tijd);
    const afgelopen = w.status === 'afgelopen';
    const live = w.status === 'live' || w.status === 'bezig';
    if (w.sa !== undefined && (afgelopen || live)) { m.sa = omgekeerd ? w.sb : w.sa; m.sb = omgekeerd ? w.sa : w.sb; }
    if (live) m.live = true; else delete m.live;
    if (w.xa) { m.xa = omgekeerd ? w.xb : w.xa; m.xb = omgekeerd ? w.xa : w.xb; }
    if (w.nine.length) m.nine = w.nine.map(p => omgekeerd ? 3 - p : p); else delete m.nine;
    data.urls[link] = afgelopen && w.xa ? 'klaar' : 'gepland';
    if (JSON.stringify(m) !== voor) gewijzigd++;
  }
  data.matches.sort((x, y) => x.r - y.r || x.i - y.i);
  if (gewijzigd) data.updated = new Date().toISOString();
  fs.writeFileSync(BESTAND, JSON.stringify(data));
  console.log(`${links.length} wedstrijden bekeken, ${gewijzigd} gewijzigd`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
