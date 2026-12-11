/* Rasterize the single SVG brand mark for iOS and PWA install metadata. */
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const root = path.resolve(__dirname, '..');
  const svg = fs.readFileSync(path.join(root, 'icon.svg'));
  const source = `data:image/svg+xml;base64,${svg.toString('base64')}`;
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    for (const size of [180, 192, 512]) {
      const page = await browser.newPage({viewport:{width:size,height:size},deviceScaleFactor:1});
      await page.setContent(`<body style="margin:0;background:transparent"><img src="${source}" width="${size}" height="${size}" style="display:block"></body>`);
      await page.locator('img').evaluate(image => image.decode());
      await page.locator('img').screenshot({path:path.join(root,`icon-${size}.png`),omitBackground:true});
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
