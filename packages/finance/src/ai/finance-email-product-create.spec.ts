import { ConflictException, NotFoundException } from '@nestjs/common';
import type {
  EmailProductProposalDraft,
  EmailProductProposalDraftSourcePort,
} from '@personal-os/contracts';
import { FinanceEmailProductAiCapabilities } from './finance-email-product-create';

const CONTEXT = {
  userId: 'user-1',
  invocationId: 'invocation-1',
  correlationId: 'conversation-1',
};

const PROPOSAL_ID = '7d7d7d7d-7d7d-4d7d-8d7d-7d7d7d7d7d7d';

function draft(): EmailProductProposalDraft {
  return {
    productType: 'ACCOUNT',
    name: 'Cuenta BHD ****0016',
    lastFour: '0016',
    currency: 'DOP',
    accountType: 'SAVINGS',
    cardType: null,
    network: null,
    accountId: null,
    institution: {
      name: 'BHD',
      type: 'bank',
      domain: 'bhd.com.do',
      country: 'DO',
    },
    accountNumberCiphertext: null,
    accountNumberHash: null,
  };
}

function makeProvider() {
  const catalog = {
    createOrReuse: jest.fn().mockResolvedValue({
      productId: 'account-1',
      duplicate: false,
    }),
  };
  const source: jest.Mocked<EmailProductProposalDraftSourcePort> = {
    readDraft: jest.fn().mockResolvedValue(draft()),
  };
  const provider = new FinanceEmailProductAiCapabilities(
    catalog as never,
    source,
  );
  const definition = provider.describe()[0];
  if (!definition) {
    throw new Error('Finanzas no declara el paso de producto');
  }
  return { provider, catalog, source, definition };
}

describe('FinanceEmailProductAiCapabilities', () => {
  it('declara una escritura irreversible con confirmación obligatoria', () => {
    const { provider, definition } = makeProvider();

    expect(definition).toMatchObject({
      id: 'finance_email_product_create',
      moduleSlug: 'finance',
      effect: 'WRITE',
      reversibility: 'IRREVERSIBLE',
      confirmation: 'ALWAYS',
      title: 'Crear el producto de una propuesta de correo',
    });
    expect(definition.undo).toBeUndefined();
    expect(typeof definition.preview).toBe('function');
    expect(provider.isAvailable(CONTEXT)).toBe(true);
  });

  it('muestra el producto y la institución con el aviso de irreversible', async () => {
    const { definition } = makeProvider();

    const preview = await definition.preview?.(CONTEXT, {
      proposalId: PROPOSAL_ID,
    });

    expect(preview).toMatchObject({
      summary: 'Se crea la cuenta Cuenta BHD ****0016 en BHD',
      total: 1,
    });
    expect(preview?.examples).toEqual([
      { label: 'Cuenta BHD ****0016', detail: 'Cuenta en BHD · ****0016' },
    ]);
    expect(preview?.warnings[0]).toMatch(/^Esta acción no se puede deshacer/);
  });

  it('crea o reutiliza el producto del borrador propio', async () => {
    const { definition, catalog, source } = makeProvider();

    const output = await definition.handler?.(CONTEXT, {
      proposalId: PROPOSAL_ID,
    });

    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(source.readDraft).toHaveBeenCalledWith('user-1', PROPOSAL_ID);
    expect(catalog.createOrReuse).toHaveBeenCalledWith('user-1', draft());
    expect(output).toEqual({
      proposalId: PROPOSAL_ID,
      productId: 'account-1',
      duplicate: false,
    });
  });

  it('responde no encontrado cuando la propuesta no es del usuario', async () => {
    const { definition, source, catalog } = makeProvider();
    source.readDraft.mockResolvedValue(null);

    await expect(
      definition.handler?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).rejects.toMatchObject({ code: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND' });
    expect(catalog.createOrReuse).not.toHaveBeenCalled();
  });

  it('convierte los conflictos del catálogo en su código de dominio', async () => {
    const { definition, catalog } = makeProvider();
    catalog.createOrReuse.mockRejectedValue(
      new ConflictException('Hay varios productos compatibles'),
    );

    await expect(
      definition.handler?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).rejects.toMatchObject({ code: 'EMAIL_PRODUCT_PROPOSAL_CONFLICT' });
  });

  it('convierte un producto ausente en no encontrado', async () => {
    const { definition, catalog } = makeProvider();
    catalog.createOrReuse.mockRejectedValue(
      new NotFoundException('Producto no encontrado'),
    );

    await expect(
      definition.handler?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).rejects.toMatchObject({ code: 'EMAIL_PRODUCT_PROPOSAL_NOT_FOUND' });
  });

  it('no está disponible sin la fuente del borrador', async () => {
    const catalog = { createOrReuse: jest.fn() };
    const provider = new FinanceEmailProductAiCapabilities(
      catalog as never,
      undefined,
    );
    const definition = provider.describe()[0];

    expect(provider.isAvailable(CONTEXT)).toBe(false);
    await expect(
      definition?.handler?.(CONTEXT, { proposalId: PROPOSAL_ID }),
    ).rejects.toMatchObject({ code: 'CAPABILITY_UNAVAILABLE' });
  });

  it('rechaza argumentos que no declara', () => {
    const { definition } = makeProvider();

    expect(() =>
      definition.validateInput({ proposalId: PROPOSAL_ID, extra: true }),
    ).toThrow();
  });
});
