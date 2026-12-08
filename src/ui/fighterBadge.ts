import { FIGHTER_LIST } from '../fighters/configs';
import { formatBindLabel, type KeybindMap } from '../engine/keybinds';
import type { FighterConfig, FighterId, SkillDef } from '../types';

export type FighterArchetype = 'heavy' | 'rushdown' | 'technical' | 'zoner' | 'versatile';
export type FighterStatKey = 'speed' | 'range' | 'power';

export const ARCHETYPE_LABELS: Record<FighterArchetype, string> = {
  heavy: 'PESADO',
  rushdown: 'RUSHDOWN',
  technical: 'TÉCNICO',
  zoner: 'ZONER',
  versatile: 'VERSÁTIL',
};

const STAT_LABELS: Record<FighterStatKey, { short: string; full: string }> = {
  speed: { short: 'VEL', full: 'Velocidade' },
  range: { short: 'ALC', full: 'Alcance' },
  power: { short: 'POD', full: 'Poder' },
};

const STAT_ORDER: readonly FighterStatKey[] = ['speed', 'range', 'power'];
const STAT_SEGMENTS = 5;

/** Limiares de arquétipo lidos dos dados de frame (nenhum if por lutador). */
const HEAVY_LIGHT_STARTUP = 0.2;
const RUSHDOWN_LIGHT_STARTUP = 0.11;
const RUSHDOWN_MOVE_SPEED = 13;
const TECHNICAL_LIGHT_TOTAL = 0.5;
const ZONER_PROJECTILE_SKILLS = 2;

export interface BadgeChip {
  keyLabel: string;
  name: string;
  damage: number;
  cooldown: number | null;
  isUltimate: boolean;
}

export interface FighterBadgeProps {
  config: FighterConfig;
  awakened: boolean;
  keybinds: KeybindMap;
}

export type OpenMoveGuide = (fighterId?: FighterId, awakened?: boolean) => void;

interface RosterRange {
  min: number;
  max: number;
}

type StatRanges = Record<FighterStatKey, RosterRange>;

function rawStat(config: FighterConfig, key: FighterStatKey): number {
  if (key === 'speed') return config.moveSpeed;
  if (key === 'range') return config.frameData.meleeRange;
  const damaging = config.skills.filter((skill) => skill.damage > 0);
  const averageSkill = damaging.length > 0
    ? damaging.reduce((sum, skill) => sum + skill.damage, 0) / damaging.length
    : 0;
  return config.attackDamage + averageSkill;
}

let cachedRanges: StatRanges | null = null;

function getStatRanges(): StatRanges {
  if (cachedRanges) return cachedRanges;
  const ranges = {} as StatRanges;
  for (const key of STAT_ORDER) {
    const values = FIGHTER_LIST.map((fighter) => rawStat(fighter, key));
    ranges[key] = { min: Math.min(...values), max: Math.max(...values) };
  }
  cachedRanges = ranges;
  return ranges;
}

/** Converte o valor bruto em 1..5 blocos, normalizado contra o elenco atual. */
export function statSegments(config: FighterConfig, key: FighterStatKey): number {
  const { min, max } = getStatRanges()[key];
  const span = Math.max(max - min, 1e-6);
  const normalized = (rawStat(config, key) - min) / span;
  return 1 + Math.round(Math.min(1, Math.max(0, normalized)) * (STAT_SEGMENTS - 1));
}

export function deriveArchetype(config: FighterConfig): FighterArchetype {
  const { frameData } = config;
  if (frameData.heavyBrawler || frameData.lightStartup >= HEAVY_LIGHT_STARTUP) return 'heavy';
  if (frameData.lightStartup <= RUSHDOWN_LIGHT_STARTUP && config.moveSpeed >= RUSHDOWN_MOVE_SPEED) return 'rushdown';
  if (frameData.lightTotal >= TECHNICAL_LIGHT_TOTAL) return 'technical';
  const projectileSkills = config.skills.filter((skill) => skill.tags.includes('projectile')).length;
  if (projectileSkills >= ZONER_PROJECTILE_SKILLS) return 'zoner';
  return 'versatile';
}

export function buildBadgeChips({ config, awakened, keybinds }: FighterBadgeProps): BadgeChip[] {
  const useAwakened = awakened && !config.formsPending;
  const skills: readonly SkillDef[] = useAwakened && config.awakenedSkills ? config.awakenedSkills : config.skills;
  const ultimate = useAwakened ? config.awakenedUltimate ?? config.ultimate : config.ultimate;
  const skillBinds = [keybinds.skill1, keybinds.skill2, keybinds.skill3, keybinds.skill4] as const;
  const chips: BadgeChip[] = skills.map((skill, index) => ({
    keyLabel: formatBindLabel(skillBinds[index]),
    name: skill.name,
    damage: skill.damage,
    cooldown: skill.cooldown,
    isUltimate: false,
  }));
  if (!config.formsPending && !config.ultimatesPending) {
    chips.push({
      keyLabel: formatBindLabel(keybinds.ultimate),
      name: ultimate.shortName,
      damage: ultimate.damage,
      cooldown: null,
      isUltimate: true,
    });
  }
  return chips;
}

