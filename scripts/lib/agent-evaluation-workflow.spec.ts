import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const WORKFLOW_PATH = join(
  __dirname,
  '..',
  '..',
  '.github',
  'workflows',
  'ai-evaluation.yml',
);
const ROOT_PACKAGE_PATH = join(__dirname, '..', '..', 'package.json');
const PNPM_BUILTIN_COMMANDS = new Set([
  'install',
  'exec',
  'run',
  'dlx',
  'add',
  'remove',
  'update',
]);

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((entry) => typeof entry === 'string')
  );
}

function readRootScripts(): Readonly<Record<string, string>> {
  const manifest: unknown = JSON.parse(readFileSync(ROOT_PACKAGE_PATH, 'utf8'));
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('scripts' in manifest) ||
    !isStringRecord(manifest.scripts)
  ) {
    throw new Error('El package.json raíz no define scripts válidos');
  }
  return manifest.scripts;
}

/**
 * El criterio del issue #632 es explícito: la evaluación no corre en cada PR ni
 * bloquea el CI. Esta prueba lo verifica sobre el propio archivo del workflow,
 * porque una línea de más en un `on:` lo activaría sin que nadie lo note.
 */
describe('Workflow de la evaluación nocturna (#632)', () => {
  const workflow = readFileSync(WORKFLOW_PATH, 'utf8');

  it('no se dispara en pull_request ni en push', () => {
    expect(workflow).not.toMatch(/^\s+pull_request:/m);
    expect(workflow).not.toMatch(/^\s+push:/m);
  });

  it('corre por horario y a mano', () => {
    expect(workflow).toMatch(/^\s+schedule:/m);
    expect(workflow).toMatch(/^\s+- cron: '/m);
    expect(workflow).toMatch(/^\s+workflow_dispatch:/m);
  });

  it('guarda el informe para comparar ejecuciones', () => {
    expect(workflow).toContain('upload-artifact');
    expect(workflow).toContain('reports/ai-evaluation/');
  });

  it('corre el conjunto y no toca la base de datos', () => {
    expect(workflow).toContain('pnpm ai:eval');
    expect(workflow).not.toMatch(/DATABASE_URL/);
  });

  it('solo invoca scripts definidos en el package.json raíz', () => {
    const scripts = readRootScripts();
    const invokedScripts = [...workflow.matchAll(/\bpnpm\s+([a-z][\w:-]*)/g)]
      .map((match) => match[1])
      .filter((command) => !PNPM_BUILTIN_COMMANDS.has(command));

    expect(invokedScripts.length).toBeGreaterThan(0);
    expect(invokedScripts.filter((command) => !(command in scripts))).toEqual(
      [],
    );
  });

  it('define ai:eval con el evaluador del agente', () => {
    const scripts = readRootScripts();

    expect(scripts['ai:eval']).toBe(
      'ts-node -r tsconfig-paths/register scripts/ai/evaluate-agent.ts',
    );
  });
});
