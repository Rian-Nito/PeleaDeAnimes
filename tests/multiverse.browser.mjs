import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', hmr: false, ws: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  const screenshots = process.env.PELEA_TEST_SCREENSHOTS;
  const screenshot = async (name) => {
    if (screenshots) await page.screenshot({ path: join(screenshots, `${name}.png`) });
  };
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    if (localStorage.ab3d_progression_v1) return;
    localStorage.ab3d_progression_v1 = JSON.stringify({
      unlockedGearIds: ['gojo_cyber_head', 'gojo_cyber_torso'],
      equipped: { gojo: { head: 'gojo_cyber_head', torso: 'gojo_cyber_torso' } },
      multiverse: { version: 1 },
    });
  });
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });
  const hookShowcase = () => page.evaluate(async () => {
    const { BattleGame } = await import('/src/game.ts');
    const showcase = BattleGame.prototype.setMenuShowcase;
    BattleGame.prototype.setMenuShowcase = function (...args) {
      window.testShowcase = this;
      return showcase.apply(this, args);
    };
  });
  await hookShowcase();
  await page.locator('#btn-armory-toggle').click();
  const legacy = await page.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1));
  assert.equal(legacy.multiverse.version, 2);
  assert.ok(legacy.unlockedGearIds.includes('mv_legacy_palette_gojo_cyber_torso'));
  assert.equal(legacy.equipped.gojo.inheritedPalettes.length, 2);
  await page.locator('#mv-category-models').click();
  const gear = page.locator('#armory-items');
  await gear.getByRole('button', { name: /Gojo 3D.*Bloqueado/ }).click();
  assert.match(await page.locator('#mv-inspection').innerText(), /Prévia de Gojo 3D/);
  assert.equal(await gear.getByRole('button', { name: 'Equipar' }).count(), 0);
  await page.waitForFunction(() => {
    const visor = window.testShowcase?.showcaseP1Rig?.body.getObjectByName('Gojo_Blindfold');
    let color;
    visor?.traverse(node => {
      for (const material of [node.material].flat()) {
        if (material?.name === 'Gojo_Blindfold_Fabric') color = material.color.getHex();
      }
    });
    return color === 0x06b6d4;
  });
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.body.getObjectByName('Gojo_Eye_Details')?.visible &&
      !rig.body.getObjectByName('Gojo_Blindfold')?.visible &&
      rig.body.getObjectByName('gojo-base-blindfold-awakened')?.visible;
  });
  await page.locator('#mv-base').click();
  await page.locator('#mv-category-equipment').click();
  await gear.getByRole('button', { name: /Óculos do Professor.*Bloqueado/ }).click();
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() =>
    window.testShowcase.showcaseP1Rig.mountedGear.head.awakening.roots[0].visible);
  assert.equal(await gear.getByRole('button', { name: 'Equipar' }).count(), 0);
  await page.locator('#mv-base').click();
  const selectFighter = name => page.locator('#armory-fighter-tabs').getByRole('button', { name }).click();
  await selectFighter(/gyro zeppeli/i);
  await page.locator('#mv-category-models').click();
  await gear.getByRole('button', { name: /Carrasco de Nápoles/ }).click();
  assert.equal(await gear.getByRole('button', { name: 'Equipar conjunto' }).count(), 0);
  await page.waitForFunction(() =>
    window.testShowcase?.showcaseP1Rig?.mountedMeshIds?.torso === 'mvx_gyro_executioner_torso');
  await selectFighter(/barba branca/i);
  await page.locator('#mv-category-powers').click();
  await page.locator('#mv-rarity').selectOption('epic');
  await gear.getByRole('button', { name: /Gura Infernal.*Bloqueado/ }).click();
  assert.equal(await gear.getByRole('button', { name: 'Equipar' }).count(), 0);
  await page.locator('#mv-power-demo').click();
  await page.waitForFunction(() => !!window.testShowcase.scene.getObjectByName('power-theme-ember'));
  await page.locator('#mv-rarity').selectOption('');
  await selectFighter(/gojo satoru/i);
  await page.locator('#mv-boxes').click();
  const dialog = page.locator('#mv-rewards');
  await dialog.getByText('Ferramentas de desenvolvimento').click();
  await dialog.getByText('Gerar caixa selecionada').click();
  await dialog.getByRole('button', { name: 'Abrir caixa' }).click();
  await dialog.getByText('Novo na coleção').first().waitFor();
  const before = await page.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1));
  assert.equal(before.multiverse.boxes.bronze, 0);
  assert.equal(before.multiverse.receipt.rewards.length, 3);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await hookShowcase();
  await page.locator('#btn-armory-toggle').click();
  await page.locator('#mv-boxes').click();
  assert.equal(await dialog.getByText('Novo na coleção').count(), 3);
  await screenshot('multiverse-rewards');
  await dialog.getByRole('button', { name: 'Ver Awakening' }).first().click();
  assert.notEqual(await page.locator('#mv-inspection').textContent(), '');
  assert.equal(await page.locator('#mv-awaken').getAttribute('aria-pressed'), 'true');
  await page.locator('#mv-base').click();
  await page.locator('#mv-boxes').click();
  await dialog.getByRole('button', { name: 'Recolher' }).click();
  await dialog.getByText('Ferramentas de desenvolvimento').click();
  await dialog.getByText('Desbloquear catálogo').click();
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await selectFighter(/barba branca/i);
  await page.locator('#mv-category-models').click();
  await gear.getByRole('button', { name: /Imperador da Maré/ }).click();
  await gear.getByRole('button', { name: 'Equipar conjunto' }).click();
  await page.locator('#mv-category-equipment').click();
  await page.locator('#armory-slots').getByRole('button', { name: /Equipamento/ }).click();
  await gear.getByRole('button', { name: /Lâmina do Imperador/ }).click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await page.locator('#mv-category-powers').click();
  await gear.getByRole('button', { name: /Ruptura do Mundo/ }).click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.awakened && rig.powerProfile?.id === 'mvc_whitebeard_rupture' &&
      rig.powerAttachments.some(part => part.visible) && rig.mountedGear.weapon.awakening.roots[0].visible;
  });
  await screenshot('roster-whitebeard-awakening');
  await page.locator('#mv-power-demo').click();
  await page.waitForFunction(() => !!window.testShowcase.scene.children.find(node => node.name === 'power-theme-rupture'));
  await selectFighter(/simon/i);
  await page.locator('#mv-category-models').click();
  await gear.getByRole('button', { name: /Ás da Brigada/ }).click();
  await page.waitForFunction(() => window.testShowcase.showcaseP1Rig.mountedMeshIds.torso === 'mvx_simon_ace_torso');
  await screenshot('roster-simon-awakening');
  await selectFighter(/gojo satoru/i);
  await gear.getByRole('button', { name: /Guardião Prismático/ }).click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.awakened && rig.sixEyes.visible && rig.mountedMeshIds.torso === 'mvx_gojo_prism_guard_torso';
  });
  await screenshot('roster-gojo-awakening');
  await selectFighter(/gyro zeppeli/i);
  await page.locator('#mv-category-models').click();
  await page.locator('#mv-set').selectOption('colecao:Rotação Áurea');
  await gear.getByRole('button', { name: /Mestre da Rotação Infinita/ }).click();
  await gear.getByRole('button', { name: 'Equipar conjunto' }).click();
  await page.locator('#mv-category-equipment').click();
  await page.locator('#armory-slots').getByRole('button', { name: /Steel Balls/ }).click();
  await gear.getByRole('button', { name: /Núcleo da Rotação Infinita/ }).click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.handBall.visible && rig.mountedMeshIds.steelBall === 'mvx_gyro_ball_infinite';
  });
  await page.locator('#armory-slots').getByRole('button', { name: /Montaria/ }).click();
  await gear.getByRole('button', { name: /Valkyrie Áurea/ }).click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.mount.visible && rig.mountedGear.mount.awakening.roots[0].visible;
  });
  await screenshot('expansion-gyro-mounted');
  await selectFighter(/itadori/i);
  await page.locator('#mv-base').click();
  await page.locator('#mv-category-models').click();
  await gear.getByRole('button', { name: /Maldição Aprisionada/ }).click();
  await gear.getByRole('button', { name: 'Equipar conjunto' }).click();
  await page.locator('#mv-category-equipment').click();
  await page.locator('#armory-slots').getByRole('button', { name: /Equipamento/ }).click();
  await gear.getByRole('button', { name: /Correntes do Receptáculo/ }).click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await screenshot('expansion-itadori-base');
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.awakened && !rig.mountedGear.head.roots[0].visible &&
      rig.mountedGear.torso.awakening.roots[0].visible && rig.mountedGear.weapon.awakening.roots[0].visible;
  });
  await screenshot('expansion-itadori-awakening');
  await selectFighter(/gojo satoru/i);
  await page.locator('#mv-base').click();
  await page.locator('#mv-category-equipment').click();
  await page.locator('#armory-slots').getByRole('button', { name: /Cabeça/ }).click();
  await gear.getByRole('button', { name: /Óculos do Professor/ }).click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await page.locator('#armory-slots').getByRole('button', { name: /Tronco/ }).click();
  await gear.getByRole('button', { name: /Uniforme Marfim Inverso/ }).click();
  await page.locator('#mv-compare').click();
  assert.match(await page.locator('#mv-inspection').innerText(), /Comparando/);
  await page.locator('#mv-compare').click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await page.locator('#mv-category-palettes').click();
  await gear.getByRole('button', { name: /^Celestial/ }).click();
  await gear.getByRole('button', { name: 'Equipar' }).click();
  await page.locator('#mv-preset-name').fill('Marfim Celestial');
  await page.locator('#mv-preset-save').click();
  await screenshot('multiverse-armory');
  await page.setViewportSize({ width: 414, height: 896 });
  await page.locator('#mv-turn').click();
  await screenshot('multiverse-armory-mobile');
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.locator('#btn-armory-close').click();
  await page.evaluate(async () => {
    const { BattleGame } = await import('/src/game.ts');
    const start = BattleGame.prototype.startMatch;
    BattleGame.prototype.startMatch = function (...args) {
      window.testMatch = this;
      return start.apply(this, args);
    };
  });
  await page.locator('[data-mode=training]').click();
  await page.locator('#btn-fight').click();
  await page.waitForFunction(() => !!window.testMatch?.p1);
  const matchAppearance = await page.evaluate(() => {
    const rig = window.testMatch.p1.rig;
    return {
      mounted: rig.mountedMeshIds,
      collar: rig.mountedGear.torso.roots[0].children[0].material.color.getHex(),
      lens: rig.mountedGear.head.roots[0].children[0].material.color.getHex(),
      hair: rig.head.getObjectByName('gojo-base-hair').material.color.getHex(),
    };
  });
  assert.equal(matchAppearance.mounted.head, 'mv_gojo_specs');
  assert.equal(matchAppearance.mounted.torso, 'gojo_crimson_torso');
  assert.equal(matchAppearance.collar, 0xe5dfdb);
  assert.equal(matchAppearance.lens, 0x5e75ac);
  assert.equal(matchAppearance.hair, 0xa8caf1);
  await page.evaluate(() => { window.testMatch.p1.stormGauge = 100; });
  await page.keyboard.press('g');
  await page.waitForFunction(() => window.testMatch.p1.rig.awakened);
  const transform = await page.evaluate(() => {
    const rig = window.testMatch.p1.rig;
    return {
      glasses: rig.root.getObjectByName('mv_gojo_specs').visible,
      eyes: rig.sixEyes.visible,
      temples: rig.mountedGear.head.awakening.roots[0].visible,
      trim: rig.mountedGear.torso.awakening.roots[0].children[0].material.color.getHex(),
    };
  });
  assert.deepEqual(transform, { glasses: false, eyes: true, temples: true, trim: 0xa7c9ff });
  await page.waitForFunction(() => window.testMatch.cinematicTimer <= 0 && window.testMatch.p1.rig.awakened);
  await screenshot('multiverse-training');
  const resetAndExpire = async () => {
    await page.evaluate(() => { window.testMatch.p1.hp -= 10; });
    await page.keyboard.press('Backspace');
    await page.waitForFunction(() => window.testMatch.p1.hp === window.testMatch.p1.maxHp);
    assert.equal(await page.evaluate(() => window.testMatch.p1.rig.awakened), true);
    await page.evaluate(() => { window.testMatch.p1.awakeningTimer = .025; });
    await page.waitForFunction(() => !window.testMatch.p1.rig.awakened);
  };
  await resetAndExpire();
  const roster = [
    ['whitebeard', { torso: 'mvx_whitebeard_imperial_torso', weapon: 'mvx_whitebeard_weapon_imperial', powerStyle: 'mvc_whitebeard_rupture' }, ['torso', 'weapon']],
    ['simon', { torso: 'mvx_simon_celestial_torso', weapon: 'mvx_simon_weapon_helix', powerStyle: 'mvc_simon_infinite' }, ['torso', 'weapon']],
    ['itadori', { head: 'mvx_itadori_imprisoned_head', torso: 'mvx_itadori_imprisoned_torso', body: 'mvx_itadori_imprisoned_body', weapon: 'mvx_itadori_fists_chains', powerStyle: 'mvc_itadori_calamity' },
      ['head', 'torso', 'weapon']],
    ['gyro', { torso: 'mvx_gyro_infinite_torso', steelBall: 'mvx_gyro_ball_infinite', mount: 'mvx_gyro_mount_golden', powerStyle: 'mvc_gyro_ratio' }, ['torso', 'steelBall', 'mount']],
  ];
  for (const [p1, loadout, transformed] of roster) {
    await page.evaluate(({ p1, loadout }) => {
      window.testMatch.startMatch({
        p1, p2: 'gojo', mode: 'training', difficulty: 'normal',
        p1Loadout: { head: null, torso: null, body: null, weapon: null, ...loadout, palette: 'mv_palette_imperial' },
      });
      window.testMatch.p1.stormGauge = 100;
    }, { p1, loadout });
    if (p1 === 'whitebeard') {
      await page.keyboard.press('1');
      await page.waitForFunction(() => window.testMatch.vfx.projectiles.some(projectile => projectile.power?.id === 'mvc_whitebeard_rupture' && projectile.radius === 1.5));
      await page.keyboard.press('Backspace');
      await page.evaluate(() => { window.testMatch.p1.stormGauge = 100; });
    }
    await page.keyboard.press('g');
    await page.waitForFunction(transformed => {
      const rig = window.testMatch.p1.rig;
      return rig.awakened && transformed.every(slot => rig.mountedGear[slot].awakening.roots.every(root => root.visible));
    }, transformed);
    await resetAndExpire();
    await page.waitForFunction(transformed => {
      const rig = window.testMatch.p1.rig;
      return !rig.awakened && transformed.every(slot => rig.mountedGear[slot].awakening.roots.every(root => !root.visible));
    }, transformed);
  }
  assert.deepEqual(errors, []);
  console.log('Multiverso: prévias base e desperta, recuperação de caixa e ciclo de Awakening dos cinco lutadores no Treino.');
} finally {
  await browser?.close();
  await server.close();
}
