// Headless screenshots. Usage: node shots.js '<json list>'   each item: {url, out, wait?, full?, fill?, click?}
const { chromium } = require('playwright');
(async () => {
  const items = JSON.parse(process.argv[2]);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, locale: 'en-US', timezoneId: 'UTC' });
  for (const it of items) {
    const page = await context.newPage();
    await page.goto(it.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(it.wait || 4000);
    // Never show e-mail addresses (ArgoCD prints the commit author).
    await page.evaluate(() => {
      const re = /<?[\w.+-]+@[\w-]+\.[\w.]+>?/g;
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (re.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(re, '<email>');
    }).catch(() => {});
    await page.screenshot({ path: `/out/${it.out}`, fullPage: !!it.full });
    console.log('saved', it.out);
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
