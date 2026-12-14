// Plak dit in een tabblad op https://www.live-darts.com (bijv. de speelschema-pagina) via de ingebouwde browser.
// Het leest de statistieken van alle afgelopen WK-wedstrijden en geeft JSON terug voor darts/merge-stats.mjs.
// Overslaan: zet window.KLAAR = [lijst met wedstrijd-urls] om al verwerkte wedstrijden niet opnieuw te lezen.
(async () => {
  const STAT = { '3-dartsgemiddelde': 'avg', "180's": 't180', '140+': 't140', '100+': 't100', 'Hoogste finish': 'hf', 'Finishpercentage': 'co' };
  const RONDE = { 'Laatste 128': 1, 'Laatste 64': 2, 'Laatste 32': 3, 'Laatste 16': 4, 'Kwartfinale': 5, 'Kwartfinales': 5, 'Halve finale': 6, 'Halve finales': 6, 'Finale': 7 };
  const getal = s => parseFloat(String(s).replace('%', '').replace(',', '.')) || 0;
  const vandaag = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date());
  const pagina = await fetch('/nl/pdc-nieuws/wk-darts/speelschema-wk-darts-2027/').then(r => r.text());
  const links = [...new Set(pagina.match(/\/nl\/wedstrijd\/[a-z0-9-]+-pdc-world-championship-26-27-\d{4}-\d\d-\d\d\//g) || [])]
    .filter(l => l.slice(-11, -1) <= vandaag && !(window.KLAAR || []).includes(l));
  const uit = [];
  const lees = async l => {
    const d = new DOMParser().parseFromString(await fetch(l).then(r => r.text()), 'text/html');
    const chip = d.querySelector('.ld-entityhead__meta .ld-chip')?.textContent.trim().toLowerCase();
    if (chip !== 'afgelopen') return;
    const h1 = d.querySelector('h1.ld-pagehead__title');
    const [na, nb] = h1.childNodes[0].textContent.split(/\s+vs\s+/).map(s => s.trim());
    const ronde = RONDE[(h1.querySelector('.ld-pagehead__event')?.textContent.split('·')[1] || '').trim()] || 0;
    const xa = {}, xb = {};
    d.querySelectorAll('li').forEach(li => { const k = STAT[li.querySelector('.ld-cmp__label')?.textContent.trim()]; if (k) { xa[k] = getal(li.querySelector('.ld-cmp__va').textContent); xb[k] = getal(li.querySelector('.ld-cmp__vb').textContent); } });
    if (!Object.keys(xa).length) return;
    const nine = [...d.querySelectorAll('.ld-legs__leg')].filter(x => parseInt(x.querySelector('.ld-legs__darts')?.textContent) === 9).map(x => x.classList.contains('is-p1') ? 1 : 2);
    uit.push({ url: l, na, nb, ronde, xa, xb, nine });
  };
  for (let i = 0; i < links.length; i += 6) await Promise.all(links.slice(i, i + 6).map(l => lees(l).catch(() => {})));
  return JSON.stringify(uit);
})()
