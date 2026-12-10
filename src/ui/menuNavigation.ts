type Direction = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
const directions: Direction[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const interactive = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

function controls(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(interactive)).filter(control =>
    control.tabIndex >= 0 && !control.closest('[inert], [hidden]') && control.getClientRects().length > 0 &&
    getComputedStyle(control).visibility === 'visible');
}

function navigate(root: HTMLElement, direction: Direction) {
  const items = controls(root);
  if (!items.length) return;
  const current = document.activeElement;
  const index = items.findIndex(item => item === current);
  if (index < 0) {
    items[0].focus();
    return;
  }
  const vertical = direction === 'ArrowUp' || direction === 'ArrowDown';
  const sign = direction === 'ArrowUp' || direction === 'ArrowLeft' ? -1 : 1;
  const box = items[index].getBoundingClientRect();
  let nearest: HTMLElement | undefined;
  let best = Infinity;
  for (const item of items) {
    if (item === current) continue;
    const rect = item.getBoundingClientRect();
    const x = rect.left + rect.width / 2 - box.left - box.width / 2;
    const y = rect.top + rect.height / 2 - box.top - box.height / 2;
    const along = (vertical ? y : x) * sign;
    const across = Math.abs(vertical ? x : y);
    if (along < 4) continue;
    const score = along + across * 3;
    if (score < best) {
      nearest = item;
      best = score;
    }
  }
  (nearest ?? items[(index + sign + items.length) % items.length]).focus();
}

export function bindMenuPages(id: string, kind: string, heading: HTMLElement, back: HTMLElement, root: HTMLElement) {
  const dialog = document.querySelector<HTMLDialogElement>(id)!;
  const sections = [...dialog.querySelectorAll<HTMLElement>(`[data-${kind}-section]`)];
  const title = heading.textContent ?? '';
  let parent: HTMLElement = root;
  let trigger: HTMLElement | undefined;
  let opener: HTMLElement | undefined;

  const show = (section: HTMLElement, name: string, source?: HTMLElement) => {
    root.hidden = section !== root;
    for (const page of sections) page.hidden = page !== section;
    heading.textContent = name;
    if (source) {
      trigger = source;
      parent = source.closest<HTMLElement>(`[data-${kind}-section]`) ?? root;
    }
    (controls(section)[0] ?? back).focus({ preventScroll: true });
  };
  const open = (source?: HTMLElement, modal = true) => {
    if (dialog.open) return;
    opener = source;
    root.hidden = false;
    for (const page of sections) page.hidden = true;
    if (modal) dialog.showModal();
    else dialog.show();
    show(root, title);
  };
  const close = () => {
    const destination = parent;
    const previous = trigger;
    if (root.hidden) {
      show(destination, destination === root ? title : (destination.dataset.menuTitle ?? title));
      trigger = destination === root ? undefined : root.querySelector<HTMLElement>(`[aria-controls="${destination.id}"]`) ?? undefined;
      parent = root;
      previous?.focus({ preventScroll: true });
      return;
    }
    dialog.close();
  };
  back.addEventListener('click', close);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('close', () => {
    parent = root;
    trigger = undefined;
    if (opener?.getClientRects().length) opener.focus({ preventScroll: true });
  });
  return { dialog, show, open, close };
}

export function bindMenuNavigation(getScope: () => HTMLElement | null, goBack: () => void, capturing: () => boolean,
  shortcut: (scope: HTMLElement, action: 'random' | 'options') => boolean, openInMatch?: () => void) {
  window.addEventListener('keydown', event => {
    const scope = getScope();
    if (!scope || event.defaultPrevented || capturing() || event.ctrlKey || event.altKey || event.metaKey) return;
    document.documentElement.classList.remove('menu-gamepad');
    const focus = document.activeElement;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!event.repeat) goBack();
      return;
    }
    if (event.key === 'Tab') {
      const items = controls(scope);
      const boundary = event.shiftKey ? items[0] : items.at(-1);
      if (items.length && (focus === boundary || !scope.contains(focus))) {
        event.preventDefault();
        (event.shiftKey ? items.at(-1) : items[0])?.focus();
      }
      return;
    }
    const typing = focus instanceof HTMLInputElement || focus instanceof HTMLSelectElement ||
      focus instanceof HTMLTextAreaElement || (focus instanceof HTMLElement && focus.isContentEditable);
    const action = event.key.toLowerCase() === 'r' ? 'random' : event.key.toLowerCase() === 'o' ? 'options' : undefined;
    if (!typing && !event.repeat && action && shortcut(scope, action)) {
      event.preventDefault();
      return;
    }
    if (!typing && directions.includes(event.key as Direction)) {
      event.preventDefault();
      navigate(scope, event.key as Direction);
    }
  });

  let confirmHeld = false;
  let backHeld = false;
  let randomHeld = false;
  let optionsHeld = false;
  let lastDirection: Direction | undefined;
  let nextMove = 0;
  const poll = (now: number) => {
    requestAnimationFrame(poll);
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(candidate => candidate?.connected);
    const confirm = !!pad?.buttons[0]?.pressed;
    const back = !!pad?.buttons[1]?.pressed;
    const random = !!pad?.buttons[3]?.pressed;
    const options = !!pad?.buttons[9]?.pressed;
    const confirmReleased = !confirm && confirmHeld;
    const backPressed = back && !backHeld;
    confirmHeld = confirm;
    backHeld = back;
    const action = random && !randomHeld ? 'random' : options && !optionsHeld ? 'options' : undefined;
    randomHeld = random;
    optionsHeld = options;
    const scope = getScope();
    if (!pad) return;
    if (!scope) {
      if (action === 'options') openInMatch?.();
      return;
    }
    if (backPressed) {
      document.documentElement.classList.add('menu-gamepad');
      goBack();
      return;
    }
    if (capturing()) return;
    if (action) {
      document.documentElement.classList.add('menu-gamepad');
      if (shortcut(scope, action)) return;
    }
    const x = pad.axes[0] ?? 0;
    const y = pad.axes[1] ?? 0;
    const stick = Math.abs(x) > Math.abs(y) ? [x < -0.55, x > 0.55, false, false] : [false, false, y < -0.55, y > 0.55];
    const direction = ([['ArrowLeft', 14], ['ArrowRight', 15], ['ArrowUp', 12], ['ArrowDown', 13]] as const)
      .find(([, button], index) => pad.buttons[button]?.pressed || stick[index])?.[0];
    if (direction && (direction !== lastDirection || now >= nextMove)) {
      document.documentElement.classList.add('menu-gamepad');
      const active = document.activeElement;
      const horizontal = direction === 'ArrowLeft' || direction === 'ArrowRight';
      if (horizontal && active instanceof HTMLInputElement && active.type === 'range') {
        if (direction === 'ArrowLeft') active.stepDown();
        else active.stepUp();
        active.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (horizontal && active instanceof HTMLSelectElement) {
        const index = Math.max(0, Math.min(active.options.length - 1, active.selectedIndex + (direction === 'ArrowLeft' ? -1 : 1)));
        active.selectedIndex = index;
        active.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        navigate(scope, direction);
      }
      nextMove = now + (direction === lastDirection ? 145 : 275);
    }
    lastDirection = direction;
    if (confirmReleased && pad) {
      document.documentElement.classList.add('menu-gamepad');
      const active = document.activeElement;
      if (active instanceof HTMLElement && scope.contains(active) && controls(scope).includes(active)) active.click();
      else controls(scope)[0]?.focus();
    }
  };
  requestAnimationFrame(poll);
}
