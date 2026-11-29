// Copies the web app (../wakeeli) into www/ for Capacitor. The service worker is left out: the
// installed app has its own offline shell, and reminders use the phone's own notifications.
import { cpSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
const src = new URL('../wakeeli/', import.meta.url), out = new URL('./www/', import.meta.url);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const f of readdirSync(src)) if (!['sw.js', 'README.md'].includes(f)) cpSync(new URL(f, src), new URL(f, out), { recursive: true });
console.log('copied wakeeli → www');
