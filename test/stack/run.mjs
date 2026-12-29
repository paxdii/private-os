// Testumgebung starten. Aufruf über npm:
//   npm run demo            Datenbank, Testdaten und App auf http://localhost:3100
//   npm run demo -- start   dasselbe mit dem fertigen Build (vorher: npm run demo -- build)
//   npm run demo -- stack   nur Datenbank und Nachbau, ohne App
//   npm run demo -- seed    Testdaten in der laufenden Umgebung zurücksetzen
//   npm run demo -- down    Container entfernen
import { spawn } from 'node:child_process';
import { APP_URL, appEnv, PORTS } from './config.mjs';
import { down, up } from './db.mjs';
import { seed } from './seed.mjs';
import { startStub } from './stub.mjs';

const mode = process.argv[2] || 'dev';
const next = (args) => {
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', ...args], { stdio: 'inherit', env: appEnv() });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.on('exit', (code) => process.exit(code ?? 0));
};

if (mode === 'down') down();
else if (mode === 'seed') await seed();
else if (mode === 'build') next(['build']);
else {
  await up();
  await startStub();
  await seed();
  console.log(`Testumgebung bereit (nur erfundene Daten). App: ${APP_URL}`);
  if (mode === 'dev' || mode === 'start') next([mode, '-p', String(PORTS.app)]);
}
