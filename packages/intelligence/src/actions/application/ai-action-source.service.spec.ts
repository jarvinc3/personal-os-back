import type { AiAction as StoredAiAction } from '@personal-os/database';
import type { AiActionSourceRepository } from '../infrastructure/ai-action-source.repository';
import { AiActionSourceService } from './ai-action-source.service';

function action(id: string): StoredAiAction {
  return { id } as unknown as StoredAiAction;
}

function setup(
  configValues: { publicWebUrl?: string; corsOrigin?: string } = {},
) {
  const resolveForActions = jest.fn();
  const config = {
    get: jest.fn((key: string) =>
      key === 'PUBLIC_WEB_URL'
        ? configValues.publicWebUrl
        : (configValues.corsOrigin ?? 'https://cors.test'),
    ),
  };
  const service = new AiActionSourceService(
    { resolveForActions } as unknown as AiActionSourceRepository,
    config as never,
  );
  return { service, resolveForActions };
}

describe('AiActionSourceService', () => {
  const receivedAt = new Date('2026-11-02T09:00:00.000Z');
  const message = {
    id: 'email-1',
    subject: 'Cargo en tu tarjeta',
    fromAddress: 'alertas@banco.test',
    receivedAt,
  };

  it('arma la fuente, la deja vacía si el correo no está y null si no es de correo', async () => {
    const { service, resolveForActions } = setup({
      publicWebUrl: 'https://web.test/',
    });
    const actions = [
      action('action-1'),
      action('action-2'),
      action('action-3'),
    ];
    resolveForActions.mockResolvedValue(
      new Map([
        ['action-1', { availability: 'available', message }],
        ['action-2', { availability: 'unavailable' }],
      ]),
    );

    const sources = await service.forActions('user-1', actions);

    expect(sources.get('action-1')).toEqual({
      subject: 'Cargo en tu tarjeta',
      sender: 'alertas@banco.test',
      receivedAt,
      link: 'https://web.test/intelligence?sheet=intelligence-message&sheetId=email-1',
    });
    expect(sources.get('action-2')).toEqual({
      subject: null,
      sender: null,
      receivedAt: null,
      link: null,
    });
    expect(sources.get('action-3')).toBeNull();
    expect(resolveForActions).toHaveBeenCalledWith('user-1', actions);
  });

  it('usa el primer CORS cuando falta PUBLIC_WEB_URL', async () => {
    const { service, resolveForActions } = setup({
      corsOrigin: 'https://cors.test,https://otro.test',
    });
    resolveForActions.mockResolvedValue(
      new Map([['action-1', { availability: 'available', message }]]),
    );

    const sources = await service.forActions('user-1', [action('action-1')]);

    expect(sources.get('action-1')?.link).toBe(
      'https://cors.test/intelligence?sheet=intelligence-message&sheetId=email-1',
    );
  });
});
