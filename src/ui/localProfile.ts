import { LOOT_TABLES } from '../cosmetics/multiverseLoot';
import { FIGHTER_CONFIGS } from '../fighters/configs';
import { FIGHTER_IDS, LEVEL_REWARDS, PROFILE_MODES, PROFILE_MODE_NAMES, readLocalProfile, weeklyMissions } from '../engine/localProfile';
import { dailyMissions, readMissionProgress, type DailyId, type Mission } from '../engine/missions';
import { claimLevelChoice, getGearById, getLevelInfo, levelRewardOptions, transactProgression, type PlayerProgression } from '../engine/progression';
import type { FighterId } from '../types';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const name = (id: FighterId) => FIGHTER_CONFIGS[id].name;
const yes = (done?: boolean) => done ? 'Concluído' : 'Pendente';

export function missionRewardText(reward: Mission['reward']) {
  return [reward.xp ? `+${reward.xp} XP` : '', reward.box ? LOOT_TABLES[reward.box].name : ''].filter(Boolean).join(' · ');
}

function row(label: string, detail: string, action?: () => void) {
  const entry = document.createElement('li');
  const content = action ? document.createElement('button') : document.createElement('div');
  if (content instanceof HTMLButtonElement) {
    content.type = 'button';
    content.addEventListener('click', action!);
  }
  const text = document.createElement('span');
  text.textContent = label;
  const status = document.createElement('strong');
  status.textContent = detail;
  content.append(text, status);
  entry.append(content);
  return entry;
}

