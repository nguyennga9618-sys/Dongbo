const { request } = require('playwright');

const ids = [
  'ST18A674', 'SP49A214', 'SW55A818', 'SP06A734', 'SW28A888', 'ST78A591', 'SW07A935', 'SP21A109',
  'SW79A192', 'SP95A368', 'SP72A016', 'SW14A533', 'SP40A283', 'ST42A078', 'ST06A150', 'SP45A076',
  'SP97A770', 'SP09A148', 'SP18A130', 'ST76A212', 'ST92A978', 'SP39A086', 'SP40A285', 'ST51A663',
  'SP77A411', 'SP42A681', 'ST88A789', 'SP69A627', 'ST78A609', 'ST15A735', 'ST41A483', 'ST34A897',
  'ST32A501', 'ST95A375', 'ST81A005', 'ST72A023', 'ST13A339', 'ST67A231', 'ST30A105', 'ST04A357',
  'ST97A771', 'ST76A213', 'SP07A823', 'ST80A915', 'ST45A583',
];

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 60000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Accept: '*/*' },
  });
  await ctx.get('https://stg2.shop.samsung.com/getcookie.html', { failOnStatusCode: false });

  const probeId = 'ST32A501';
  const probes = [
    `https://stg2.shop.samsung.com/au/servicesv2/checkServiceID?serviceID=${probeId}&provider=ASURION`,
    `https://stg2.shop.samsung.com/au/servicesv2/checkServiceID?serviceID=${probeId}&provider=ASURION&callback=cb`,
    `https://s2-sma-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/au/servicesv2/checkServiceID?serviceID=${probeId}&provider=ASURION`,
  ];
  for (const u of probes) {
    const r = await ctx.get(u, { failOnStatusCode: false });
    const t = (await r.text()).replace(/\s+/g, ' ').slice(0, 220);
    console.log('PROBE', r.status(), t);
  }

  const free = [];
  const used = [];
  const other = [];
  for (const id of ids) {
    const u = `https://stg2.shop.samsung.com/au/servicesv2/checkServiceID?serviceID=${id}&provider=ASURION`;
    const r = await ctx.get(u, { failOnStatusCode: false });
    const t = (await r.text()).replace(/\s+/g, ' ').slice(0, 250);
    const row = { id, status: r.status(), body: t };
    if (/not exist|does not exist|available|unused/i.test(t)) free.push(row);
    else if (/already|exists|exist|used|in use/i.test(t)) used.push(row);
    else other.push(row);
  }
  console.log('FREE', free.map((x) => x.id + ' ' + x.body).slice(0, 20));
  console.log('USED sample', used.slice(0, 5));
  console.log('OTHER sample', other.slice(0, 8));
  console.log('counts', { free: free.length, used: used.length, other: other.length });
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
