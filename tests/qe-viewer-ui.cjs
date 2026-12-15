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
      const complete = `&CONTROL\n calculation = 'scf'\n/\n&SYSTEM\n ibrav = 4, A = 3.59, nat = 1, ntyp = 1, ecutwfc = 50\n/\n&ELECTRONS\n conv_thr = 1.0d-8\n/\nATOMIC_SPECIES\nMo 95.95 Mo.upf\n${input.slice(input.indexOf('CELL_PARAMETERS'))}\nK_POINTS gamma`;
      const exported = exportOrthorhombicQE(complete, transformed);
      const roundTrip = parseQE(exported).frames[0];
      const area = cell => Math.abs(dot(cell[0], cross(cell[1], cell[2])));
      return {
        length: norm(source.c[0]), fallbackLength: norm(fallback.frames[0].c[0]),
        warning: fallback.warnings.join(' '), hex: isHexCell(source.c),
        atoms: transformed.atoms.length, angle: angle(transformed.c[0], transformed.c[1]),
        volumeRatio: area(transformed.c) / area(source.c),
        exportedNat: roundTrip.atoms.length, exportedAngle: angle(roundTrip.c[0], roundTrip.c[1]),
        settingsPreserved: /ecutwfc\s*=\s*50/.test(exported) && /ibrav\s*=\s*0/.test(exported) && /nat\s*=\s*2/.test(exported),
        oldScaleRemoved: !/\bA\s*=\s*3\.59/.test(exported),
        cartesianAligned: transformed.c[0][1] === 0 && transformed.c[0][2] === 0 && transformed.c[1][0] === 0 && transformed.c[1][2] === 0,
        systemAOne: /\bA\s*=\s*1(?:\.0+)?\b/.test(exported),
        alatHeader: /CELL_PARAMETERS \(alat\)/.test(exported),
        exportCellError: Math.max(...roundTrip.c.flatMap((v,i) => v.map((n,j) => Math.abs(n - transformed.c[i][j]))))
      };
    });
    assert(Math.abs(result.length - 3.59) < 1e-8);
    assert.equal(result.fallbackLength, 1);
    assert.match(result.warning, /1 alat = 1 Å/);
    assert.equal(result.hex, true);
    assert.equal(result.atoms, 2);
    assert(Math.abs(result.angle - 90) < 1e-6);
    assert(Math.abs(result.volumeRatio - 2) < 1e-6);
    assert.equal(result.exportedNat, 2);
    assert(Math.abs(result.exportedAngle - 90) < 1e-6);
    assert.equal(result.settingsPreserved, true);
    assert.equal(result.oldScaleRemoved, true);
    assert.notEqual(await page.evaluate(() => color('Mo')), '#2986c8');
    assert.notEqual(await page.evaluate(() => color('Bi')), '#e36d91');
    assert.equal(result.cartesianAligned, true);
    assert.equal(result.systemAOne, true);
    assert.equal(result.alatHeader, true);
    assert(result.exportCellError < 1e-8);
    await page.locator('#tabDisplay').click();
    await page.locator('#cellFill').check();
    await page.locator('#ortho').check();
    assert.equal(await page.locator('#exportQE').isEnabled(), true);
    assert.equal(await page.locator('#primitiveFill').isEnabled(), true);
    await page.locator('#primitiveFill').check();
    await page.locator('#nx').fill('3');
    await page.locator('#nx').dispatchEvent('change');
    await page.locator('#cellShiftA').fill('1.25');
    await page.locator('#cellShiftA').dispatchEvent('change');
    await page.locator('#primitiveShiftB').fill('0.8');
    await page.locator('#primitiveShiftB').dispatchEvent('change');
    const overlayState = await page.evaluate(() => ({
      count: cellPolygons.length,
      current: overlayCorners('cellFill')[0],
      primitive: overlayCorners('primitiveFill')[0],
      primitiveAngle: angle(model.primitiveC[0], model.primitiveC[1]),
      shifts: [cellShift[0], primitiveShift[1]]
    }));
    assert.equal(overlayState.count, 2);
    assert.deepEqual(overlayState.shifts, [1, 1]);
    assert(Math.abs(overlayState.primitiveAngle - 120) < 1e-5);
    assert.notDeepEqual(overlayState.current, overlayState.primitive);
    await page.locator('[data-view=z]').click();
    await page.locator('#moveCell').check();
    const dragPoint = await page.evaluate(() => {
      const r = canvas.getBoundingClientRect(), p = cellPolygons[1].plane;
      return { x: r.left + (p[0].x + p[1].x + p[2].x + p[3].x) / 4,
        y: r.top + (p[0].y + p[1].y + p[2].y + p[3].y) / 4,
        dx: (p[1].x - p[0].x) * 1.1, dy: (p[1].y - p[0].y) * 1.1 };
    });
    await page.mouse.move(dragPoint.x, dragPoint.y);
    await page.mouse.down();
    await page.mouse.move(dragPoint.x + dragPoint.dx, dragPoint.y + dragPoint.dy, { steps: 5 });
    await page.mouse.up();
    assert.equal(await page.evaluate(() => primitiveShift[0]), 1);
    const dragAgain = await page.evaluate(() => { const r = canvas.getBoundingClientRect(), p = cellPolygons[1].plane; return { x: r.left + (p[0].x + p[1].x + p[2].x + p[3].x) / 4, y: r.top + (p[0].y + p[1].y + p[2].y + p[3].y) / 4 }; });
    await page.mouse.move(dragAgain.x, dragAgain.y);
    await page.mouse.down();
    await page.mouse.move(dragAgain.x + 800, dragAgain.y + 500, { steps: 4 });
    await page.mouse.up();
    assert.equal(await page.evaluate(() => { const p = cartToFrac(add(mul(model.primitiveC[0], primitiveShift[0] + .5), mul(model.primitiveC[1], primitiveShift[1] + .5)), model.c); return p[0] >= -1e-7 && p[0] <= repeats()[0] + 1e-7 && p[1] >= -1e-7 && p[1] <= repeats()[1] + 1e-7; }), true);
    await page.locator('#cellShiftA').fill('999');
    await page.locator('#cellShiftA').dispatchEvent('change');
    assert.equal(await page.evaluate(() => cellShift[0]), 2);
    await page.locator('#primitiveShiftA').fill('999');
    await page.locator('#primitiveShiftA').dispatchEvent('change');
    assert.equal(await page.evaluate(() => { const p = cartToFrac(add(mul(model.primitiveC[0], primitiveShift[0] + .5), mul(model.primitiveC[1], primitiveShift[1] + .5)), model.c); return p[0] >= -1e-7 && p[0] <= repeats()[0] + 1e-7 && p[1] >= -1e-7 && p[1] <= repeats()[1] + 1e-7; }), true);
    await page.locator('#moveCell').uncheck();
    await page.locator('#nx').fill('1');
    await page.locator('#nx').dispatchEvent('change');
    assert.equal(await page.evaluate(() => cellShift[0]), 0);
    await page.getByRole('button', { name: 'Chọn màu nguyên tử Mo' }).click();
    assert.equal(await page.locator('#colorSquare').isVisible(), true);
    const square = await page.locator('#colorSquare').boundingBox();
    await page.mouse.click(square.x + square.width * .8, square.y + square.height * .25);
    assert.equal(await page.evaluate(() => atomOverrides.has('Mo')), true);
    await page.locator('#colorHex').fill('#12abef');
    await page.locator('#colorHex').dispatchEvent('change');
    assert.equal(await page.evaluate(() => color('Mo')), '#12abef');
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-color-picker.png') });
    await page.locator('#pickerClose').click();
    await page.locator('#cellFill').uncheck();
    await page.locator('#cellFillColor').click();
    await page.locator('#colorHex').fill('#00ff00');
    await page.locator('#colorHex').dispatchEvent('change');
    assert.equal(await page.evaluate(() => cellFillColor), '#00ff00');
    assert.equal(await page.locator('#cellFill').isChecked(), true);
    await page.locator('#pickerClose').click();
    assert.equal(await page.locator('#zoomPercent').inputValue(), '');
    await page.locator('#zoomPercent').fill('150');
    await page.locator('#zoomPercent').dispatchEvent('change');
    assert.equal(await page.evaluate(() => zoom), 1.5);
    assert.equal(await page.locator('#zoomActual').textContent(), '150%');
    const canvasBox = await page.locator('#canvas').boundingBox();
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
    await page.mouse.wheel(0, -160);
    await page.waitForFunction(() => zoom > 1.5);
    assert.equal(await page.locator('#zoomPercent').inputValue(), '');
    await page.locator('#fit').click();
    assert.equal(await page.evaluate(() => zoom), 1);
    assert.equal(await page.locator('#stats .metric').first().locator('strong').textContent(), '3.590 Å');
    await page.locator('[data-view=perspective]').click();
    assert.equal(await page.locator('[data-view=perspective]').getAttribute('class'), 'active');
    assert.equal(await page.evaluate(() => perspective), true);
    for (const plane of ['x', 'y', 'z']) {
      await page.locator(`[data-view=${plane}]`).click();
      const glyphs = await page.evaluate(() => axisGlyphs().map(({ label, kind, projected }) => ({ label, kind, projected })));
      assert.equal(glyphs.filter(g => g.kind === 'end').length, 1);
      assert.equal(glyphs.find(g => g.kind === 'end').label.toLowerCase(), plane);
      assert(glyphs.filter(g => g.kind === 'arrow').every(g => Math.hypot(g.projected[0], g.projected[1]) > .9));
      if (plane === 'x') await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-axis-x.png') });
    }
    await page.locator('[data-view=perspective]').click();
    assert.equal(await page.evaluate(() => model.atoms.length), 6);
    await page.locator('#eraseMode').check();
    const target = await page.evaluate(() => { const r = canvas.getBoundingClientRect(), p = projected[0]; return { x: r.left + p.x, y: r.top + p.y }; });
    await page.mouse.move(target.x - 8, target.y - 8);
    await page.mouse.down();
    await page.mouse.move(target.x + 8, target.y + 8, { steps: 4 });
    await page.mouse.up();
    const selectedForRemoval = await page.evaluate(() => eraseAtoms.size);
    assert(selectedForRemoval >= 1);
    const originalVisible = await page.evaluate(() => scene.length);
    await page.locator('#nx').focus();
    await page.keyboard.press('Delete');
    assert.equal(await page.evaluate(() => scene.length), originalVisible);
    await page.locator('#eraseSelected').focus();
    await page.keyboard.press('Delete');
    assert((await page.evaluate(() => scene.length)) < originalVisible);
    assert.equal(await page.evaluate(() => links.every(link => scene.includes(link.a) && scene.includes(link.b))), true);
    await page.locator('#eraseUndo').click();
    assert.equal(await page.evaluate(() => scene.length), originalVisible);
    await page.locator('#eraseMode').uncheck();
    await page.locator('#nx').fill('1');
    await page.locator('#nx').dispatchEvent('change');
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-perspective.png') });
    assert.match(await page.evaluate(() => canvas.toDataURL('image/png')), /^data:image\/png;base64,/);
    await page.setViewportSize({ width: 393, height: 852 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('[data-view=perspective]').isVisible(), true);
    assert.equal(await page.locator('#zoomPercent').isVisible(), true);
    await page.getByRole('button', { name: 'Chọn màu nguyên tử Mo' }).click();
    const mobilePicker = await page.locator('.color-popover').boundingBox();
    assert(mobilePicker.x >= 0 && mobilePicker.x + mobilePicker.width <= 393);
    assert(mobilePicker.y >= 0 && mobilePicker.y + mobilePicker.height <= 852);
    await page.locator('#pickerClose').click();
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-mobile.png') });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator('#nx').fill('3');
    await page.locator('#nx').dispatchEvent('change');
    await page.locator('#ny').fill('2');
    await page.locator('#ny').dispatchEvent('change');
    await page.locator('[data-view=z]').click();
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-z-unitcell.png') });
    assert.deepEqual(errors, []);
    console.log('QE Viewer: alat, cell display, orthorhombic export, atom erase/undo, keyboard Delete, perspective and responsive render passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
