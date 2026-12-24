import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-600-italic.css';
import './ui/style.css';
import { hire } from './build/hire';
import { awaitInstall } from './ui/install';

// The helpers first: they have the most to do, and can begin while the game itself is still loading.
const helpers = hire();
awaitInstall();
void import('./start').then(({ boot }) => boot(helpers));