export function bindLocalProfile(progression: PlayerProgression, goToDaily: (id: DailyId) => void) {
  const dialog = el<HTMLDialogElement>('profile-panel');
  const titleButton = el<HTMLButtonElement>('title-btn-profile');
  const tabs = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[data-profile-page]'));
  const sections = Array.from(dialog.querySelectorAll<HTMLElement>('[data-profile-section]'));
  const form = el<HTMLFormElement>('profile-prize-form');
  const prizeLevel = el<HTMLSelectElement>('profile-prize-level');
  const prizeFighter = el<HTMLSelectElement>('profile-prize-fighter');
  const prizeItem = el<HTMLSelectElement>('profile-prize-item');
  const trailFighter = el<HTMLSelectElement>('profile-trail-fighter');
  for (const select of [trailFighter, prizeFighter]) {
    select.replaceChildren(...FIGHTER_IDS.map(id => new Option(name(id), id)));
  }
  let renderedDaily = '';
  let renderedWeek = '';
  let claiming = false;

  function renderDailies() {
    const progress = readMissionProgress(progression.missions);
    const definitions = dailyMissions(progress.variant);
    const signature = JSON.stringify([progress.day, progress.variant, progress.daily]);
    if (signature === renderedDaily) return;
    renderedDaily = signature;
    const titleList = el('title-daily-list');
    const focused = Array.from(titleList.querySelectorAll('button')).indexOf(document.activeElement as HTMLButtonElement);
    const entries = Object.entries(definitions) as [DailyId, (typeof definitions)[DailyId]][];
    const rows = () => entries.map(([id, mission]) => {
      const count = progress.daily[id];
      const done = count >= mission.goal;
      const item = row(mission.label, done ? 'Recebido' : `${count}/${mission.goal} · ${missionRewardText(mission.reward)}`,
        done ? undefined : () => { dialog.close(); goToDaily(id); });
      item.toggleAttribute('data-completed', done);
      return item;
    });
    titleList.replaceChildren(...rows());
    el('profile-daily-list').replaceChildren(...rows());
    if (focused >= 0) (titleList.querySelectorAll('button')[focused] ?? titleButton).focus();
  }

  function renderTrail() {
    const id = trailFighter.value as FighterId;
    const trail = progression.profile.trails[id];
    const count = [1, 2, 4].filter(flag => (trail?.drills ?? 0) & flag).length;
    el('profile-trail-list').replaceChildren(
      row('Acerte uma técnica assinatura', yes(trail?.signature)),
      row('Vença após ativar o Despertar', yes(trail?.awakenedWin)),
      row('Conclua os desafios de combo', `${count}/3`),
      row('Prêmio da trilha', progression.profile.trailRewards.includes(id) ? 'Recebido' : 'Emblema e Caixa Bronze'),
    );
  }

  function renderChoices() {
    const oldLevel = prizeLevel.value;
    const levels = ([10, 25] as const).filter(level => progression.profile.levels.includes(level) && !progression.profile.choices[level]);
    form.hidden = !levels.length;
    el('profile-choices-summary').textContent = levels.length ? 'Há um prêmio para escolher em Conquistas.' : '';
    prizeLevel.replaceChildren(...levels.map(level => new Option(`Nível ${level}`, String(level))));
    if (levels.some(level => String(level) === oldLevel)) prizeLevel.value = oldLevel;
    renderPrizeItems();
  }

  function renderPrizeItems() {
    const level = Number(prizeLevel.value) as 10 | 25;
    const fighter = prizeFighter.value as FighterId;
    const original = prizeItem.value;
    const available = prizeLevel.value ? levelRewardOptions(progression, level, fighter) : [];
    prizeItem.replaceChildren(...available.map(item => new Option(item.name, item.id)));
    if (available.some(item => item.id === original)) prizeItem.value = original;
    if (prizeLevel.value && !available.length) {
      const other = FIGHTER_IDS.some(id => levelRewardOptions(progression, level, id).length);
      prizeItem.add(new Option(other ? 'Escolha outro lutador' : '150 créditos do Armário', other ? '' : 'credits'));
    }
    form.querySelector<HTMLButtonElement>('button')!.disabled = !prizeItem.value || claiming;
  }

  function render() {
    renderDailies();
    const level = getLevelInfo(progression.xp);
    el('title-profile-level').textContent = `Nível ${level.level}`;
    if (!dialog.open) return;
    const profile = readLocalProfile(progression.profile);
    renderedWeek = profile.week;
    const next = LEVEL_REWARDS.find(reward => reward.level > level.level);
    el('profile-level').textContent = `Nível ${level.level}`;
    el('profile-emblem').textContent = level.rankTitle;
    const xp = el<HTMLProgressElement>('profile-xp');
    xp.max = level.nextLevelXp;
    xp.value = level.currentXp;
    el('profile-xp-label').textContent = `${level.currentXp} / ${level.nextLevelXp} XP`;
    el('profile-next-reward').textContent = next ? `Nível ${next.level} · ${next.label}` : 'Todos os prêmios de nível alcançados';
    const favorite = [...FIGHTER_IDS].sort((a, b) => (profile.fighters[b]?.matches ?? 0) - (profile.fighters[a]?.matches ?? 0))[0];
    el('profile-favorite').textContent = profile.fighters[favorite]?.matches ? name(favorite) : 'A descobrir';
    el('profile-record').textContent = `${progression.totalWins} / ${progression.totalMatches}`;
    const week = weeklyMissions(profile);
    el('profile-week-count').textContent = `${week.filter(mission => mission.done).length} / ${week.length}`;
    el('profile-weekly-list').replaceChildren(...week.map(mission =>
      row(mission.label, mission.done ? 'Recebido' : `${mission.progress} · +${mission.xp} XP`)));
    el('profile-level-rewards').replaceChildren(...LEVEL_REWARDS.map(reward => {
      const claimed = (reward.level === 10 || reward.level === 25) ? profile.choices[reward.level] : undefined;
      const status = claimed ? (claimed === 'credits' ? '150 créditos' : getGearById(claimed)?.name ?? 'Recebido')
        : profile.levels.includes(reward.level) ? (reward.level === 10 || reward.level === 25) ? 'À sua escolha' : 'Recebido' : 'A alcançar';
      return row(`Nível ${reward.level} · ${reward.label}`, status);
    }));
    el('profile-trail-rewards').replaceChildren(...(profile.trailRewards.length
      ? profile.trailRewards.map(fighter => row(`Emblema · ${name(fighter)}`, 'Conquistado'))
      : [row('Complete uma trilha de lutador para ganhar o emblema.', '')]));
    el('profile-mode-stats').replaceChildren(...PROFILE_MODES.map(mode =>
      row(PROFILE_MODE_NAMES[mode], `${profile.modes[mode].wins} / ${profile.modes[mode].matches} vitórias`)));
    el('profile-fighter-stats').replaceChildren(...FIGHTER_IDS.map(fighter => {
      const stats = profile.fighters[fighter];
      const previous = Math.max(0, progression.fighterWins[fighter] - (stats?.wins ?? 0));
      return row(name(fighter), `${stats?.wins ?? 0} / ${stats?.matches ?? 0} vitórias${previous ? ` · ${previous} anteriores` : ''}`);
    }));
    el('profile-history-note').textContent =
      progression.totalMatches > PROFILE_MODES.reduce((sum, mode) => sum + profile.modes[mode].matches, 0)
        ? 'O total inclui lutas do save anterior. O detalhamento por modo começa nesta versão.' : '';
    renderChoices();
    renderTrail();
  }

  function showPage(page: string) {
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.profilePage === page)));
    sections.forEach(section => { section.hidden = section.dataset.profileSection !== page; });
  }

  tabs.forEach(tab => tab.addEventListener('click', () => showPage(tab.dataset.profilePage!)));
  titleButton.addEventListener('click', () => {
    if (dialog.open) return;
    showPage('summary');
    dialog.showModal();
    render();
    tabs[0]?.focus();
  });
  el('profile-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (titleButton.getClientRects().length) titleButton.focus({ preventScroll: true });
  });
  prizeLevel.addEventListener('change', renderPrizeItems);
  prizeFighter.addEventListener('change', renderPrizeItems);
  prizeItem.addEventListener('change', renderPrizeItems);
  trailFighter.addEventListener('change', renderTrail);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (claiming || !prizeItem.value) return;
    claiming = true;
    const level = Number(prizeLevel.value) as 10 | 25;
    const fighter = prizeFighter.value as FighterId;
    const item = prizeItem.value;
    renderPrizeItems();
    const feedback = el('profile-prize-feedback');
    try {
      const granted = await transactProgression(progression, save => claimLevelChoice(save, level, fighter, item));
      feedback.textContent = granted ? 'Prêmio recebido no Armário.' : 'Este prêmio já foi recebido ou a escolha mudou.';
    } catch {
      feedback.textContent = 'O navegador não conseguiu salvar. Tente novamente.';
    } finally {
      claiming = false;
      render();
    }
  });
  return { dialog, render, refreshCycles: () => {
    renderDailies();
    if (dialog.open && renderedWeek !== readLocalProfile(progression.profile).week) render();
  } };
}
