import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, ws: false } });
const output = process.env.PELEA_MENU_SCREENSHOTS;
if (output) await mkdir(output, { recursive: true });
let browser;
const errors = [];

try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const url = new URL('?title=1', server.resolvedUrls.local[0]).href;
  const shot = (page, name) => output ? page.screenshot({ path: join(output, `${name}.png`) }) : undefined;
  const boot = async (options) => {
    const page = await browser.newPage(options);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.evaluate(async () => {
      const { BattleGame } = await import('/src/engine/game.ts');
      const start = BattleGame.prototype.startMatch;
      BattleGame.prototype.startMatch = function (...args) {
        window.matchGame = this;
        return start.apply(this, args);
      };
    });
    return page;
  };
  const timer = page => page.evaluate(() => window.matchGame.matchTime);
  for (const [width, height, touch] of [[1093, 614, false], [910, 512, false], [780, 360, true]]) {
    const page = await boot({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' });
    await page.locator('#title-btn-ai').click();
    await page.locator('#btn-fight').click();
    if (touch) await page.locator('#btn-menu-small').tap();
    else await page.keyboard.press('Escape');
    await page.locator('#in-match-menu').waitFor();
    await page.waitForFunction(async () => {
      const { sound } = await import('/src/engine/audio.ts');
      return sound.ctx?.state === 'suspended';
    });
    const frozen = await timer(page);
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 200)));
    assert.equal(await timer(page), frozen);
    const bounds = await page.locator('#in-match-menu').boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= height);
    await shot(page, `partida-offline-${width}x${height}`);
    await page.locator('#in-match-settings').click();
    await page.locator('[data-settings-page="audio"]').click();
    assert.equal(await page.locator('#settings-audio').isVisible(), true);
    assert.equal(await timer(page), frozen);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.locator('#in-match-guide').click();
    await page.locator('#move-guide').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#in-match-resume').click();
    await page.waitForFunction(frozen => window.matchGame.matchTime < frozen, frozen);
    if (width === 1093) {
      const selection = await page.evaluate(() => {
        window.beforeRestart = window.matchGame.p1;
        return window.beforeRestart.config.id;
      });
      await page.locator('#btn-menu-small').click();
      await page.locator('#in-match-restart').click();
      await page.waitForFunction(selection => {
        const { p1, matchMenuOpen } = window.matchGame;
        return p1 !== window.beforeRestart && p1.config.id === selection && !matchMenuOpen;
      }, selection);
      await page.evaluate(() => {
        const game = window.matchGame;
        game.ai = null;
        game.p1.position.set(0, 0, 0);
        game.p2.position.set(0, 0, 2.2);
        game.p1.attackM1(game.p2, game.vfx, game.combatCallbacks);
      });
      await page.waitForFunction(() => window.matchGame.getProfileMatch().observations.participated);
      await page.evaluate(() => {
        const game = window.matchGame;
        game.finishMatch(game.p1, game.p2, 'Nocaute');
      });
      await page.locator('#ko-overlay').waitFor();
      assert.match(await page.locator('#ko-xp-line').innerText(), /\+65 XP/);
      await page.locator('#btn-charselect').click();
      await page.locator('#btn-back-title').click();
      const daily = page.locator('#title-daily-list li').first();
      assert.match(await daily.innerText(), /1\/3/);
      await page.reload();
      assert.match(await daily.innerText(), /1\/3/);
      await page.close();
      console.log('Perfil local: o acerto e o resultado da luta avançam a diária, concedem XP e sobrevivem ao reload.');
      continue;
    }
    await page.locator('#btn-menu-small').click();
    await page.locator('#in-match-exit').click();
    assert.equal(await page.evaluate(() => !window.matchGame.running && !window.matchGame.p1), true);
    await page.close();
    console.log(`Offline ${width}×${height}: congelamento da contagem, áudio, guia, retomada e saída.`);
  }

  const tower = await boot({ viewport: { width: 1093, height: 614 } });
  await tower.locator('#title-btn-towers').click();
  await tower.locator('#mv-world-map [data-world="tower_magal_iron"]').click();
  await tower.locator('#mv-daily-missions summary').click();
  assert.equal(await tower.locator('#mv-daily-list li:visible').count(), 3);
  await tower.locator('.tower-card:visible .mv-stage-missions summary').click();
  assert.equal(await tower.locator('.tower-card:visible .mv-stage-missions li:visible').count(), 4);
  await shot(tower, 'multiverso-missoes');
  await tower.locator('.tower-card:visible').getByRole('button', { name: 'Iniciar expedição' }).click();
  await tower.waitForFunction(() => window.matchGame.activeTowerRules?.towerId === 'tower_magal_iron');
  await tower.keyboard.press('Escape');
  await tower.locator('#in-match-menu').waitFor({ timeout: 3000 });
  assert.equal(await tower.locator('#title-overlay').isVisible(), false);
  assert.equal(await tower.locator('#menu-overlay').isVisible(), false);
  assert.equal(await tower.evaluate(() => window.matchGame.matchMenuOpen), true);
  await tower.keyboard.press('Escape');
  await tower.locator('#in-match-menu').waitFor({ state: 'hidden' });
  assert.equal(await tower.evaluate(() => window.matchGame.matchMenuOpen), false);
  const swap = await tower.evaluate(() => {
    const game = window.matchGame;
    game.roundTransitionTimer = 0;
    game.updateAcademyAssistStacks(0, 2);
    game.p1.hp -= 300;
    const owner = game.p1;
    const hp = owner.hp;
    const maxHp = owner.maxHp;
    const partner = game.assistFighters[0];
    const swapped = game.switchLeader(0);
    return swapped && game.p1 === partner && game.p1.hp === hp && game.p1.maxHp === maxHp &&
      game.p1.externalCombatModifiers.hpBonus === 360 && owner.externalCombatModifiers.hpBonus === 0 &&
      game.academyDumbbells[0].parent === partner.rig.root && game.assistCharges[0] === 1;
  });
  assert.equal(swap, true);
  const audio = await tower.evaluate(async () => {
    const { sound } = await import('/src/engine/audio.ts');
    const game = window.matchGame;
    game.p1.awakened = true;
    game.syncRoundMusic();
    const awakened = sound.bgmMode;
    game.p1.awakened = false;
    game.syncRoundMusic();
    const recovered = sound.bgmMode;
    sound.quake();
    const tails = Array.from(sound.activeSources);
    game.handleRoundEnd(game.p1, game.p2, 'Teste de round');
    const duringTransition = sound.bgmMode;
    const oldTailsStopped = tails.length > 0 && tails.every(source => !sound.activeSources.has(source));
    game.updateRoundTransition(game.roundTransitionTimer);
    return { awakened, recovered, duringTransition, oldTailsStopped, nextRound: sound.bgmMode };
  });
  assert.deepEqual(audio, {
    awakened: 'awakening', recovered: 'battle', duringTransition: 'off', oldTailsStopped: true, nextRound: 'battle',
  });
  assert.match(await tower.locator('#tower-stage-mission').innerText(), /2 agarrões.*0\/2/i);
  await tower.evaluate(() => {
    const game = window.matchGame;
    game.combatCallbacks.onHit(game.p1, game.p2, 1, true, true, false, false, true);
    game.combatCallbacks.onHit(game.p1, game.p2, 1, true, false, false, false, true);
  });
  assert.match(await tower.locator('#tower-stage-mission').innerText(), /1\/2/);
  await tower.evaluate(() => {
    const game = window.matchGame;
    game.combatCallbacks.onHit(game.p1, game.p2, 1, true, false, false, false, true);
    game.p1.hp = game.p1.maxHp;
    game.handleRoundEnd(game.p1, game.p2, 'Teste de missão');
  });
  await tower.locator('#ko-mission-summary').waitFor();
  assert.match(await tower.locator('#ko-mission-summary').innerText(), /Caixa Bronze/);
  assert.match(await tower.locator('#ko-mission-summary').innerText(), /\+65 XP/);
  await shot(tower, 'multiverso-recompensa-missoes');
  const progress = await tower.evaluate(() => JSON.parse(localStorage.ab3d_progression_v1));
  assert.equal(progress.missions.stageBonuses['tower_magal_iron:1'], true);
  assert.equal(progress.multiverse.boxes.bronze, 1);
  await tower.locator('#btn-rematch').click();
  assert.match(await tower.locator('#tower-stage-mission').innerText(), /2 acertos de .*Vermelho.*0\/2/i);
  assert.equal(await tower.evaluate(() => {
    const game = window.matchGame;
    game.ai = null;
    game.roundTransitionTimer = 0;
    game.p1.position.set(0, 0, 0);
    game.p2.position.set(0, 0, 4);
    return game.p1.useSkill(0, game.p2, game.vfx, game.combatCallbacks);
  }), true);
  await tower.waitForFunction(() => document.getElementById('tower-stage-mission')?.textContent?.includes('1/2'));
  console.log('Torres: um Esc abre a pausa, outro retoma. O KO encerra o áudio anterior e o round seguinte retoma a trilha normal.');
  await tower.close();
  console.log('Torre do Magalhães: troca de líder conserva a vida, o bônus e o haltere e consome uma carga.');

  const event = await boot({ viewport: { width: 1093, height: 614 } });
  await event.locator('#title-btn-training').click();
  await event.locator('#btn-fight').click();
  await event.keyboard.press('Escape');
  await event.locator('#in-match-training').click();
  await event.locator('#lab-combo-challenges summary').click();
  assert.equal(await event.locator('#lab-combo-select option').count(), 3);
  await event.locator('#lab-combo-start').click();
  await event.locator('#lab-combo-status').waitFor();
  const attack = () => event.evaluate(() => {
    const game = window.matchGame;
    game.p1.attackM1(game.p2, game.vfx, game.combatCallbacks);
    return game.p1.state === 'attack';
  });
  assert.equal(await attack(), true);
  await event.waitForFunction(() => window.matchGame.p1.canComboCancel('m1'));
  assert.equal(await attack(), true);
  await event.waitForFunction(() => document.getElementById('lab-combo-status')?.textContent?.includes('Concluído'));
  await shot(event, 'torneio-treino-combo');

  await event.evaluate(() => {
    const game = window.matchGame;
    game.reducedEffects = false;
    game.startMatch({
      p1: 'gojo', p2: 'gojo', p1AssistId: 'simon', p2AssistId: 'itadori', difficulty: 'normal',
      mode: 'online_host', localFighterSlot: null,
      eventSeries: { players: ['Nara', 'Léo'], format: 'ft3', score: [1, 0], game: 2 },
    });
  });
  await event.locator('#event-intro').waitFor();
  assert.match(await event.locator('#event-intro').innerText(), /Nara.*Simon.*Léo.*Itadori/is);
  assert.equal(await event.evaluate(() => window.matchGame.matchTime), 99);
  await shot(event, 'torneio-apresentacao');
  await event.locator('#event-intro').waitFor({ state: 'hidden' });
  assert.equal(await event.evaluate(() => window.matchGame.roundNumber), 1);
  await event.locator('#event-broadcast-toggle').click();
  assert.match(await event.locator('#event-board').innerText(), /Nara.*FT3 · 1 — 0.*Léo/s);
  assert.equal(await event.locator('.combat-skills').isVisible(), false);
  await shot(event, 'torneio-transmissao');
  await event.locator('#event-record-toggle').click();
  await event.waitForFunction(() => document.querySelector('#event-record-toggle')?.getAttribute('aria-pressed') === 'true');
  await event.evaluate(() => {
    const game = window.matchGame;
    game.finishMatch(game.p1, game.p2, 'Nocaute');
  });
  await event.locator('#event-finish').waitFor();
  await shot(event, 'torneio-nocaute');
  await event.locator('#btn-event-export').waitFor();
  const saved = await event.evaluate(() => JSON.parse(window.matchGame.eventLog.serialize()));
  assert.ok(saved.entries.some(entry => entry.kind === 'match-win'));
  const file = event.waitForEvent('download');
  await event.locator('#btn-event-export').click();
  assert.match((await file).suggestedFilename(), /inputs\.json$/);
  await event.locator('#btn-event-video').waitFor();
  const recording = event.waitForEvent('download');
  await event.locator('#btn-event-video').click();
  assert.match((await recording).suggestedFilename(), /arena\.(webm|mp4)$/);
  await event.close();
  console.log('Torneio: VS, espelho, câmera de transmissão, K.O. e exportação. Treino: rota confirmada.');

  const host = await boot({ viewport: { width: 1093, height: 614 } });
  const guest = await boot({ viewport: { width: 910, height: 512 } });
  await Promise.all([host, guest].map(async page => {
    await page.evaluate(async () => {
      const { NetManager } = await import('/src/engine/net.ts');
      for (const [method, role] of [['createRoom', 'host'], ['joinRoom', 'guest']]) {
        NetManager.prototype[method] = function () {
          this.disconnect();
          this.role = role;
          this.roomCode = 'MENU';
          window.matchNet = this;
          this.onStatus('Conectando sala local de teste.', false);
        };
      }
      window.localRtc = new RTCPeerConnection({ iceServers: [] });
      window.setRtcDescription = async description => {
        const rtc = window.localRtc;
        await rtc.setLocalDescription(description);
        if (rtc.iceGatheringState !== 'complete') {
          await new Promise(resolve => rtc.addEventListener('icegatheringstatechange', function ready() {
            if (rtc.iceGatheringState === 'complete') {
              rtc.removeEventListener('icegatheringstatechange', ready);
              resolve();
            }
          }));
        }
        return rtc.localDescription.toJSON();
      };
      window.bindRtc = channel => window.matchNet.setupConnection({
        get open() { return channel.readyState === 'open'; },
        on(event, listener) {
          if (event === 'open' && channel.readyState === 'open') queueMicrotask(listener);
          else if (event === 'data') channel.addEventListener('message', e => listener(JSON.parse(e.data)));
          else channel.addEventListener(event, listener);
        },
        send: value => channel.send(JSON.stringify(value)),
        close: () => channel.close(),
      });
    });
    await page.locator('#title-btn-online').click();
  }));
  await host.locator('#btn-create-room').click();
  await guest.locator('#input-room-code').fill('MENU');
  await guest.locator('#input-room-code').press('Enter');
  const offer = await host.evaluate(async () => {
    window.bindRtc(window.localRtc.createDataChannel('match-menu'));
    return window.setRtcDescription(await window.localRtc.createOffer());
  });
  const answer = await guest.evaluate(async offer => {
    window.localRtc.addEventListener('datachannel', event => window.bindRtc(event.channel), { once: true });
    await window.localRtc.setRemoteDescription(offer);
    return window.setRtcDescription(await window.localRtc.createAnswer());
  }, offer);
  await host.evaluate(answer => window.localRtc.setRemoteDescription(answer), answer);
  await Promise.all([host, guest].map(page => page.waitForFunction(() => window.matchNet.connected)));
  const fight = async () => {
    await host.locator('#btn-fight').click();
    await guest.locator('#hud').waitFor();
    await host.locator('#hud').waitFor();
  };
  const finish = async () => {
    await host.evaluate(() => window.matchGame.finishMatch(window.matchGame.p1, window.matchGame.p2, 'Nocaute'));
    await Promise.all([host, guest].map(page => page.locator('#ko-overlay').waitFor()));
  };
  await fight();
  await guest.keyboard.press('Escape');
  await guest.locator('#in-match-menu').waitFor();
  await shot(guest, 'partida-online-menu');
  const activeTimer = await timer(host);
  await guest.keyboard.down('KeyW');
  await host.waitForFunction(previous => window.matchGame.matchTime < previous, activeTimer);
  assert.equal(await guest.evaluate(() => window.matchGame.keys.size), 0);
  await guest.keyboard.up('KeyW');
  await guest.locator('#in-match-propose').click();
  await host.locator('#match-network-decline').waitFor();
  await shot(host, 'partida-online-pedido');
  await host.keyboard.press('F10');
  await guest.locator('#match-network-text').filter({ hasText: 'Pedido recusado.' }).waitFor();
  assert.equal(await guest.locator('#in-match-propose').isDisabled(), true);
  await host.keyboard.press('Escape');
  await host.locator('#in-match-propose').click();
  await guest.locator('#match-network-accept').click();
  await Promise.all([host, guest].map(page => page.locator('#menu-overlay').waitFor()));
  assert.deepEqual(await Promise.all([host, guest].map(page => page.evaluate(() =>
    [window.matchNet.connected, window.matchGame.running]))), [[true, false], [true, false]]);
  await fight();
  await finish();
  await guest.locator('#btn-rematch').click();
  await host.locator('#ko-rematch-notice').filter({ hasText: 'P2 pronto' }).waitFor();
  assert.equal(await host.locator('#ko-overlay').isVisible(), true);
  await shot(host, 'partida-online-revanche');
  await host.locator('#btn-rematch').click();
  await Promise.all([host, guest].map(page => page.locator('#ko-overlay').waitFor({ state: 'hidden' })));
  await finish();
  await guest.locator('#btn-charselect').click();
  await Promise.all([host, guest].map(page => page.locator('#menu-overlay').waitFor()));
  await fight();
  await guest.keyboard.press('Escape');
  await guest.locator('#in-match-exit').click();
  await Promise.all([host, guest].map(page => page.locator('#title-overlay').waitFor()));
  await host.locator('#match-network-text').filter({ hasText: 'Partida encerrada por W.O.' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('WebRTC local: overlay sem pausa, comandos locais bloqueados, recusa, acordo, revanche bilateral, seleção e W.O.');
} finally {
  await browser?.close();
  await server.close();
}
