const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function tryPopup(page, label, shopBase, pdUrl) {
  const out = { label, shopBase, steps: [] };
  try {
    await page.goto(pdUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
    out.steps.push({ url: page.url(), title: await page.title() });

    // Accept cookies if any
    for (const sel of [
      'button:has-text("Accept")',
      'button:has-text("ACCEPT")',
      '#truste-consent-button',
      'button:has-text("Agree")',
    ]) {
      const b = page.locator(sel).first();
      if (await b.isVisible({ timeout: 2000 }).catch(() => false)) {
        await b.click().catch(() => {});
        out.steps.push({ cookie: sel });
        break;
      }
    }

    // Add to cart / buy
    const buy = page
      .locator(
        '[data-an-la*="add to cart" i], button:has-text("Add to cart"), button:has-text("Buy now"), a:has-text("Buy now"), button:has-text("Continue")'
      )
      .first();
    if (await buy.isVisible({ timeout: 8000 }).catch(() => false)) {
      await buy.click();
      out.steps.push({ clickedBuy: true });
      await page.waitForTimeout(3000);
    }

    // Go cart / checkout
    await page.goto(shopBase + '/cart', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    out.steps.push({ cart: page.url() });

    const checkout = page
      .locator('a:has-text("Checkout"), button:has-text("Checkout"), [data-an-la*="checkout" i]')
      .first();
    if (await checkout.isVisible({ timeout: 8000 }).catch(() => false)) {
      await checkout.click();
      await page.waitForTimeout(4000);
    }

    // Guest continue?
    for (const sel of [
      'button:has-text("Continue as guest")',
      'a:has-text("Continue as guest")',
      'button:has-text("Guest")',
    ]) {
      const b = page.locator(sel).first();
      if (await b.isVisible({ timeout: 3000 }).catch(() => false)) {
        await b.click();
        out.steps.push({ guest: true });
        await page.waitForTimeout(3000);
        break;
      }
    }

    // Try jump to delivery step
    await page
      .goto(shopBase + '/checkout?step=CHECKOUT_STEP_DELIVERY', {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      })
      .catch(() => {});
    out.steps.push({ deliveryUrl: page.url() });

    // Fill postcode if needed
    const post = page.locator('input[name*="postal" i], input[placeholder*="post" i], input[id*="postal" i]').first();
    if (await post.isVisible({ timeout: 5000 }).catch(() => false)) {
      await post.fill('2000');
      out.steps.push({ postcode: '2000' });
      const apply = page.locator('button:has-text("Apply"), button:has-text("Continue"), button:has-text("Submit")').first();
      if (await apply.isVisible({ timeout: 2000 }).catch(() => false)) await apply.click();
      await page.waitForTimeout(3000);
    }

    // Find info link
    const link = page
      .locator(
        'a:has-text("Important Information"), button:has-text("Important Information"), a:has-text("Read Important"), a:has-text("important delivery")'
      )
      .first();
    out.linkVisible = await link.isVisible({ timeout: 10000 }).catch(() => false);
    out.linkText = out.linkVisible ? await link.innerText().catch(() => '') : null;

    if (out.linkVisible) {
      await link.click();
      await page.waitForTimeout(2000);
      const dialog = page.locator('[role="dialog"], .modal, .cdk-overlay-pane, mat-dialog-container').last();
      out.dialogVisible = await dialog.isVisible({ timeout: 5000 }).catch(() => false);
      if (out.dialogVisible) {
        out.dialogText = (await dialog.innerText().catch(() => '')).slice(0, 1500);
        out.dialogHtml = (await dialog.innerHTML().catch(() => '')).slice(0, 2000);
      }
      const shot = path.join(__dirname, `_au_popup_${label}.png`);
      await page.screenshot({ path: shot, fullPage: false });
      out.screenshot = shot;
    } else {
      // dump any link-like texts on page
      const texts = await page.locator('a, button').evaluateAll((els) =>
        els
          .map((e) => (e.textContent || '').trim())
          .filter((t) => /info|delivery|install|read/i.test(t))
          .slice(0, 40)
      );
      out.candidateLinks = texts;
      const shot = path.join(__dirname, `_au_popup_${label}_nolink.png`);
      await page.screenshot({ path: shot, fullPage: false });
      out.screenshot = shot;
    }
  } catch (e) {
    out.error = e.message;
  }
  return out;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  });
  const page = await context.newPage();

  const results = [];
  results.push(
    await tryPopup(
      page,
      'prod',
      'https://shop.samsung.com/au',
      'https://shop.samsung.com/au/tvs/qled-tv/98-inch-qn90f-neo-qled-4k-smart-tv-qa98qn90fawxxy/'
    )
  );
  results.push(
    await tryPopup(
      page,
      'stg2',
      'https://stg2.shop.samsung.com/au',
      'https://stg2.shop.samsung.com/au/tvs/qled-tv/75-inch-qn90d-neo-qled-4k-smart-tv-qa75qn90dawxxy/'
    )
  );

  fs.writeFileSync(path.join(__dirname, '_au_popup_ui_compare.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
