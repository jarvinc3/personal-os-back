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
});
