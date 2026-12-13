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
  const networkPage = await browser.newPage();
  try {
    await networkPage.goto(new URL('/@vite/client', server.resolvedUrls.local[0]).href);
    const networkResult = await networkPage.evaluate(async () => {
      const { NetManager } = await import('/src/engine/net.ts');
      const host = new NetManager();
      const guest = new NetManager();
      host.simulatedLatencyMs = guest.simulatedLatencyMs = 180;
      const peers = [];
      const withTimeout = (promise, label) => new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(label)), 7000);
        promise.then(value => { clearTimeout(timeout); resolve(value); },
          error => { clearTimeout(timeout); reject(error); });
      });
      const connect = async () => {
        const a = new RTCPeerConnection({ iceServers: [] });
        const b = new RTCPeerConnection({ iceServers: [] });
        peers.push(a, b);
        const local = a.createDataChannel('pelea');
        const remote = new Promise(resolve => b.addEventListener('datachannel', event => resolve(event.channel), { once: true }));
        const gather = async (peer, description) => {
          await peer.setLocalDescription(description);
          if (peer.iceGatheringState !== 'complete') await withTimeout(new Promise(resolve => {
            const ready = () => {
              if (peer.iceGatheringState !== 'complete') return;
              peer.removeEventListener('icegatheringstatechange', ready);
              resolve();
            };
            peer.addEventListener('icegatheringstatechange', ready);
          }), 'ICE local excedeu o prazo');
        };
        await gather(a, await a.createOffer());
        await b.setRemoteDescription(a.localDescription);
        await gather(b, await b.createAnswer());
        await a.setRemoteDescription(b.localDescription);
        const other = await withTimeout(remote, 'RTCDataChannel remoto indisponível');
        await withTimeout(Promise.all([local, other].map(channel => channel.readyState === 'open' ? Promise.resolve() :
          new Promise(resolve => channel.addEventListener('open', resolve, { once: true })))), 'RTCDataChannel não abriu');
        return [local, other];
      };
      const bind = (channel, net) => {
        net.setupConnection({
          on(event, callback) {
            if (event === 'open') queueMicrotask(callback);
            else if (event === 'data') channel.addEventListener('message', e => callback(JSON.parse(e.data)));
            else channel.addEventListener(event, callback);
          },
          send: message => channel.send(JSON.stringify(message)),
          close: () => channel.close(),
        });
      };
      try {
        const original = await connect();
        const replacement = await connect();
        const received = [];
        host.onMessage = message => received.push(message);
        bind(original[0], guest);
        bind(original[1], host);
        await Promise.resolve();
        guest.send({ type: 'guest_input', moveX: 0, moveZ: 0, blocking: false,
          action: { kind: 'ultimate', selection: 'maximum' } });
        bind(replacement[0], guest);
        bind(replacement[1], host);
        original.forEach(channel => channel.close());
        await Promise.resolve();
        guest.send({ type: 'reconnect_ack' });
        const done = new Promise(resolve => {
          host.onMessage = message => {
            received.push(message);
            if (message.type === 'reconnect_ack') setTimeout(resolve, 200);
          };
        });
        await withTimeout(done, 'O ACK da conexão substituta não chegou');
        return received;
      } finally {
        host.disconnect();
        guest.disconnect();
        peers.forEach(peer => peer.close());
      }
    });
    assert.deepEqual(networkResult, [{ type: 'reconnect_ack' }]);
    console.log('P2P local: RTCDataChannel com 180 ms simulados descarta o comando da conexão anterior.');
  } finally {
    await networkPage.close();
  }
  const errors = [];
  const screenshots = process.env.PELEA_TEST_SCREENSHOTS;
  const screenshot = async (name) => {
    if (screenshots) await page.screenshot({ path: join(screenshots, `${name}.png`) });
  };
  const chooseFromTitle = async (destination) => {
    if (!await page.locator('#title-overlay').isVisible()) await page.locator('#btn-back-title').click();
    await page.locator(`#title-btn-${destination}`).click();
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
    const { BattleGame } = await import('/src/engine/game.ts');
    const showcase = BattleGame.prototype.setMenuShowcase;
    BattleGame.prototype.setMenuShowcase = function (...args) {
      window.testShowcase = this;
      return showcase.apply(this, args);
    };
  });
  await hookShowcase();
  await chooseFromTitle('armory');
  const legacy = await page.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1));
  assert.equal(legacy.multiverse.version, 3);
  assert.ok(legacy.unlockedGearIds.includes('mv_palette_neon'));
  assert.equal(legacy.equipped.gojo.inheritedPalettes.length, 2);
  const gear = page.locator('#armory-items');
  const equip = page.locator('#mv-equip-selection');
  const models = page.locator('#mv-catalog-mode');
  const areas = page.locator('#mv-edit-tabs');
  const showAreas = async () => {
    if (await areas.isHidden()) await page.locator('#btn-armory-close').click();
  };
  const setSlot = async (area, slot) => {
    await showAreas();
    await page.locator(`[data-armory-area="${area}"]`).click();
    await page.locator(`[data-armory-slot="${slot}"]`).click();
  };
  const pickPiece = async (area, slot, id, equipPiece = true) => {
    const name = await page.evaluate(async id => {
      const { getGearById } = await import('/src/engine/progression.ts');
      return getGearById(id)?.name;
    }, id);
    assert.ok(name, id);
    await setSlot(area, slot);
    await gear.getByText(name, { exact: true }).click();
    if (equipPiece && await equip.isVisible()) await equip.click();
  };
  await areas.waitFor();
  assert.equal(await areas.locator('button:visible').count(), 4);
  assert.equal(await gear.isHidden(), true);
  assert.equal(await page.locator('#mv-detail').isHidden(), true);
  await screenshot('armario-inicial');
  await models.click();
  await page.waitForFunction(() => [...document.querySelectorAll('#armory-items img')].length === 2
    && [...document.querySelectorAll('#armory-items img')].every(image => image.naturalWidth > 0));
  await gear.getByRole('button', { name: /Gojo 3D.*Bloqueado/ }).click();
  assert.match(await page.locator('#mv-inspection').innerText(), /Prévia de Gojo 3D/);
  assert.equal(await equip.isHidden(), true);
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
  await showAreas();
  assert.equal(await page.locator('#mv-edit-tabs button:visible').count(), 4);
  assert.equal(await gear.isHidden(), true);
  await screenshot('armario-areas');
  await page.locator('[data-armory-area="head"]').press('Enter');
  assert.equal(await page.locator('#mv-area-title').innerText(), 'Cabeça');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.armoryArea), 'head');
  await setSlot('head', 'head');
  await page.locator('#mv-search-toggle').click();
  await page.locator('#mv-search').fill('oculos');
  assert.equal(await gear.getByRole('button', { name: /Óculos do Professor/ }).count(), 1);
  assert.equal(await gear.getByRole('button', { name: /Capuz/ }).count(), 0);
  await page.locator('#mv-search-toggle').click();
  assert.equal(await page.locator('#mv-area-title').innerText(), 'Cabeça');
  await screenshot('armario-cabeca');
  await gear.getByRole('button', { name: /Óculos do Professor.*Bloqueado/ }).click();
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() =>
    window.testShowcase.showcaseP1Rig.mountedGear.head.awakening.roots[0].visible);
  assert.equal(await equip.isHidden(), true);
  await page.locator('#mv-base').click();
  const selectFighter = name => page.locator('#armory-fighter-tabs').getByRole('button', { name }).click();
  await selectFighter(/gyro zeppeli/i);
  await showAreas();
  assert.equal(await models.isHidden(), true);
  await pickPiece('body', 'torso', 'mvx_gyro_executioner_torso', false);
  assert.match(await page.locator('#mv-inspection').textContent(), /Conjunto Carrasco de Nápoles/i);
  assert.equal(await equip.isHidden(), true);
  await page.waitForFunction(() =>
    window.testShowcase?.showcaseP1Rig?.mountedMeshIds?.torso === 'mvx_gyro_executioner_torso');
  await selectFighter(/barba branca/i);
  await setSlot('style', 'powerStyle');
  await gear.getByRole('button', { name: /Gura Infernal.*Bloqueado/ }).click();
  assert.equal(await equip.isHidden(), true);
  await page.locator('#mv-power-demo').click();
  await page.waitForFunction(() => !!window.testShowcase.scene.getObjectByName('power-theme-ember'));
  await selectFighter(/gojo satoru/i);
  await page.locator('#mv-boxes').click();
  const dialog = page.locator('#mv-rewards');
  await dialog.getByText('Ferramentas de desenvolvimento').click();
  await dialog.getByText('Gerar caixa selecionada').click();
  await page.evaluate(() => {
    window.restoreArmoryRandom = Math.random;
    Math.random = () => 0;
  });
  try {
    await dialog.getByRole('button', { name: 'Abrir caixa' }).click();
  } finally {
    await page.evaluate(() => { Math.random = window.restoreArmoryRandom; });
  }
  await dialog.getByText('Novo na coleção').first().waitFor();
  const before = await page.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1));
  assert.equal(before.multiverse.boxes.bronze, 0);
  assert.equal(before.multiverse.receipt.rewards.length, 3);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await hookShowcase();
  await chooseFromTitle('armory');
  await page.locator('#mv-boxes').click();
  assert.equal(await dialog.getByText('Novo na coleção').count(), 3);
  await screenshot('multiverse-rewards');
  const rewardSlot = await page.evaluate(async rewards => {
    const { getGearById } = await import('/src/engine/progression.ts');
    return rewards.map(reward => getGearById(reward.itemId ?? null)).find(Boolean)?.slot;
  }, before.multiverse.receipt.rewards);
  assert.ok(rewardSlot);
  await dialog.getByRole('button', { name: 'Ver no Despertar' }).first().click();
  assert.ok(await page.locator(`#mv-slots [data-armory-slot="${rewardSlot}"][aria-pressed="true"]`).isVisible());
  assert.notEqual(await page.locator('#mv-inspection').textContent(), '');
  assert.equal(await page.locator('#mv-awaken').getAttribute('aria-pressed'), 'true');
  await page.locator('#mv-base').click();
  await page.locator('#mv-boxes').click();
  await dialog.getByRole('button', { name: 'Recolher' }).click();
  await dialog.getByText('Ferramentas de desenvolvimento').click();
  await dialog.getByText('Desbloquear catálogo').click();
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await selectFighter(/sasuke/i);
  await setSlot('style', 'palette');
  assert.equal(await page.locator('[data-armory-slot="powerStyle"]').count(), 0);
  assert.equal(await page.locator('#mv-power-demo').isHidden(), true);
  for (const [area, slot] of [
    ['head', 'head'], ['body', 'torso'], ['body', 'body'], ['gear', 'weapon'],
  ]) {
    await pickPiece(area, slot, `mvx_sasuke_crimson_${slot}`);
  }
  const sasukeLook = await page.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1).equipped.sasuke);
  for (const slot of ['head', 'torso', 'body', 'weapon']) assert.equal(sasukeLook[slot], `mvx_sasuke_crimson_${slot}`);
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.awakened && rig.body.getObjectByName('hebi-wing-left').visible &&
      rig.mountedGear.torso.awakening.roots[0].visible && rig.mountedGear.weapon.awakening.roots[0].visible;
  }, undefined, { timeout: 30000 });
  await screenshot('sasuke-crimson-awakening');
  console.log('Sasuke no Multiverso: Crimson montado peça por peça e conferido no Despertar.');
  await selectFighter(/barba branca/i);
  await setSlot('gear', 'weapon');
  await gear.getByRole('button', { name: /Lâmina do Imperador/ }).click();
  await equip.click();
  await setSlot('style', 'powerStyle');
  await gear.getByRole('button', { name: /Ruptura do Mundo/ }).click();
  await equip.click();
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
  await pickPiece('body', 'torso', 'mvx_simon_ace_torso', false);
  await page.waitForFunction(() => window.testShowcase.showcaseP1Rig.mountedMeshIds.torso === 'mvx_simon_ace_torso');
  await screenshot('roster-simon-awakening');
  await selectFighter(/gojo satoru/i);
  await pickPiece('body', 'torso', 'mvx_gojo_prism_guard_torso', false);
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.awakened && rig.sixEyes.visible && rig.mountedMeshIds.torso === 'mvx_gojo_prism_guard_torso';
  });
  await screenshot('roster-gojo-awakening');
  await selectFighter(/gyro zeppeli/i);
  await setSlot('gear', 'steelBall');
  await gear.getByRole('button', { name: /Núcleo da Rotação Infinita/ }).click();
  await equip.click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.handBall.visible && rig.mountedMeshIds.steelBall === 'mvx_gyro_ball_infinite';
  });
  await page.locator('[data-armory-slot="mount"]').click();
  await gear.getByRole('button', { name: /Valkyrie Áurea/ }).click();
  await equip.click();
  await page.locator('#mv-awaken').click();
  await page.waitForFunction(() => {
    const rig = window.testShowcase.showcaseP1Rig;
    return rig.mount.visible && rig.mountedGear.mount.awakening.roots[0].visible;
  });
  await screenshot('expansion-gyro-mounted');
  await selectFighter(/itadori/i);
  await page.locator('#mv-base').click();
  await pickPiece('head', 'head', 'mvx_itadori_imprisoned_head');
  await pickPiece('body', 'torso', 'mvx_itadori_imprisoned_torso');
  await setSlot('gear', 'weapon');
  await gear.getByRole('button', { name: /Correntes do Receptáculo/ }).click();
  await equip.click();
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
  await setSlot('head', 'head');
  await gear.getByRole('button', { name: /Óculos do Professor/ }).click();
  await equip.click();
  await setSlot('body', 'torso');
  await gear.getByRole('button', { name: /Uniforme Marfim Inverso/ }).click();
  await page.locator('#mv-compare').click();
  assert.match(await page.locator('#mv-inspection').innerText(), /Comparando/);
  await page.locator('#mv-compare').click();
  await equip.click();
  await setSlot('style', 'palette');
  await gear.getByRole('button', { name: /^Celestial/ }).click();
  await equip.click();
  await showAreas();
  await page.locator('#mv-saved-looks summary').click();
  await page.locator('#mv-preset-name').fill('Marfim Celestial');
  await page.locator('#mv-preset-save').click();
  const savedLook = await page.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1).multiverse.presets.gojo[0]);
  assert.equal(savedLook.name, 'Marfim Celestial');
  assert.equal(savedLook.loadout.palette, 'mv_palette_celestial');
  await setSlot('style', 'palette');
  await gear.getByRole('button', { name: /^Cores originais/ }).click();
  await equip.click();
  await showAreas();
  await page.locator('#mv-preset-restore').click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1).equipped.gojo.palette), 'mv_palette_celestial');
  console.log('Armário V3: catálogo curado, busca sem acentos, Caixa, equipar, salvar e Despertar verificados.');
  await screenshot('multiverse-armory');
  await page.setViewportSize({ width: 414, height: 896 });
  await page.locator('#mv-preview-options summary').click();
  await page.locator('#mv-turn').click();
  await screenshot('multiverse-armory-mobile');
  await screenshot('armario-areas-mobile');
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.locator('#btn-armory-close').click();
  await page.evaluate(async () => {
    const { BattleGame } = await import('/src/engine/game.ts');
    const start = BattleGame.prototype.startMatch;
    BattleGame.prototype.startMatch = function (...args) {
      window.testMatch = this;
      return start.apply(this, args);
    };
  });
  await chooseFromTitle('training');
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
    ['simon', { torso: 'mvx_simon_engineer_torso', weapon: 'mvx_simon_weapon_helix', powerStyle: 'mvc_simon_infinite' }, ['torso', 'weapon']],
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
  await page.locator('#btn-menu-small').click();
  await page.locator('#in-match-exit').click();
  await chooseFromTitle('training');
  await page.locator('#p1-roster-grid').getByRole('button', { name: /sasuke uchiha/i }).click();
  await page.locator('[data-pick-slot="rivalAssist"]').click();
  assert.equal(await page.locator('#p2-assist-picker').getByRole('button', { name: /assistência sasuke uchiha/i }).count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => {
    window.testShowcase.setMenuShowcase('sasuke', 'gojo', true);
    return window.testShowcase.showcaseP1Rig.awakened;
  }), true);
  await page.locator('#btn-fight').click();
  await page.waitForFunction(() => window.testMatch?.p1?.config.id === 'sasuke' && window.testMatch.p1.rig.weapon);
  await page.waitForFunction(() => window.testMatch.roundTransitionTimer <= 0);
  await page.evaluate(() => window.testMatch.resetPracticePositions(2));
  await page.locator('#game-canvas').click({ position: { x: 680, y: 480 } });
  await page.waitForFunction(() => window.testMatch.p2.hp < window.testMatch.p2.maxHp);
  await page.evaluate(() => {
    const game = window.testMatch;
    game.resetPracticePositions(2);
    game.p1.setBlocking(true);
    game.p1.receiveHit(game.p2, 48, game.p2.velocity.clone().set(0, 0, 0), false, game.vfx, game.combatCallbacks);
    game.p1.setBlocking(false);
  });
  await page.locator('#p1-insight-badge').waitFor({ state: 'visible' });
  await page.locator('#game-canvas').click({ position: { x: 680, y: 480 } });
  await page.locator('#p1-insight-badge').waitFor({ state: 'hidden' });
  await page.evaluate(() => window.testMatch.resetPracticePositions(2));
  await page.keyboard.down('1');
  await page.waitForFunction(() => window.testMatch.p1.chargeWindow === 'quick');
  await page.keyboard.up('1');
  await page.waitForFunction(() => window.testMatch.p2.hp < window.testMatch.p2.maxHp);
  await page.evaluate(() => window.testMatch.resetPracticePositions(4.7));
  await page.keyboard.press('1');
  await page.waitForFunction(() => window.testMatch.p2.hp < window.testMatch.p2.maxHp);
  await page.evaluate(() => window.testMatch.resetPracticePositions(14));
  await page.keyboard.press('4');
  await page.locator('#p1-atmosphere-badge').waitFor({ state: 'visible' });
  await page.waitForFunction(() => window.testMatch.vfx.projectiles.filter(projectile => projectile.kind === 'hebi_dragon').length > 0);
  await page.evaluate(() => {
    window.testMatch.resetPracticePositions(2);
    window.testMatch.p1.stormGauge = 100;
  });
  await page.keyboard.press('g');
  await page.waitForFunction(() => {
    const fighter = window.testMatch.p1;
    return fighter.awakened && fighter.rig.root.getObjectByName('hebi-wing-left')?.visible &&
      fighter.activeSkills[0].id === 'hebi_onyx';
  });
  await screenshot('sasuke-hebi-training');
  await page.waitForFunction(() => window.testMatch.p1.canAct());
  await page.keyboard.down('1');
  await page.waitForFunction(() => window.testMatch.p1.chargeWindow === 'perfect');
  await page.keyboard.up('1');
  await page.waitForFunction(() => window.testMatch.p2.maxHp - window.testMatch.p2.hp >= 165);
  await page.evaluate(() => {
    window.testMatch.resetPracticePositions(10);
    window.testMatch.combatLab.storm = 'normal';
    window.testMatch.p1.awakeningTimer = 0;
    window.testMatch.p1.stormGauge = 100;
  });
  await page.waitForFunction(() => !window.testMatch.p1.awakened);
  await page.waitForFunction(() => document.getElementById('ult-slot-name')?.textContent === 'Manda');
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.testMatch.p1.mandaMark);
  await page.locator('#cinematic-banner').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => window.testMatch.p2.hp < window.testMatch.p2.maxHp);
  assert.equal(await page.evaluate(() => window.testMatch.p1.stormGauge), 50);
  await page.evaluate(() => {
    window.testMatch.resetPracticePositions(3);
    window.testMatch.p1.awakeningTimer = 0;
    window.testMatch.p1.stormGauge = 100;
    window.testMatch.p1.atmosphericPreparation = 20;
  });
  await page.waitForFunction(() => !window.testMatch.p1.awakened);
  assert.equal(await page.locator('#slot-ult-max').count(), 0);
  await page.keyboard.press('g');
  await page.waitForFunction(() => window.testMatch.p1.awakened && window.testMatch.p1.canAct());
  await page.waitForFunction(() => document.getElementById('ult-slot-name')?.textContent === 'Kirin');
  await page.keyboard.press('u');
  assert.equal(await page.evaluate(() => window.testMatch.p1.awakened), true);
  await page.keyboard.press('r');
  await page.locator('#cinematic-banner').waitFor({ state: 'visible' });
  assert.match(await page.locator('#cinematic-banner').innerText(), /Kirin/i);
  assert.equal(await page.evaluate(() => window.testMatch.p1.atmosphericPreparation), 0);
  await page.waitForFunction(() => {
    const { p2 } = window.testMatch;
    return p2.maxHp - p2.hp >= 370;
  }, null, { timeout: 90000 });
  await page.locator('#cinematic-banner').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.getElementById('ult-slot-name')?.textContent === 'Manda');
  for (const fighter of ['itadori', 'gojo', 'whitebeard', 'simon', 'gyro', 'sasuke']) {
    await page.evaluate(id => {
      const game = window.testMatch;
      game.startMatch({ p1: id, p2: id === 'gojo' ? 'itadori' : 'gojo', mode: 'training', difficulty: 'normal' });
      game.resetPracticePositions(2);
      game.dummyMode = 'block';
      game.p2.setBlocking(true, false);
    }, fighter);
    await page.waitForFunction(() => window.testMatch.roundTransitionTimer <= 0);
    await page.keyboard.press('e');
    await page.waitForFunction(() => window.testMatch.p2.state === 'captured');
    await page.waitForFunction(() => window.testMatch.p2.maxHp - window.testMatch.p2.hp >= 108);
  }
  console.log('Agarrão por E confirmado contra a guarda com os seis lutadores.');
  await page.locator('#btn-menu-small').click();
  await page.locator('#in-match-exit').click();
  await chooseFromTitle('towers');
  await page.locator('#mv-world-map [data-world="tower_hebi"]').click();
  const hebiTower = page.locator('.tower-card:visible').filter({ hasText: 'Trilha do Hebi' });
  await hebiTower.locator('.tower-player-modifier').selectOption('heavenly_wrath');
  await hebiTower.getByRole('button', { name: 'Iniciar expedição' }).click();
  await page.waitForFunction(() => window.testMatch.activeTowerRules?.towerId === 'tower_hebi');
  assert.equal(await page.evaluate(() => window.testMatch.p1.towerFighterEffects?.preparedUltimateDamageMult), 1.25);
  await page.evaluate(() => {
    const game = window.testMatch;
    game.startMatch({ p1: 'sasuke', p2: 'gojo', mode: 'training', difficulty: 'expert', towerRules: game.activeTowerRules });
  });
  assert.equal(await page.evaluate(() => window.testMatch.p1.towerFighterEffects), undefined);
  assert.deepEqual(errors, []);
  console.log('Multiverso: prévias base e desperta, recuperação de caixa e ciclo de Awakening dos cinco lutadores no Treino.');
  console.log('Sasuke Hebi: seleção, M1, habilidades, Selo nível 2, Manda e Kirin no Treino.');
} finally {
  await browser?.close();
  await server.close();
}
