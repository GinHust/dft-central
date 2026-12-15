const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('file:///' + path.resolve(__dirname, '..', 'qe-viewer.html').replace(/\\/g, '/'));
    const result = await page.evaluate(() => {
      const input = `&SYSTEM\n  A = 3.59, nat = 1\n/\nCELL_PARAMETERS (alat)\n1 0 0\n-.5 .8660254038 0\n0 0 8\nATOMIC_POSITIONS (crystal)\nMo 0 0 .5`;
      const parsed = parseQE(input), source = parsed.frames[0], transformed = orthorhombicFrame(source);
      const fallback = parseQE(input.replace('A = 3.59, ', ''));
      const area = cell => Math.abs(dot(cell[0], cross(cell[1], cell[2])));
      return {
        length: norm(source.c[0]), fallbackLength: norm(fallback.frames[0].c[0]),
        warning: fallback.warnings.join(' '), hex: isHexCell(source.c),
        atoms: transformed.atoms.length, angle: angle(transformed.c[0], transformed.c[1]),
        volumeRatio: area(transformed.c) / area(source.c),
        green: document.documentElement.outerHTML.includes('#00FF00')
      };
    });
    assert(Math.abs(result.length - 3.59) < 1e-8);
    assert.equal(result.fallbackLength, 1);
    assert.match(result.warning, /1 alat = 1 Å/);
    assert.equal(result.hex, true);
    assert.equal(result.atoms, 2);
    assert(Math.abs(result.angle - 90) < 1e-6);
    assert(Math.abs(result.volumeRatio - 2) < 1e-6);
    await page.locator('#tabDisplay').click();
    await page.locator('#cellFill').check();
    await page.locator('#ortho').check();
    assert.equal(await page.locator('#stats .metric').first().locator('strong').textContent(), '3.590 Å');
    await page.locator('[data-view=perspective]').click();
    assert.equal(await page.locator('[data-view=perspective]').getAttribute('class'), 'active');
    assert.equal(await page.evaluate(() => perspective), true);
    assert.equal(await page.evaluate(() => model.atoms.length), 6);
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-perspective.png') });
    assert.match(await page.evaluate(() => canvas.toDataURL('image/png')), /^data:image\/png;base64,/);
    await page.setViewportSize({ width: 393, height: 852 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('[data-view=perspective]').isVisible(), true);
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-mobile.png') });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator('#nx').fill('3');
    await page.locator('#nx').dispatchEvent('change');
    await page.locator('#ny').fill('2');
    await page.locator('#ny').dispatchEvent('change');
    await page.locator('[data-view=z]').click();
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-z-unitcell.png') });
    assert.deepEqual(errors, []);
    console.log('QE Viewer: alat, shaded cell, hexagonal transformation, perspective, browser render passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
