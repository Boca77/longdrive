import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-600-italic.css';
import './ui/style.css';
import { hire } from './build/hire';
import { awaitInstall } from './ui/install';
import { savedMap } from './world/which';

// The helpers first: they have the most to do, and can begin while the game itself is still loading.
const helpers = hire(savedMap());
awaitInstall();
void import('./start').then(({ boot }) => boot(helpers));
