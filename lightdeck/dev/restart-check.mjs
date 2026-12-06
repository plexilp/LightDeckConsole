// Prüft „Neu starten“ ohne Dienst (system.restart startet das Programm selbst neu) gegen ein laufendes LightDeck Console.
//   node lightdeck/dev/restart-check.mjs      (Admin-Passwort aus LDC_ADMIN_PASSWORD, Standard ldc-test-admin)
import { createRequire } from 'node:module';
const require = createRequire(new URL('../tests/package.json', import.meta.url));
const WebSocket = require('ws');
const BASE = process.env.LDC || 'http://127.0.0.1:9999';
const sleep = (t) => new Promise((r) => setTimeout(r, t));

const up = async () => { try { return (await fetch(BASE + '/app/')).ok; } catch { return false; } };
const login = await fetch(BASE + '/api/v2/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ user: 'admin', password: process.env.LDC_ADMIN_PASSWORD || 'ldc-test-admin' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/api/v2', { headers: { Cookie: cookie } });
const reply = await new Promise((res) => {
  ws.on('open', () => ws.send(JSON.stringify({ id: 1, method: 'system.restart' })));
  ws.on('message', (m) => { const d = JSON.parse(m); if (d.id === 1) res(d); });
});
console.log('Antwort:', JSON.stringify(reply));
let down = false;
for (let i = 0; i < 40 && !down; i++) { await sleep(250); down = !(await up()); }
console.log(down ? 'beendet' : 'NICHT beendet');
let back = false;
for (let i = 0; i < 60 && !back; i++) { await sleep(500); back = await up(); }
console.log(back ? 'wieder erreichbar – Neustart ok' : 'NICHT wieder erreichbar');
process.exit(down && back ? 0 : 1);
