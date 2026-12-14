const UA = 'Mozilla/5.0 (compatible; kipclub-darts/1.0; +https://github.com/sangersbjorn-wq/kipclub)';
for (const u of ['https://www.live-darts.com/robots.txt','https://www.live-darts.com/nl/wedstrijd/chris-dobey-vs-cor-dekker-pdc-world-championship-26-27-2026-12-13/','https://mastercaller.com/tournaments/pdc-world-championship/2027/results','https://mastercaller.com/robots.txt','https://www.dartsorakel.com/','https://en.wikipedia.org/w/api.php?action=parse&page=2027_PDC_World_Darts_Championship&prop=sections&format=json']) {
  try { const r = await fetch(u, { headers: { 'user-agent': UA } }); const t = await r.text(); console.log(r.status, u, r.headers.get('server'), t.slice(0, 300).replace(/\s+/g, ' ')); } catch (e) { console.log('ERR', u, e.message); }
}
