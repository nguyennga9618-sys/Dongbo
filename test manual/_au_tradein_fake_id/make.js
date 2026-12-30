const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const out = __dirname;

const frontHtml = `<!DOCTYPE html><html><body style="margin:0;background:#1a3a5c;font-family:Arial,sans-serif">
<div style="width:640px;height:400px;background:linear-gradient(135deg,#c8d8e8,#eef4fa);padding:24px;box-sizing:border-box;position:relative;border:2px solid #234">
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
    <div>
      <div style="font-size:13px;font-weight:700;color:#123;letter-spacing:1px">AUSTRALIAN DRIVER LICENCE</div>
      <div style="font-size:11px;color:#345;margin-top:2px">NEW SOUTH WALES</div>
    </div>
    <div style="width:56px;height:56px;border-radius:50%;background:#0b5cab;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px">NSW</div>
  </div>
  <div style="display:flex;gap:20px;margin-top:20px">
    <div style="width:120px;height:150px;background:#9ab;border:1px solid #567;display:flex;align-items:flex-end;justify-content:center;color:#234;font-size:11px;padding-bottom:8px">PHOTO</div>
    <div style="flex:1;font-size:13px;color:#112;line-height:1.55">
      <div><b>Licence No</b> 12345678</div>
      <div><b>Surname</b> TESTUSER</div>
      <div><b>Given names</b> ALEX SAMPLE</div>
      <div><b>Date of birth</b> 01/01/1990</div>
      <div><b>Address</b> 12 Test St Sydney NSW 2000</div>
      <div><b>Expiry</b> 01/01/2030 &nbsp; <b>Class</b> C</div>
    </div>
  </div>
  <div style="position:absolute;bottom:14px;right:20px;font-size:10px;color:#456">UAT DUMMY — NOT A REAL ID</div>
</div>
</body></html>`;

const backHtml = `<!DOCTYPE html><html><body style="margin:0;background:#1a3a5c;font-family:Arial,sans-serif">
<div style="width:640px;height:400px;background:linear-gradient(135deg,#d6dee8,#f2f5f8);padding:24px;box-sizing:border-box;border:2px solid #234;position:relative">
  <div style="font-size:14px;font-weight:700;color:#123;margin-bottom:12px">DRIVER LICENCE — REVERSE</div>
  <div style="height:48px;background:repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px);margin:8px 0 16px"></div>
  <div style="font-size:12px;color:#112;line-height:1.6">
    <div><b>Card Number</b> ACCT-000003</div>
    <div><b>Conditions</b> None</div>
    <div><b>Donor</b> Yes</div>
    <div style="margin-top:16px;font-size:11px;color:#445">This card remains the property of Transport for NSW.<br/>If found please return to any motor registry.</div>
  </div>
  <div style="position:absolute;bottom:14px;right:20px;font-size:10px;color:#456">UAT DUMMY — NOT A REAL ID</div>
</div>
</body></html>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 680, height: 440 } });

  async function shot(html, file) {
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await page.locator('div').first().screenshot({ path: path.join(out, file), type: 'jpeg', quality: 90 });
  }

  await shot(frontHtml, 'licence_front.jpg');
  await shot(backHtml, 'licence_back.jpg');
  await browser.close();

  for (const f of ['licence_front.jpg', 'licence_back.jpg']) {
    const p = path.join(out, f);
    console.log(p, fs.statSync(p).size, 'bytes');
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
