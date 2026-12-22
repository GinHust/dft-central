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
      const clockwiseInput = `&SYSTEM\n A = 1.0, nat = 1\n/\nCELL_PARAMETERS (alat)\n3 0 0\n-1.5 -2.5980762114 0\n0 0 30\nATOMIC_POSITIONS (crystal)\nMo 0 0 .5`;
      const clockwise = parseQE(clockwiseInput).frames[0];
      const clockwiseOrtho = orthorhombicFrame(clockwise);
      const clockwiseRoundTrip = parseQE(exportOrthorhombicQE(clockwiseInput, clockwiseOrtho)).frames[0];
      const pasted = [
        'CELL_PARAMETERS (alat=  1.88972599)',
        '  3.999009912   0.000000000   0.000000000',
        ' -1.999504956   3.463244175   0.000000000',
        '  0.000000000   0.000000000  30.000000000',
        '',
        'ATOMIC_POSITIONS (crystal)',
        'P  -0.0000000000  -0.0000000000  0.4628857621',
        'P   0.0000000000   0.0000000000  0.5371142379',
        'Sn  0.3333333333   0.6666666667  0.4199145160',
        'Sn  0.3333333333   0.6666666667  0.5800854840'
      ].join('\n');
      const pastedCell = parseQE(pasted).frames[0];
      const pastedOrtho = orthorhombicFrame(pastedCell);
      const pastedExport = exportOrthorhombicQE(pasted,pastedOrtho);
      const pastedRoundTrip = parseQE(pastedExport).frames[0];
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
        exportCellError: Math.max(...roundTrip.c.flatMap((v,i) => v.map((n,j) => Math.abs(n - transformed.c[i][j])))),
        clockwiseZ: clockwiseOrtho.c[2][2], clockwiseExportZ: clockwiseRoundTrip.c[2][2],
        clockwiseVolumeRatio: area(clockwiseOrtho.c) / area(clockwise.c),
        clockwiseAtomCount: clockwiseRoundTrip.atoms.length,
        pastedSourceZ: pastedCell.c[2][2], pastedOrthoZ: pastedOrtho.c[2][2],
        pastedExportZ: pastedRoundTrip.c[2][2],
        pastedExportCell: pastedExport.includes('0.0000000000  0.0000000000  30.0000000000'),
        pastedZCoordinates: pastedOrtho.atoms.map(atom=>atom.f[2]),
        pastedSnBasal: pastedOrtho.atoms[4].f.slice(0,2),
        otherExplicitAlat: parseQE(pasted.replace('1.88972599','2.0')).frames[0].c[2][2]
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
    assert(Math.abs(result.clockwiseZ - 30) < 1e-8);
    assert(Math.abs(result.clockwiseExportZ - 30) < 1e-8);
    assert(Math.abs(result.clockwiseVolumeRatio - 2) < 1e-8);
    assert.equal(result.clockwiseAtomCount, 2);
    assert.equal(result.pastedSourceZ, 30);
    assert.equal(result.pastedOrthoZ, 30);
    assert.equal(result.pastedExportZ, 30);
    assert.equal(result.pastedExportCell, true);
    assert.deepEqual(result.pastedZCoordinates,[0.4628857621,0.4628857621,0.5371142379,0.5371142379,0.419914516,0.419914516,0.580085484,0.580085484]);
    assert(Math.abs(result.pastedSnBasal[0]-0.5)<1e-9 && Math.abs(result.pastedSnBasal[1]-1/6)<1e-9);
    assert(Math.abs(result.otherExplicitAlat-60*0.529177210903)<1e-8);
    assert.equal(await page.locator('#source').inputValue(), '');
    assert.match(await page.locator('#source').getAttribute('placeholder'), /ATOMIC_POSITIONS \(crystal\)[\s\S]*CELL_PARAMETERS \(angstrom\)/);
    assert.equal(await page.locator('#formula').textContent(), 'C2');
    assert.equal(await page.evaluate(() => scene.length), 32);
    assert.equal(await page.locator('#alignOrigin').isChecked(), false);
    assert.equal(await page.evaluate(() => getComputedStyle($('source'), '::placeholder').color !== getComputedStyle($('source')).color), true);
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-graphene-placeholder.png') });
    await page.locator('#load').click();
    assert.match(await page.locator('#status').textContent(), /Chữ mờ Graphene chỉ là ví dụ/);
    const moBiI = `ATOMIC_SPECIES\nMo 95.95 Mo.upf\nBi 208.98 Bi.upf\nI 126.90 I.upf\nATOMIC_POSITIONS (crystal)\nMo 0 0 .5\nBi .3333333333 .6666666667 .5671322630\nI .3333333333 .6666666667 .4412882118\nCELL_PARAMETERS (angstrom)\n3.59 0 0\n-1.795 3.1090311996 0\n0 0 30`;
    await page.locator('#source').fill(moBiI);
    await page.locator('#load').click();
    assert.equal(await page.locator('#source').inputValue(), moBiI);
    assert.equal(await page.locator('#formula').textContent(), 'MoBiI');
    const hoverPoint = await page.evaluate(() => {
      const atom = projected.find(p => p.a.sourceIndex === 1 && !p.a.ghost && hitAtom(p.x, p.y)?.a.key === p.a.key);
      const rect = canvas.getBoundingClientRect();
      return atom && { x: rect.left + atom.x, y: rect.top + atom.y };
    });
    assert(hoverPoint, 'Phải tìm được nguyên tử Bi trên canvas');
    await page.mouse.move(hoverPoint.x, hoverPoint.y);
    assert.equal(await page.locator('#atomTooltip').isVisible(), false);
    await page.mouse.click(hoverPoint.x, hoverPoint.y);
    assert.equal(await page.locator('#atomTooltip').isVisible(), false);
    await page.mouse.dblclick(hoverPoint.x, hoverPoint.y);
    assert.equal(await page.locator('#atomTooltip').isVisible(), true);
    assert.match(await page.locator('#atomTooltip').textContent(), /Bi · nguyên tử 2/);
    assert.match(await page.locator('#atomTooltip').textContent(), /Tọa độ QE \(crystal\)/);
    assert.deepEqual(await page.locator('#atomTooltip .coord-grid em').allTextContents(),
      ['.3333333333', '.6666666667', '.5671322630']);
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-atom-tooltip.png') });
    await page.mouse.move(1, 1);
    assert.equal(await page.locator('#atomTooltip').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#atomTooltip').isVisible(), false);
    await page.evaluate(({ x, y }) => {
      for (let i = 0; i < 2; i++) canvas.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, pointerType: 'touch', clientX: x, clientY: y
      }));
    }, hoverPoint);
    assert.equal(await page.locator('#atomTooltip').isVisible(), true);
    await page.locator('#canvas').dispatchEvent('wheel', { deltaY: 20 });
    assert.equal(await page.locator('#atomTooltip').isVisible(), false);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('body *')].every(el =>
      getComputedStyle(el).fontFamily.toLowerCase().includes('arial'))), true);
    await page.locator('#tabDisplay').click();
    for (const group of ['network','fill','view','atoms']) {
      await page.locator(`[data-display-tab=${group}]`).click();
      assert.equal(await page.evaluate(() => $('displayPane').scrollHeight <= $('displayPane').clientHeight + 1), true);
    }
    await page.locator('[data-display-tab=network]').click();
    await page.locator('#ortho').check();
    await page.locator('#nx').fill('3');
    await page.locator('#nx').dispatchEvent('change');
    const copy = await page.evaluate(() => {
      const atom = projected.find(p => p.a.t[0] === 1 && !p.a.ghost && hitAtom(p.x, p.y)?.a.key === p.a.key);
      const rect = canvas.getBoundingClientRect();
      return atom && { x: rect.left + atom.x, y: rect.top + atom.y };
    });
    assert(copy, 'Phải tìm được bản sao trong supercell');
    await page.mouse.dblclick(copy.x, copy.y);
    assert.match(await page.locator('#atomTooltip').textContent(), /Ô đã chuyển đổi: nguyên tử/);
    assert.match(await page.locator('#atomTooltip').textContent(), /Bản sao supercell: \[1, 0, 0\]/);
    await page.getByRole('button', { name: 'Đóng thông tin nguyên tử' }).click();
    assert.equal(await page.locator('#atomTooltip').isVisible(), false);
    await page.locator('[data-display-tab=fill]').click();
    await page.locator('#cellFill').check();
    assert.equal(await page.locator('#exportQE').isEnabled(), true);
    assert.equal(await page.locator('#primitiveFill').isEnabled(), true);
    await page.locator('#primitiveFill').check();
    const currentRight = page.locator('.cell-step-button[data-cell-step="cellFill"][data-axis="0"][data-delta="1"]');
    const primitiveUp = page.locator('.cell-step-button[data-cell-step="primitiveFill"][data-axis="1"][data-delta="1"]');
    await currentRight.click();
    await primitiveUp.click();
    assert.equal(await page.locator('#cellShiftA').textContent(), '1');
    assert.equal(await page.locator('#primitiveShiftB').textContent(), '1');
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
    await currentRight.click();
    assert.equal(await page.evaluate(() => cellShift[0]), 2);
    assert.equal(await currentRight.isDisabled(), true);
    await page.evaluate(() => setOverlayShift('primitiveFill', [999, 999]));
    assert.equal(await page.evaluate(() => { const p = cartToFrac(add(mul(model.primitiveC[0], primitiveShift[0] + .5), mul(model.primitiveC[1], primitiveShift[1] + .5)), model.c); return p[0] >= -1e-7 && p[0] <= repeats()[0] + 1e-7 && p[1] >= -1e-7 && p[1] <= repeats()[1] + 1e-7; }), true);
    await page.locator('#moveCell').uncheck();
    await page.locator('[data-display-tab=network]').click();
    await page.locator('#nx').fill('1');
    await page.locator('#nx').dispatchEvent('change');
    assert.equal(await page.evaluate(() => cellShift[0]), 0);
    await page.locator('[data-display-tab=atoms]').click();
    await page.locator('#atomColorDetails summary').click();
    await page.getByRole('button', { name: 'Chọn màu nguyên tử Mo' }).click();
    assert.equal(await page.locator('#colorGrid button').count(), 169);
    assert.equal(await page.locator('#freeColorDetails').evaluate(el => el.open), false);
    await page.locator('#colorGrid [data-color="#fe8c01"]').click();
    assert.equal(await page.evaluate(() => color('Mo')), '#fe8c01');
    await page.locator('#freeColorDetails summary').click();
    assert.equal(await page.locator('#colorSquare').isVisible(), true);
    const square = await page.locator('#colorSquare').boundingBox();
    await page.mouse.click(square.x + square.width * .8, square.y + square.height * .25);
    assert.equal(await page.evaluate(() => atomOverrides.has('Mo')), true);
    await page.locator('#colorHex').fill('#12abef');
    await page.locator('#colorHex').dispatchEvent('change');
    assert.equal(await page.evaluate(() => color('Mo')), '#12abef');
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-color-picker.png') });
    await page.locator('#pickerClose').click();
    await page.locator('[data-display-tab=fill]').click();
    await page.locator('#cellFill').uncheck();
    await page.locator('#cellFillColor').click();
    await page.locator('#freeColorDetails summary').click();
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
    await page.locator('[data-display-tab=view]').click();
    assert.equal(await page.locator('[data-view=z]').textContent(), 'Mặt XY');
    await page.locator('[data-rotate-axis="x"][data-rotate-step="180"]').click();
    assert.equal(await page.evaluate(() => rotationAngles.x), 180);
    const flipped = await page.evaluate(() => axisGlyphs().map(({ label, projected, kind }) => ({ label, projected, kind })));
    assert.equal(flipped.find(g => g.label === 'Z').kind, 'end');
    assert(flipped.find(g => g.label === 'Z').projected[2] < 0);
    assert(flipped.find(g => g.label === 'Y').projected[1] < 0);
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-flipped-xy.png') });
    await page.locator('#rotateY').fill('37');
    await page.locator('#rotateY').dispatchEvent('change');
    assert.equal(await page.evaluate(() => rotationAngles.y), 37);
    const projectedMoves = await page.evaluate(() => {
      rotationAngles.x = 22; rotationAngles.z = -19;
      return ['x','y','z','iso'].map(plane => { setView(plane); return [orient(screenPlaneVector(1,0)),orient(screenPlaneVector(0,1))]; });
    });
    for (const [right, up] of projectedMoves) {
      assert(Math.abs(right[0] - 1) < 1e-8 && Math.abs(right[1]) < 1e-8);
      assert(Math.abs(up[0]) < 1e-8 && Math.abs(up[1] - 1) < 1e-8);
    }
    await page.locator('#resetRotation').click();
    assert.deepEqual(await page.evaluate(() => rotationAngles), { x: 0, y: 0, z: 0 });
    await page.locator('[data-view=z]').click();
    await page.locator('#moveDistance').fill('1.2');
    await page.locator('[data-move-dir="right"]').click();
    await page.locator('[data-move-dir="up"]').click();
    assert.deepEqual(await page.evaluate(() => structureTranslation.map(n => Number(n.toFixed(5)))), [1.2, 1.2, 0]);
    await page.locator('[data-view=x]').click();
    await page.locator('[data-move-dir="up"]').click();
    assert.deepEqual(await page.evaluate(() => structureTranslation.map(n => Number(n.toFixed(5)))), [1.2, 1.2, 1.2]);
    await page.locator('#resetTranslation').click();
    assert.deepEqual(await page.evaluate(() => structureTranslation), [0, 0, 0]);
    await page.locator('#moveStructure').check();
    assert.match(await page.locator('#stage .hint').textContent(), /tịnh tiến/);
    const moveBox = await page.locator('#canvas').boundingBox();
    await page.mouse.move(moveBox.x + moveBox.width / 2, moveBox.y + moveBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(moveBox.x + moveBox.width / 2 + 40, moveBox.y + moveBox.height / 2 - 20, { steps: 4 });
    await page.mouse.up();
    assert(await page.evaluate(() => norm(structureTranslation)) > .1);
    await page.locator('#moveStructure').uncheck();
    assert.match(await page.locator('#stage .hint').textContent(), /Nhấp đúp xem tọa độ/);
    await page.locator('#resetTranslation').click();
    const beforeDetails = (await page.locator('#canvas').boundingBox()).width;
    await page.locator('#toggleDetails').click();
    await page.waitForFunction(width => document.querySelector('#canvas').getBoundingClientRect().width > width + 100, beforeDetails);
    assert.equal(await page.locator('#toggleDetails').getAttribute('aria-expanded'), 'false');
    await page.locator('#toggleDetails').click();
    assert.equal(await page.locator('#toggleDetails').getAttribute('aria-expanded'), 'true');
    await page.locator('[data-view=perspective]').click();
    assert.equal(await page.evaluate(() => model.atoms.length), 6);
    await page.locator('[data-display-tab=atoms]').click();
    await page.locator('#eraseMode').check();
    const target = await page.evaluate(() => { const r = canvas.getBoundingClientRect(), p = projected[0]; return { x: r.left + p.x, y: r.top + p.y }; });
    await page.mouse.move(target.x - 8, target.y - 8);
    await page.mouse.down();
    await page.mouse.move(target.x + 8, target.y + 8, { steps: 4 });
    await page.mouse.up();
    const selectedForRemoval = await page.evaluate(() => eraseAtoms.size);
    assert(selectedForRemoval >= 1);
    const originalVisible = await page.evaluate(() => scene.length);
    await page.locator('#radius').focus();
    await page.keyboard.press('Delete');
    assert.equal(await page.evaluate(() => scene.length), originalVisible);
    await page.locator('#eraseSelected').focus();
    await page.keyboard.press('Delete');
    assert((await page.evaluate(() => scene.length)) < originalVisible);
    assert.equal(await page.evaluate(() => links.every(link => scene.includes(link.a) && scene.includes(link.b))), true);
    await page.locator('#eraseUndo').click();
    assert.equal(await page.evaluate(() => scene.length), originalVisible);
    await page.locator('#eraseMode').uncheck();
    await page.locator('[data-display-tab=network]').click();
    await page.locator('#nx').fill('1');
    await page.locator('#nx').dispatchEvent('change');
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-perspective.png') });
    assert.match(await page.evaluate(() => canvas.toDataURL('image/png')), /^data:image\/png;base64,/);
    const exportResolution = await page.evaluate(() => {
      const before = [canvas.width, canvas.height, projected.length, cellPolygons.length];
      const highResolution = renderExportCanvas();
      const after = [canvas.width, canvas.height, projected.length, cellPolygons.length];
      return { width: highResolution.width, height: highResolution.height, before, after,
        png: highResolution.toDataURL('image/png').startsWith('data:image/png;base64,') };
    });
    assert(exportResolution.width >= 3000, 'PNG xuất phải rộng ít nhất 3000 px');
    assert(exportResolution.height > exportResolution.before[1]);
    assert.deepEqual(exportResolution.after, exportResolution.before, 'Kết xuất PNG không được thay đổi canvas tương tác');
    assert.equal(exportResolution.png, true);
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#png').click()
    ]);
    assert.match(pngDownload.suggestedFilename(), /_structure_\d+px\.png$/);
    await page.setViewportSize({ width: 393, height: 852 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('[data-view=perspective]').isVisible(), true);
    assert.equal(await page.locator('#zoomPercent').isVisible(), true);
    await page.locator('[data-display-tab=atoms]').click();
    await page.locator('#atomColorDetails summary').click();
    for (const group of ['network','fill','view','atoms']) {
      await page.locator(`[data-display-tab=${group}]`).click();
      assert.equal(await page.evaluate(() => $('displayPane').scrollHeight <= $('displayPane').clientHeight + 1), true);
    }
    await page.locator('#atomColorDetails summary').click();
    await page.getByRole('button', { name: 'Chọn màu nguyên tử Mo' }).click();
    const mobilePicker = await page.locator('.color-popover').boundingBox();
    assert(mobilePicker.x >= 0 && mobilePicker.x + mobilePicker.width <= 393);
    assert(mobilePicker.y >= 0 && mobilePicker.y + mobilePicker.height <= 852);
    await page.locator('#freeColorDetails summary').click();
    await page.waitForFunction(() => { const r = document.querySelector('.color-popover').getBoundingClientRect(); return r.y >= 0 && r.bottom <= innerHeight; });
    const expandedPicker = await page.locator('.color-popover').boundingBox();
    assert(expandedPicker.y >= 0 && expandedPicker.y + expandedPicker.height <= 852);
    await page.locator('#colorHex').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('#colorHex').isVisible(), true);
    await page.locator('#pickerClose').click();
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-mobile.png') });
    await page.locator('#toggleDetails').click();
    assert.equal(await page.locator('#layout').getAttribute('class'), 'layout details-closed');
    await page.locator('[data-mobile=pairs]').click();
    assert.equal(await page.locator('#detailsPanel').isVisible(), true);
    await page.locator('[data-mobile=display]').click();
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator('[data-display-tab=network]').click();
    await page.locator('#nx').fill('3');
    await page.locator('#nx').dispatchEvent('change');
    await page.locator('#ny').fill('2');
    await page.locator('#ny').dispatchEvent('change');
    await page.locator('[data-view=z]').click();
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-z-unitcell.png') });
    const alignedCells = await page.evaluate(() => {
      const input = `&SYSTEM\n A = 3, nat = 2\n/\nCELL_PARAMETERS (alat)\n1 0 0\n-.5 .8660254038 0\n0 0 30\nATOMIC_POSITIONS (crystal)\nMo .18 .22 .5\nS .52 .64 .5`;
      loadText(input, 'Kiểm tra đỉnh ô mạng');
      $('ortho').checked = true;
      chooseFrame(0);
      $('nx').value = '5'; $('ny').value = '3'; buildScene(true);
      const rawPosition = fracToCart(normalized(model.atoms[0].f), model.c);
      const before = scene.find(atom => atom.i === 0 && atom.t.every(n => n === 0)).p;
      const unchangedBefore = norm(sub(before, rawPosition));
      $('cell').checked = true; buildScene(true);
      const edgeCounts = [cellEdges.length];
      for (let i = 0; i < 5; i++) buildScene(false);
      edgeCounts.push(cellEdges.length);
      const exportBefore = exportOrthorhombicQE(input, model);
      const bondsBefore = baseLinks.map(link => link.d.toFixed(8)).sort();
      $('alignOrigin').checked = true; buildScene(true);
      const origin = model.atoms[0].f;
      const sites = model.atoms.map(atom => normalized([atom.f[0] - origin[0], atom.f[1] - origin[1], atom.f[2]]));
      const error = type => Math.max(...overlayCorners(type).map(corner => {
        const frac = normalized(cartToFrac(corner, model.c));
        return Math.min(...sites.map(site => norm(sub(frac, site))));
      }));
      const firstAtom = scene.find(atom => atom.i === 0 && atom.t.every(n => n === 0));
      const displayOriginError = norm(sub(firstAtom.p, overlayCorners('cellFill')[0]));
      const sourceUnchanged = model.atoms[0].f[0] !== 0 && model.atoms[0].f[1] !== 0;
      const initial = [error('cellFill'), error('primitiveFill')];
      setOverlayShift('cellFill', [1, 0]);
      setOverlayShift('primitiveFill', [1, 0]);
      return { initial, shifted: [error('cellFill'), error('primitiveFill')], displayOriginError, sourceUnchanged, unchangedBefore, edgeCounts,
        exportUnchanged: exportBefore === exportOrthorhombicQE(input, model),
        bondsUnchanged: JSON.stringify(bondsBefore) === JSON.stringify(baseLinks.map(link => link.d.toFixed(8)).sort()) };
    });
    assert(alignedCells.initial.every(error => error < 1e-6));
    assert(alignedCells.shifted.every(error => error < 1e-6));
    assert(alignedCells.displayOriginError < 1e-6);
    assert.equal(alignedCells.sourceUnchanged, true);
    assert(alignedCells.unchangedBefore < 1e-6);
    assert.deepEqual(alignedCells.edgeCounts, [12, 12]);
    assert.equal(alignedCells.exportUnchanged, true);
    assert.equal(alignedCells.bondsUnchanged, true);
    await page.screenshot({ path: path.resolve(__dirname, '..', '.preview', 'qe-viewer-aligned-cells.png') });
    assert.equal(await page.evaluate(() => { $('ortho').checked = false; chooseFrame(0); return $('alignOrigin').checked; }), false);
    await page.locator('#tabData').click();
    await page.locator('#example').click();
    assert.equal(await page.locator('#source').inputValue(), '');
    assert.equal(await page.locator('#formula').textContent(), 'C2');
    assert.equal(await page.evaluate(() => scene.length), 32);
    assert.equal(await page.locator('#alignOrigin').isChecked(), false);
    assert.deepEqual(errors, []);
    console.log('QE Viewer: alat, cell display, orthorhombic export, atom erase/undo, keyboard Delete, perspective and responsive render passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
