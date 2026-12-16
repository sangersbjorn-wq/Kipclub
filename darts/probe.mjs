// Tijdelijke proef: welke bron geeft 180's/finishes per wedstrijd vanaf GitHub?
const UA = 'kipclub-darts/1.0 (+https://github.com/sangersbjorn-wq/kipclub)';
const haal = async u => { try { const r = await fetch(u, { headers: { 'user-agent': UA } }); return [r.status, await r.text()]; } catch (e) { return [0, String(e)]; } };
const tekst = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const toon = (naam, h, ...ks) => { const t = tekst(h); console.log('##', naam, t.length); for (const k of ks) { const i = t.indexOf(k); console.log('  ', k, i >= 0 ? t.slice(Math.max(0, i - 150), i + 350) : '-'); } };
let [s, h] = await haal('https://www.dartsdatabase.co.uk/EventList.aspx?Year=2026');
console.log('dd eventlist', s); const ev = [...new Set(h.match(/href="[^"]*EventResults[^"]*"/g) || [])]; console.log(ev.filter(x => /World|eid=/i.test(x)).slice(0, 40).join(' '));
const wc = (h.match(/<a[^>]+href="([^"]*)"[^>]*>[^<]*World (?:Darts )?Championship[^<]*<\/a>/gi) || []).slice(0, 10); console.log('wc', wc.join(' | '));
[s, h] = await haal('https://mastercaller.com/matchcenter'); console.log('matchcenter', s); console.log([...new Set(h.match(/href="https:\/\/mastercaller\.com\/[^"]*"/g) || [])].filter(x => !/tournaments\/|players|css|rankings/.test(x)).slice(0, 40).join(' '));
[s, h] = await haal('https://www.pdc.tv/tournaments/world-championship'); console.log('pdc', s); toon('pdc', h, '180', 'Hood');
