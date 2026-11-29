// Pagina senza bundler: carica il bundle ESM preconfezionato così com'è.
import { run } from './harness.js';

run(() => import('./validator.bundle.js'));
