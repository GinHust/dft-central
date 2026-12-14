const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

(async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const start = source.indexOf("$('dialog-input').addEventListener('keydown'");
  const end = source.indexOf('\n});', start) + 4;
  assert(start >= 0 && end > start, 'Enter handler exists');
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    const page = await browser.newPage();
    await page.setContent('<dialog id="action-dialog"><form method="dialog"><button value="cancel">Close</button><label id="dialog-label">ID<input id="dialog-input"></label><button id="dialog-confirm" value="confirm">Hoán đổi</button></form></dialog>');
    await page.evaluate(script => {
      window.$ = id => document.getElementById(id);
      eval(script);
      $('action-dialog').showModal();
    }, source.slice(start,end));
    await page.locator('#dialog-input').fill('336');
    await page.locator('#dialog-input').press('Enter');
    assert.equal(await page.locator('#action-dialog').evaluate(dialog => dialog.returnValue), 'confirm');
    assert.equal(await page.locator('#action-dialog').evaluate(dialog => dialog.open), false);
    console.log('Enter confirms the swap input.');
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
