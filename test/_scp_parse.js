const fs = require('fs');
const path = require('path');
const t = fs.readFileSync(path.join(__dirname, '_scp_page.html'), 'utf8');
console.log('next idx', t.indexOf('__NEXT_DATA__'));
const m = t.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
if (m) {
  fs.writeFileSync(path.join(__dirname, '_scp_next.json'), m[1]);
  console.log('next len', m[1].length);
  try {
    const j = JSON.parse(m[1]);
    console.log(JSON.stringify(j, null, 2).slice(0, 5000));
  } catch (e) {
    console.log('parse err', e.message);
  }
}
const urls = [...t.matchAll(/\/[a-zA-Z0-9_\/.-]*(?:serial|eligib|gcic|warranty|validate|standalone|care)[a-zA-Z0-9_\/.-]*/gi)].map(x => x[0]);
console.log('urls', [...new Set(urls)].slice(0, 80));
const chunks = [...t.matchAll(/_next\/static\/[^"']+\.js/g)].map(x => x[0]);
console.log('chunks', [...new Set(chunks)].slice(0, 30));
