import { initLedger } from './ledger.js';

initLedger(document);
// The article and grant controls can be used even while the decorative
// background modules are in flight or an extension blocks their request.
import('./mycelium.js').then(({ initMycelium }) => initMycelium())
  .catch(error => console.warn('[ownership] background unavailable:', error));
