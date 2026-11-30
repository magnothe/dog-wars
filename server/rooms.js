// Salas do servidor Node: usa o hub compartilhado e grava o ranking no SQLite.
import { setHubHooks } from '../shared/net/hub.js';
import { recordRun } from './db.js';
setHubHooks({ recordRun });
export { handleMessage, handleClose, newClientId, roomStats, MAX_PLAYERS, sanitizeLoadout } from '../shared/net/hub.js';
