// Tijdelijke proef: welke bron geeft 180's/finishes per wedstrijd vanaf GitHub?
const UA = 'kipclub-darts/1.0 (+https://github.com/sangersbjorn-wq/kipclub)';
const haal = async u => { try { const r = await fetch(u, { headers: { 'user-agent': UA } }); return [r.status, await r.text()]; } catch (e) { return [0, String(e)]; } };
const [s, h] = await haal('https://mastercaller.com/tournaments/pdc-world-championship/2027/results');
console.log('results', s, h.length);
const links = [...new Set(h.match(/https:\/\/mastercaller\.com\/(?:matches|match)\/[^"'\s]+/g) || [])];
console.log('matchlinks', links.length, links.slice(0, 5));
const hrefs = [...new Set(h.match(/href="[^"]+"/g) || [])].filter(x => !/players|flags|tournaments\/pdc-world-championship\/2027\/results/.test(x));
console.log('overige links', hrefs.slice(0, 60).join(' '));
const hood = links.find(l => /hood/.test(l)) || links[0];
if (hood) { const [s2, m] = await haal(hood); const t = m.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); console.log('match', hood, s2); for (const k of ['180', 'Checkout', 'checkout', '100+', '140+', 'Highest']) { const i = t.indexOf(k); console.log(k, i >= 0 ? t.slice(Math.max(0, i - 200), i + 200) : '-'); } }
for (const u of ['https://www.flashscore.com/darts/', 'https://www.flashscore.nl/darts/', 'https://www.dartsdatabase.co.uk/', 'https://www.pdc.tv/']) { const [st] = await haal(u); console.log(u, st); }
