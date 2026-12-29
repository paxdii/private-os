// Startet und stoppt Postgres + PostgREST in eigenen Containern. Die Daten
// liegen nur im Arbeitsspeicher und verschwinden mit dem Container.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { DOCKER, JWT_SECRET, PORTS } from './config.mjs';

const docker = (args, options = {}) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...options });
const quiet = (args) => { try { return docker(args); } catch { return ''; } };

export function sql(statement) {
  return docker(['exec', '-i', DOCKER.db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtA'], { input: statement });
}

export function isUp() {
  return quiet(['ps', '--filter', `name=^${DOCKER.rest}$`, '--format', '{{.Names}}']).trim() === DOCKER.rest;
}

export async function up() {
  if (!isUp()) {
    down();
    docker(['network', 'create', DOCKER.network]);
    docker(['run', '-d', '--name', DOCKER.db, '--network', DOCKER.network, '--tmpfs', '/var/lib/postgresql/data',
      '-e', 'POSTGRES_PASSWORD=test-only', DOCKER.dbImage]);
    // Während der Einrichtung startet Postgres einmal neu, deshalb zwei Treffer in Folge.
    for (let streak = 0, tries = 0; streak < 3; tries++) {
      if (tries > 120) throw new Error('Postgres startet nicht');
      const ready = quiet(['exec', DOCKER.db, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-tAc', 'select 1']).trim() === '1';
      streak = ready ? streak + 1 : 0;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    sql(`
      create role anon nologin; create role authenticated nologin;
      create role service_role nologin bypassrls;
      create role authenticator login noinherit password 'test-only';
      grant anon, authenticated, service_role to authenticator;
    `);
    schema();
    docker(['run', '-d', '--name', DOCKER.rest, '--network', DOCKER.network, '-p', `127.0.0.1:${PORTS.rest}:3000`,
      '-e', `PGRST_DB_URI=postgres://authenticator:test-only@${DOCKER.db}:5432/postgres`,
      '-e', 'PGRST_DB_SCHEMAS=public,private', '-e', 'PGRST_DB_ANON_ROLE=anon', '-e', `PGRST_JWT_SECRET=${JWT_SECRET}`,
      DOCKER.restImage]);
  } else {
    schema();
  }
  for (let tries = 0; ; tries++) {
    const ok = await fetch(`http://127.0.0.1:${PORTS.rest}/`).then((r) => r.status < 500).catch(() => false);
    if (ok) return;
    if (tries > 100) throw new Error('PostgREST startet nicht');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Dieselbe Datei, die auch im echten Projekt eingespielt wird. Mehrfach ausführbar. */
export function schema() { sql(readFileSync('supabase/setup.sql', 'utf8')); }

export function down() {
  quiet(['rm', '-f', DOCKER.rest, DOCKER.db]);
  quiet(['network', 'rm', DOCKER.network]);
}
