/** Putting the game on the home screen, where the browser can do that. */

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

let offered: InstallEvent | null = null;
let changed = (): void => undefined;

/** Browsers offer it once, soon after loading, so this has to be listening from the start. */
export function awaitInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offered = e as InstallEvent;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    offered = null;
    changed();
  });
}

/** iPhones and iPads have no button for it, only a way through their own menu. */
const byHand = (): boolean =>
  (navigator as { standalone?: boolean }).standalone === false && window.self === window.top;

/** Shows the button for as long as it would do something. `say` tells people how to do it by hand. */
export function bindInstall(button: HTMLElement, say: (text: string) => void): void {
  changed = () => (button.hidden = !offered && !byHand());
  changed();
  button.addEventListener('click', () => {
    if (!offered) return say('Tap Share in the browser, then Add to Home Screen');
    void offered.prompt();
    // It can be asked only once.
    offered = null;
    changed();
  });
}
