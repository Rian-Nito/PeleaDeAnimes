import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, ws: false } });
const output = process.env.PELEA_MENU_SCREENSHOTS;
if (output) await mkdir(output, { recursive: true });
let browser;

try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [width, height] of [[1366, 900], [960, 540]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      if (!localStorage.getItem('ab3d_progression_v1')) {
        localStorage.setItem('ab3d_progression_v1', JSON.stringify({ xp: 2300, totalMatches: 8, totalWins: 5 }));
      }
      const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0, touched: false }));
      const axes = [0, 0];
      window.testMenuPad = { index: 0, id: 'Controle padrão simulado', connected: true, buttons, axes, mapping: 'standard' };
      Object.defineProperty(navigator, 'getGamepads', { value: () => [window.testMenuPad] });
    });
    const shot = name => output ? page.screenshot({ path: join(output, `${name}-${width}.png`), animations: 'disabled' }) : undefined;
    const focusIs = async selector => {
      try {
        await page.waitForFunction(selector => document.activeElement?.matches(selector), selector, { timeout: 7000 });
      } catch {
        const current = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 400));
        assert.fail(`Foco esperado em ${selector}, encontrado ${current}. Erros: ${errors.join(', ')}`);
      }
    };
    const key = async (selector, code = 'Enter') => {
      for (let i = 0; i < 20; i++) {
        if (await page.evaluate(selector => document.activeElement?.matches(selector), selector)) {
          await page.keyboard.press(code);
          return;
        }
        await page.keyboard.press('Tab');
      }
      assert.fail(`Tab não alcançou ${selector}`);
    };
    const pad = async (button, axis = -1, axisValue = 0) => {
      await page.evaluate(async ({ button, axis, axisValue }) => {
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        if (button >= 0) window.testMenuPad.buttons[button].pressed = true;
        if (axis >= 0) window.testMenuPad.axes[axis] = axisValue;
        await frame();
        if (button >= 0) window.testMenuPad.buttons[button].pressed = false;
        if (axis >= 0) window.testMenuPad.axes[axis] = 0;
        await frame();
      }, { button, axis, axisValue });
    };

    await page.goto(new URL('?title=1', server.resolvedUrls.local[0]).href, { waitUntil: 'domcontentloaded' });
    await focusIs('#title-btn-ai');
    assert.equal(await page.locator('#title-overlay .title-cta:visible').count(), 6);
    assert.equal(await page.locator('#title-daily-list li:visible').count(), 3);
    const dailyBounds = await page.locator('#title-dailies').boundingBox();
    assert.ok(dailyBounds && dailyBounds.y >= 0 && dailyBounds.y + dailyBounds.height <= height);
    await shot('inicio');
    await key('#title-btn-profile');
    await page.locator('#profile-panel[open]').waitFor();
    assert.equal(await page.locator('#profile-level').textContent(), 'Nível 10');
    await shot('perfil');
    await key('[data-profile-page="missions"]');
    assert.equal(await page.locator('#profile-daily-list li:visible').count(), 3);
    await shot('perfil-missoes');
    await key('[data-profile-page="achievements"]');
    await page.locator('#profile-prize-form button').click();
    await page.waitForFunction(() => document.getElementById('profile-prize-feedback')?.textContent === 'Prêmio recebido no Armário.');
    assert.equal(await page.locator('#profile-prize-form').isVisible(), false);
    await page.keyboard.press('Escape');
    await focusIs('#title-btn-profile');
    await key('#title-daily-list li:last-child button');
    await page.locator('#towers-panel').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#title-overlay').waitFor();
    await page.locator('#title-btn-ai').focus();
    await pad(13);
    await focusIs('#title-btn-online');
    assert.equal(await page.locator('#title-focus-name').textContent(), 'Online');
    await pad(0);
    await page.locator('#online-panel').waitFor({ state: 'visible' });
    await focusIs('#btn-create-room');
    assert.equal(await page.locator('#menu-local-roster').isVisible(), false);
    const entryBounds = await page.locator('#online-panel').boundingBox();
    assert.ok(entryBounds && entryBounds.y + entryBounds.height > height * 0.85, 'A entrada online fica na parte inferior');
    await shot('online-entrada');
    await page.locator('#input-room-code').fill('A');
    await page.locator('#input-room-code').press('Enter');
    assert.match(await page.locator('#online-status').textContent(), /código válido/i);
    await page.locator('#input-room-code').fill('');
    await page.locator('#btn-create-room').focus();
    await page.evaluate(async () => {
      const { NetManager } = await import('/src/engine/net.ts');
      NetManager.prototype.createRoom = function ({ tournament } = {}) {
        this.disconnect();
        this.role = 'host';
        this.roomCode = 'ABCD';
        this.tournamentMode = !!tournament;
        window.testLobby = this;
        this.onStatus('Sala criada. Aguardando oponente.', false);
      };
      NetManager.prototype.joinRoom = function (code) {
        this.disconnect();
        this.role = 'guest';
        this.roomCode = code;
        this.connected = true;
        window.testLobby = this;
        this.onStatus('Conectado à sala.', true);
      };
    });
    await pad(0);
    await page.waitForFunction(() => document.querySelector('#online-panel').dataset.phase === 'room');
    assert.equal(await page.locator('#online-room-dock #online-panel').count(), 1);
    assert.equal(await page.locator('[data-pick-slot="rival"]').isDisabled(), true);
    await page.locator('#btn-copy-code').waitFor();
    await shot('online-espera');
    await page.evaluate(() => {
      window.testLobby.connected = true;
      window.testLobby.onStatus('Amigo conectado.', true);
    });
    await page.waitForFunction(() => !document.querySelector('#btn-fight').disabled);
    await shot('online-anfitriao');
    await page.locator('#btn-leave-room').press('Enter');
    await page.locator('#btn-create-tournament').press('Enter');
    await page.locator('#online-tournament-tools summary').press('Enter');
    await page.locator('#btn-format-ft3').press('Enter');
    await page.waitForFunction(() => document.querySelector('#btn-format-ft3').classList.contains('active'));
    const { panelBottom, slotsTop } = await page.evaluate(() => ({
      panelBottom: document.querySelector('#online-panel').getBoundingClientRect().bottom,
      slotsTop: document.querySelector('.menu-duel-slots').getBoundingClientRect().top,
    }));
    assert.ok(panelBottom < slotsTop, 'As ferramentas de torneio não devem cobrir os slots de seleção');
    await shot('online-torneio');
    await page.locator('#btn-leave-room').press('Enter');
    await page.locator('#input-room-code').fill('ABCD');
    await page.locator('#input-room-code').press('Enter');
    await page.waitForFunction(() => document.querySelector('#menu-local-roster > #p2-roster-grid:not([hidden])'));
    assert.equal(await page.locator('[data-pick-slot="localAssist"]').isEnabled(), true);
    assert.equal(await page.locator('[data-pick-slot="rivalAssist"]').isDisabled(), true);
    await shot('online-convidado');
    await page.evaluate(async () => {
      const { createTournamentState, addTournamentParticipant } = await import('/src/engine/tournament.ts');
      const { state } = addTournamentParticipant(createTournamentState(), 'fighter', 'Convidado');
      const spectating = addTournamentParticipant(state, 'viewer', 'Espectador').state;
      window.testLobby.onMessage({ type: 'tournament_state', state: spectating, yourId: 'viewer', p1: 'gojo', p2: 'whitebeard' });
    });
    assert.equal(await page.locator('#menu-choice-heading').textContent(), 'Acompanhe o torneio');
    assert.equal(await page.locator('[data-pick-slot]:disabled').count(), 4);
    assert.equal(await page.locator('#menu-local-roster').isVisible(), false);
    await shot('online-espectador');
    await page.locator('#btn-leave-room').press('Enter');
    await pad(1);
    await focusIs('#title-btn-online');
    await page.keyboard.press('ArrowUp');
    await focusIs('#title-btn-ai');
    await page.keyboard.press('Enter');
    await focusIs('#btn-fight');
    assert.equal(await page.locator('#menu-overlay button:visible').count(), 14);
    await shot('selecao');
    await page.keyboard.press('Enter');
    await page.locator('#hud').waitFor({ state: 'visible' });
    await page.locator('#btn-menu-small').press('Enter');
    await focusIs('#in-match-resume');
    await key('#in-match-exit');
    await focusIs('#btn-fight');

    await page.locator('[data-pick-slot="local"]').focus();
    await pad(0);
    await pad(-1, 0, 0.8);
    await focusIs('[data-menu-key="p1-whitebeard"]');
    await pad(0);
    await focusIs('[data-pick-slot="local"]');
    await page.locator('[data-pick-slot="rival"]').focus();
    await pad(0);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.equal(await page.locator('#menu-local-roster > :visible').count(), 1);
    await shot('oponente');
    await key('[data-menu-key="p2-itadori"]');
    await focusIs('[data-pick-slot="rival"]');
    assert.match(await page.locator('[data-pick-slot="rival"]').textContent(), /itadori/i);
    await pad(3);
    assert.doesNotMatch(await page.locator('[data-pick-slot="local"]').textContent(), /barba branca/i);
    await key('[data-menu-key="p1-whitebeard"]');
    await key('[data-pick-slot="localAssist"]');
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await shot('assistencia');
    await key('[data-menu-key="p1-assist-simon"]');
    await focusIs('[data-pick-slot="localAssist"]');
    assert.match(await page.locator('[data-pick-slot="localAssist"]').textContent(), /simon/i);
    await key('[data-pick-slot="rivalAssist"]');
    await key('[data-menu-key="p2-assist-gyro"]');
    await focusIs('[data-pick-slot="rivalAssist"]');
    assert.match(await page.locator('[data-pick-slot="rivalAssist"]').textContent(), /gyro/i);
    await key('[data-pick-slot="localAssist"]');
    await page.keyboard.press('r');
    await focusIs('[data-pick-slot="localAssist"]');
    assert.doesNotMatch(await page.locator('[data-pick-slot="localAssist"]').textContent(), /auto|simon|barba branca/i);
    await key('[data-pick-slot="rivalAssist"]');
    await pad(3);
    await focusIs('[data-pick-slot="rivalAssist"]');
    assert.doesNotMatch(await page.locator('[data-pick-slot="rivalAssist"]').textContent(), /auto|gyro|itadori/i);
    await key('[data-pick-slot="rival"]');
    await pad(1);
    await focusIs('[data-pick-slot="rival"]');
    await pad(9);
    await page.locator('#match-options[open]').waitFor();
    await shot('ajustes');
    await key('[data-diff="hard"]');
    assert.equal(await page.locator('#menu-difficulty-label').textContent(), 'Difícil');
    await key('[data-diff="expert"]');
    assert.equal(await page.locator('#menu-difficulty-label').textContent(), 'Especialista');
    await key('[data-match-page="fighter"]');
    await shot('ajustes-visual');
    await key('#btn-awaken-preview');
    assert.match(await page.locator('#btn-awaken-preview').textContent(), /ligado/i);
    await key('#btn-awaken-preview');
    await pad(1);
    await key('[data-match-page="series"]');
    await page.locator('#btn-reset-score').waitFor();
    await shot('ajustes-serie');
    await pad(1);
    await pad(1);
    await focusIs('#btn-match-options');
    await page.locator('.menu-duel-side > #menu-difficulty-label').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#btn-match-options #menu-difficulty-label').count(), 0);
    await shot('dificuldade-oponente');
    await page.keyboard.press('Escape');
    await focusIs('#title-btn-ai');

    await key('#title-btn-settings');
    await page.locator('#settings-panel[open]').waitFor();
    await focusIs('[data-settings-page="access"]');
    assert.equal(await page.locator('#settings-panel button:visible').count(), 6);
    await shot('configuracoes');
    await page.keyboard.press('Enter');
    await page.locator('#settings-access').waitFor();
    await shot('acessibilidade');
    await page.keyboard.press('Escape');
    await focusIs('[data-settings-page="access"]');
    await key('[data-settings-page="graphics"]');
    await page.locator('#settings-graphics').waitFor();
    await shot('graficos');
    await page.keyboard.press('Escape');
    await focusIs('[data-settings-page="graphics"]');
    await page.locator('[data-settings-page="access"]').focus();
    await page.keyboard.press('Shift+Tab');
    await focusIs('#btn-settings-close');
    await page.keyboard.press('Shift+Tab');
    await focusIs('#btn-move-guide');
    await page.keyboard.press('Tab');
    await focusIs('#btn-settings-close');
    await page.keyboard.press('Tab');
    await focusIs('[data-settings-page="access"]');
    await pad(13);
    await focusIs('[data-settings-page="audio"]');
    await pad(0);
    await focusIs('#audio-music-slider');
    await shot('audio');
    const original = Number(await page.locator('#audio-music-slider').inputValue());
    await pad(15);
    assert.equal(Number(await page.locator('#audio-music-slider').inputValue()), original + 1);
    await pad(1);
    await focusIs('[data-settings-page="audio"]');
    await page.keyboard.press('ArrowDown');
    await focusIs('[data-settings-page="controls"]');
    await page.keyboard.press('Enter');
    await focusIs('#settings-bindings-link');
    await page.keyboard.press('Enter');
    await page.locator('#keybinds-list button').first().waitFor();
    await shot('atalhos');
    await page.keyboard.press('Enter');
    await page.locator('#keybinds-list .listening').waitFor();
    await pad(1);
    await page.locator('#keybinds-list .listening').waitFor({ state: 'hidden' });
    await pad(1);
    await focusIs('#settings-bindings-link');
    await pad(1);
    await focusIs('[data-settings-page="controls"]');
    await key('#btn-move-guide');
    await page.locator('#move-guide[open] .move-guide-card summary').first().waitFor();
    await shot('guia');
    await pad(1);
    await focusIs('#btn-move-guide');
    await page.keyboard.press('Escape');
    await focusIs('#title-btn-settings');

    await key('#title-btn-armory');
    await page.locator('#armory-panel').waitFor();
    await shot('armario');
    await focusIs('#btn-armory-close');
    await page.locator('#mv-boxes').press('Enter');
    await page.locator('#mv-rewards[open]').waitFor();
    await shot('armario-caixas');
    await page.keyboard.press('Escape');
    await page.locator('#mv-rewards[open]').waitFor({ state: 'hidden' });
    await page.locator('#mv-redeem summary').click();
    await page.locator('#promo-input').fill('MAGAL');
    await page.locator('#promo-input').press('Enter');
    await page.waitForFunction(() => /magalh/i.test(document.querySelector('#promo-feedback')?.textContent ?? ''));
    await pad(1);
    await focusIs('#title-btn-armory');
    await page.keyboard.press('ArrowUp');
    await focusIs('#title-btn-towers');
    await pad(0);
    await page.locator('#towers-panel').waitFor();
    assert.equal(await page.locator('#mv-world-map button').count(), 6);
    await page.locator('#mv-world-map [data-world="tower_magal_iron"]').press('Enter');
    assert.equal(await page.locator('#mv-world-map [aria-pressed=true]').getAttribute('data-world'), 'tower_magal_iron');
    assert.equal(await page.locator('#towers-list .tower-card:visible').count(), 1);
    assert.match(await page.locator('#towers-list .tower-card:visible').innerText(), /Academia do Magalhães/);
    await shot('torres');
    await pad(1);
    await focusIs('#title-btn-towers');

    await page.evaluate(async () => {
      const { BattleGame } = await import('/src/engine/game.ts');
      const start = BattleGame.prototype.startMatch;
      BattleGame.prototype.startMatch = function (...args) {
        window.menuTestGame = this;
        return start.apply(this, args);
      };
    });
    await key('#title-btn-ai');
    await focusIs('#btn-fight');
    assert.equal(await page.locator('[data-menu-key="p1-whitebeard"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-menu-key="p1-gojo"]').focus();
    await page.keyboard.press('Enter');
    await key('[data-pick-slot="rival"]');
    await key('[data-menu-key="p2-whitebeard"]');
    await key('#btn-fight');
    await page.waitForFunction(() => window.menuTestGame?.isMatchRunning());
    await pad(9);
    await focusIs('#in-match-resume');
    await pad(1);
    await page.waitForFunction(() => !window.menuTestGame.matchMenuOpen);
    await page.evaluate(() => {
      const game = window.menuTestGame;
      game.p1Rounds = 1;
      game.handleRoundEnd(game.p1, game.p2, 'Nocaute Devastador!');
    });
    await focusIs('#btn-rematch');
    await shot('resultado');
    await pad(1);
    await focusIs('#btn-fight');
    await page.keyboard.press('Escape');
    await key('#title-btn-training');
    await focusIs('#btn-fight');
    assert.equal(await page.locator('#menu-difficulty-label').isVisible(), false);
    await shot('treino-selecao');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.menuTestGame?.matchMode === 'training' && window.menuTestGame.roundTransitionTimer <= 0);
    assert.equal(await page.locator('#training-panel').isVisible(), false);
    await page.keyboard.press('t');
    await page.locator('#training-panel').waitFor();
    await page.locator('#lab-tab-data-button').press('Enter');
    await page.locator('#lab-pause').press('Enter');
    await page.waitForFunction(() => window.menuTestGame?.labPaused);
    await shot('treino-pausado');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.locator('#in-match-menu').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !window.menuTestGame.matchMenuOpen && window.menuTestGame.labPaused);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`${width} × ${height}: título, seleção, opções, configurações, online, Armário/MAGAL, resultado e Treino.`);
  }
} finally {
  await browser?.close();
  await server.close();
}
