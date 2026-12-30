const { request } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const SOS = process.argv.slice(2).length ? process.argv.slice(2) : ['1373044027', '1373044645'];
const BRITY = process.env.BRITY_TOKEN;

(async () => {
  const ctx = await request.newContext({
    ignoreHTTPSErrors: true,
    timeout: 120000,
    extraHTTPHeaders: { 'User-Agent': 'Mozilla/5.0', Authorization: 'Bearer ' + BRITY },
  });

  const processes = await (
    await ctx.get('https://bwrpa.samsungsds.com:8777/asset/api/v1/objects/type/process')
  ).json();
  const normal = processes.find((p) => p.name === 'D2C_eStore_NERP_Normal_Process');
  const normalEx = processes.find((p) => p.name === 'D2C_eStore_NERP_NormalEx_Process');

  for (const so of SOS) {
    for (const proc of [normal, normalEx]) {
      const res = await ctx.post('https://bwrpa.samsungsds.com:8777/scheduler/api/v1/jobs', {
        data: {
          processId: proc.id,
          jobParameter: JSON.stringify({ inNormalSaleOrder: so }),
        },
        failOnStatusCode: false,
      });
      const body = await res.json().catch(async () => ({ raw: await res.text() }));
      console.log(so, proc.name, res.status(), JSON.stringify(body).slice(0, 500));
    }
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
