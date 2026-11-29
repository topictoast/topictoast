// App ospite minima, bundler Vite: importa il pacchetto locale come farebbe un integratore.
import { run } from './harness.js';

run(() => import('@topictoast/validator'));
