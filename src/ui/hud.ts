/** Minimal HUD for M0: just the crosshair. */
export function createHud(parent: HTMLElement): HTMLDivElement {
  const hud = document.createElement('div');
  hud.className = 'hud';
  hud.innerHTML = '<div class="crosshair"></div>';
  parent.appendChild(hud);
  return hud;
}
