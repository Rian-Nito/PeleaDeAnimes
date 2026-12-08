export type GameAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'dash'
  | 'attack'
  | 'block'
  | 'grab'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'assist'
  | 'switchLeader'
  | 'awaken'
  | 'ultimate'
  | 'lockon';

export type KeybindMap = Record<GameAction, string>;

const STORAGE_KEY = 'ab3d_keybinds_v1';

export const DEFAULT_KEYBINDS: KeybindMap = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  dash: 'ShiftLeft',
  attack: 'Mouse0',
  block: 'Mouse2',
  grab: 'KeyE',
  skill1: 'Digit1',
  skill2: 'Digit2',
  skill3: 'Digit3',
  skill4: 'Digit4',
  assist: 'KeyQ',
  switchLeader: 'KeyX',
  awaken: 'KeyG',
  ultimate: 'KeyR',
  lockon: 'Tab',
};

export const ACTION_LABELS: Record<GameAction, string> = {
  moveUp: 'Mover Frente',
  moveDown: 'Mover Trás',
  moveLeft: 'Mover Esquerda',
  moveRight: 'Mover Direita',
  jump: 'Pular',
  dash: 'Avanço / Cancelamento',
  attack: 'Ataque Básico',
  block: 'Guarda / Defesa Perfeita',
  grab: 'Agarrão',
  skill1: 'Técnica 1',
  skill2: 'Técnica 2',
  skill3: 'Técnica 3',
  skill4: 'Técnica 4',
  assist: 'Chamar Assistência',
  switchLeader: 'Trocar Líder',
  awaken: 'Despertar',
  ultimate: 'Golpe Supremo',
  lockon: 'Travar Mira',
};

const GAME_ACTIONS = Object.keys(DEFAULT_KEYBINDS) as GameAction[];

export function loadKeybinds(): KeybindMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const binds = { ...DEFAULT_KEYBINDS };
        for (const action of GAME_ACTIONS) {
          const value = (parsed as Record<string, unknown>)[action];
          if (typeof value === 'string' && value.length > 0) binds[action] = value;
        }
        const occupied = new Set(GAME_ACTIONS.filter((action) => action !== 'grab').map((action) => binds[action]));
        if (occupied.has(binds.grab)) {
          binds.grab = ['KeyE', 'KeyF', 'KeyC', 'KeyV', 'KeyX', 'KeyZ'].find((code) => !occupied.has(code)) ?? '';
        }
        const occupiedSwitch = new Set(GAME_ACTIONS.filter((action) => action !== 'switchLeader').map((action) => binds[action]));
        if (occupiedSwitch.has(binds.switchLeader)) {
          binds.switchLeader = ['KeyX', 'KeyC', 'KeyV', 'KeyF', 'KeyZ'].find((code) => !occupiedSwitch.has(code)) ?? '';
        }
        return binds;
      }
    }
  } catch {
    // Ignore unavailable or malformed local storage.
  }
  return { ...DEFAULT_KEYBINDS };
}

export function saveKeybinds(binds: KeybindMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(binds));
  } catch {
    // Ignore unavailable local storage.
  }
}

export function resetKeybinds(): KeybindMap {
  const fresh = { ...DEFAULT_KEYBINDS };
  saveKeybinds(fresh);
  return fresh;
}

export function formatBindLabel(code: string): string {
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse1') return 'MMB';
  if (code === 'Mouse2') return 'RMB';
  if (code === 'Space') return 'ESPAÇO';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5).toUpperCase();
  if (code.startsWith('Mouse')) return `MOUSE ${code.slice(5)}`;
  return code.toUpperCase();
}
