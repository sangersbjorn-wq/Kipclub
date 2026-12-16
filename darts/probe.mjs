const UA = 'kipclub-darts/1.0 (+https://github.com/sangersbjorn-wq/kipclub)';
const r = await fetch('https://www.flashscore.nl/darts/', { headers: { 'user-agent': UA } }); const h = await r.text();
console.log('fs', r.status, [...new Set(h.match(/\/darts\/[a-z0-9-]+\/[a-z0-9-]+\//g) || [])].filter(x => /wk|world|wereld/i.test(x)).join(' '));