export function formatChipSummary(chip: BadgeChip): string {
  const damage = chip.damage > 0 ? `${chip.damage} DMG` : 'UTIL';
  const parts = [chip.name, damage];
  if (chip.cooldown !== null) parts.push(`${chip.cooldown}s`);
  return parts.join(' • ');
}

function renderStatRow(config: FighterConfig, key: FighterStatKey): HTMLElement {
  const filled = statSegments(config, key);
  const { short, full } = STAT_LABELS[key];
  const row = document.createElement('div');
  row.className = 'fb-stat';
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', `${full}: ${filled} de ${STAT_SEGMENTS}`);
  const label = document.createElement('span');
  label.className = 'fb-stat-label';
  label.textContent = short;
  const bar = document.createElement('span');
  bar.className = 'fb-stat-bar';
  for (let i = 0; i < STAT_SEGMENTS; i++) {
    const segment = document.createElement('i');
    if (i < filled) segment.className = 'is-filled';
    bar.append(segment);
  }
  row.append(label, bar);
  return row;
}

/** Atualiza arquétipo, barras e chips de um badge. Nome/slot continuam em renderStageStatus. */
export function renderFighterBadge(badge: HTMLElement, props: FighterBadgeProps): void {
  const archetype = badge.querySelector<HTMLElement>('[data-fb="archetype"]');
  const stats = badge.querySelector<HTMLElement>('[data-fb="stats"]');
  const chips = badge.querySelector<HTMLElement>('[data-fb="chips"]');
  const kitButton = badge.querySelector<HTMLButtonElement>('[data-fb="kit"]');
  if (!archetype || !stats || !chips) return;

  archetype.textContent = ARCHETYPE_LABELS[deriveArchetype(props.config)];
  stats.replaceChildren(...STAT_ORDER.map((key) => renderStatRow(props.config, key)));

  chips.replaceChildren(...buildBadgeChips(props).map((chip) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = chip.isUltimate ? 'fb-chip is-ultimate' : 'fb-chip';
    button.textContent = chip.isUltimate ? `[${chip.keyLabel}] ULT` : `[${chip.keyLabel}]`;
    button.dataset.summary = formatChipSummary(chip);
    button.setAttribute('aria-label', formatChipSummary(chip));
    return button;
  }));

  if (kitButton) kitButton.dataset.fighter = props.config.id;
}

export interface BadgeTooltipController {
  hide: () => void;
}

const TOOLTIP_MARGIN = 8;
const TOOLTIP_GAP = 6;

/** Tooltip único e flutuante: sempre limitado à viewport (nunca corta nas bordas). */
export function bindBadgeTooltips(containers: readonly HTMLElement[]): BadgeTooltipController {
  const tooltip = document.createElement('div');
  tooltip.className = 'fb-tooltip';
  tooltip.setAttribute('role', 'tooltip');
  tooltip.hidden = true;
  document.body.append(tooltip);

  const hide = () => {
    tooltip.hidden = true;
  };

  const show = (chip: HTMLElement) => {
    const summary = chip.dataset.summary;
    if (!summary) return;
    tooltip.textContent = summary;
    tooltip.hidden = false;
    const anchor = chip.getBoundingClientRect();
    const width = tooltip.offsetWidth;
    const height = tooltip.offsetHeight;
    const left = Math.min(
      Math.max(TOOLTIP_MARGIN, anchor.left + anchor.width / 2 - width / 2),
      Math.max(TOOLTIP_MARGIN, window.innerWidth - width - TOOLTIP_MARGIN)
    );
    const above = anchor.top - height - TOOLTIP_GAP;
    const top = above >= TOOLTIP_MARGIN ? above : anchor.bottom + TOOLTIP_GAP;
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  };

  const chipFrom = (event: Event): HTMLElement | null =>
    event.target instanceof Element ? event.target.closest<HTMLElement>('.fb-chip') : null;

  for (const container of containers) {
    container.addEventListener('pointerover', (event) => {
      const chip = chipFrom(event);
      if (chip) show(chip);
    });
    container.addEventListener('pointerout', (event) => {
      if (chipFrom(event)) hide();
    });
    container.addEventListener('focusin', (event) => {
      const chip = chipFrom(event);
      if (chip) show(chip);
    });
    container.addEventListener('focusout', (event) => {
      if (chipFrom(event)) hide();
    });
  }
  window.addEventListener('resize', hide);
  window.addEventListener('blur', hide);

  return { hide };
}
