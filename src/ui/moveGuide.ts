import { FIGHTER_CONFIGS, FIGHTER_LIST } from '../fighters/configs';
import { formatBindLabel, type GameAction, type KeybindMap } from '../engine/keybinds';
import type { FighterId, SkillCategory } from '../types';
import type { OpenMoveGuide } from './fighterBadge';

const CATEGORY_LABELS: Record<SkillCategory, string> = {
  offense: 'Ofensiva',
  utility: 'Utilidade',
  engage: 'Engajamento',
  signature: 'Assinatura',
};

const SKILL_ACTIONS = ['skill1', 'skill2', 'skill3', 'skill4'] as const;
const NUMBER = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export function bindMoveGuide(getFighter: () => FighterId, getKeybinds: () => KeybindMap): OpenMoveGuide {
  const dialog = document.querySelector<HTMLDialogElement>('#move-guide');
  const picker = document.querySelector<HTMLSelectElement>('#move-guide-fighter');
  const form = document.querySelector<HTMLSelectElement>('#move-guide-form');
  const list = document.querySelector<HTMLElement>('#move-guide-list');
  const toggle = document.querySelector<HTMLButtonElement>('#btn-move-guide');
  if (!dialog || !picker || !form || !list || !toggle) return () => undefined;

  for (const fighter of FIGHTER_LIST) picker.add(new Option(fighter.name, fighter.id));

  const render = (id: FighterId, awakened: boolean, keybinds: KeybindMap) => {
    const fighter = FIGHTER_CONFIGS[id];
    const cards = document.createDocumentFragment();
    const bind = (action: GameAction) => formatBindLabel(keybinds[action]);
    const seconds = (value: number) => NUMBER.format(value) + ' s';
    const add = (input: string, category: string, title: string, description: string, stats?: string) => {
      const card = document.createElement('article');
      card.className = 'move-guide-card';
      const meta = document.createElement('div');
      meta.className = 'move-guide-card-meta';
      const key = document.createElement('kbd');
      key.textContent = input;
      const role = document.createElement('span');
      role.textContent = category;
      meta.append(key, role);
      const heading = document.createElement('h3');
      heading.textContent = title;
      const body = document.createElement('p');
      body.textContent = description;
      card.append(meta, heading, body);
      if (stats) {
        const detail = document.createElement('small');
        detail.textContent = stats;
        card.append(detail);
      }
      cards.append(card);
    };

    const back = bind('moveDown');
    const forward = bind('moveUp');
    const combo = fighter.m1ComboMode === 'finisherInput'
      ? 'No chão, pressione quatro vezes. Escolha neutro, ' + forward + ' para lançar ou ' + back + ' para derrubar no quarto ataque.'
      : 'Pressione em sequência. No primeiro comando, escolha neutro, ' + forward + ' para lançar ou ' + back + ' para derrubar.';
    add(bind('attack'), 'Ataque básico', 'Combo M1', fighter.aerialCombo
      ? combo + ' Se iniciar com os dois lutadores no ar, use dois ataques para derrubar.'
      : combo);
    if (fighter.grab) {
      add(bind('grab'), 'Agarrão', fighter.grab.name,
        'Avance para capturar um alvo no chão, inclusive em guarda. Nos momentos finais de um M1 confirmado, o comando pode ficar no buffer. Pulos, recuos e golpes durante a preparação podem frustrar a tentativa.');
    }
    if (fighter.id === 'sasuke') {
      add(bind('block'), 'Passiva', 'Combat Insight',
        'Um parry perfeito prepara Predictive Slash ou amplia a janela Perfect do Chidori por três segundos.');
    }
    form.disabled = !!fighter.formsPending;
    const skills = awakened && !fighter.formsPending ? fighter.awakenedSkills ?? fighter.skills : fighter.skills;
    skills.forEach((skill, index) => {
      const damage = skill.damage > 0 ? skill.damage + ' de dano nominal base • ' : '';
      add(bind(SKILL_ACTIONS[index]), CATEGORY_LABELS[skill.category], skill.name, skill.description,
        damage + seconds(skill.cooldown) + ' de recarga base');
    });
    if (fighter.formsPending) {
      list.replaceChildren(cards);
      return;
    }
    add(bind('awaken'), 'Transformação', fighter.awakening.name,
      fighter.splitStormUltimates ? 'Com 100 Storm, troque temporariamente o M1 e as quatro habilidades.'
        : 'Encha a barra Storm para trocar temporariamente as quatro habilidades e acessar a Ultimate desperta.',
      seconds(fighter.awakening.duration) + ' de duração');
    const ultimate = awakened ? fighter.awakenedUltimate ?? fighter.ultimate : fighter.ultimate;
    if (!fighter.ultimatesPending) {
      add(bind('ultimate'), 'Ultimate', ultimate.name, ultimate.description,
        awakened ? 'Encerra o Awakening • A abertura pode ser defendida'
          : '50 Storm • A abertura pode ser defendida');
    }
    list?.replaceChildren(cards);
  };

  const refresh = () => render(picker.value as FighterId, form.value === 'awakened', getKeybinds());
  picker.addEventListener('change', refresh);
  form.addEventListener('change', refresh);
  const open: OpenMoveGuide = (fighterId = getFighter(), awakened = false) => {
    picker.value = fighterId;
    form.value = awakened && !FIGHTER_CONFIGS[fighterId].formsPending ? 'awakened' : 'base';
    refresh();
    if (!dialog.open) dialog.showModal();
  };
  toggle.addEventListener('click', () => open());
  return open;
}
