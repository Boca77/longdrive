import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-600-italic.css';
import './ui/style.css';
import { Game, Unsupported } from './game/game';
import { askHost } from './game/tilt';
import { awaitInstall } from './ui/install';
import { isTouch, stage } from './ui/stage';
import { Ui } from './ui/ui';

async function boot(): Promise<void> {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  try {
    // Signs and number plates are drawn with the web font, so it has to be ready first.
    await Promise.race([
      document.fonts.load('600 20px "Barlow Condensed"'),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    const game = await Game.create(canvas, (f, text) => Ui.progress(f, text));
    if (import.meta.env.DEV) Object.assign(window, { ld: game.debug() });
    game.run();
  } catch (error) {
    console.error(error);
    if (error instanceof Unsupported || /webgl/i.test(String(error))) {
      Ui.fail(
        'This browser can’t draw the road',
        'Cruisetta needs WebGL 2. Update your browser, or turn on hardware acceleration in its settings, then try again.',
      );
    } else {
      Ui.fail(
        'The engine won’t start',
        'Something went wrong while building the world. Trying again usually fixes it.',
      );
    }
  }
}

awaitInstall();
stage.start();
if (isTouch) {
  void askHost(() => /loading|title/.test(document.getElementById('ui')?.dataset['mode'] ?? ''));
}
void boot();
