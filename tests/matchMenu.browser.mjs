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
    }
    await page.locator('#btn-menu-small').click();
    await page.locator('#in-match-exit').click();
    assert.equal(await page.evaluate(() => !window.matchGame.running && !window.matchGame.p1), true);
    await page.close();
    console.log(`Offline ${width}×${height}: congelamento da contagem, áudio, guia, retomada e saída.`);
  }

  const tower = await boot({ viewport: { width: 1093, height: 614 } });
  await tower.locator('#title-btn-towers').click();
  await tower.locator('.tower-card').filter({ hasText: /academia/i }).getByRole('button', { name: 'INICIAR ESCALADA' }).click();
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
  console.log('Torres: um Esc abre a pausa, outro retoma. O KO encerra o áudio anterior e o round seguinte retoma a trilha normal.');
  await tower.close();
  console.log('Torre do Magalhães: troca de líder conserva a vida, o bônus e o haltere e consome uma carga.');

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
