const fs = require('fs');
const path = require('path');
const prod = JSON.parse(fs.readFileSync(path.join(__dirname, '_au_prod_summaries.json'), 'utf8'));

for (const [code, v] of Object.entries(prod)) {
  const plain = (v.summary || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\n{2,}/g, '\n')
    .trim();
  console.log('\n==========', code, '==========');
  console.log('linkText:', v.linkText);
  console.log(plain.slice(0, 1200));
}
