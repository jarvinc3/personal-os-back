import type { CursorQueryDto } from '@personal-os/core';
import type { LogoRow, LogoService } from '@personal-os/logos';
import { DELETION_ENTITY, DELETION_MODEL } from '../domain/deletion-snapshot';
import type { DeletionJournalRepository } from '../infrastructure/deletion-journal.repository';
import type { RecycleBinRepository } from '../infrastructure/recycle-bin.repository';
import { RecycleBinService } from './recycle-bin.service';

function logoServiceMock(): LogoService {
  return {
    resolveUrl: (row?: LogoRow | null) =>
      row?.customLogoPath ?? row?.logoPath ?? row?.logoUrl ?? null,
  } as unknown as LogoService;
}

function deletionEntry(
  entityType: string,
  entityId: string,
  snapshot: { rows: { model: string; values: Record<string, unknown> }[] },
) {
  return {
    entityType,
    entityId,
    snapshot,
    sizeBytes: 10,
    deletedAt: new Date('2026-10-12T10:00:00.000Z'),
  };
}

describe('RecycleBinService', () => {
  const listArchivedInstitutions = jest.fn();
  const listArchivedAccounts = jest.fn();
  const listArchivedCards = jest.fn();
  const listArchivedLoans = jest.fn();
  const listInstitutionLogos = jest.fn();
  const listPendingPage = jest.fn();
  const listPendingFor = jest.fn();

  const repo = {
    listArchivedInstitutions,
    listArchivedAccounts,
    listArchivedCards,
    listArchivedLoans,
    listInstitutionLogos,
  } as unknown as RecycleBinRepository;
  const journal = {
    listPendingPage,
    listPendingFor,
  } as unknown as DeletionJournalRepository;
  const service = new RecycleBinService(repo, journal, logoServiceMock());

  beforeEach(() => {
    jest.clearAllMocks();
    listArchivedAccounts.mockResolvedValue([]);
    listArchivedCards.mockResolvedValue([]);
    listArchivedLoans.mockResolvedValue([]);
    listInstitutionLogos.mockResolvedValue([]);
    listPendingPage.mockResolvedValue([]);
    listPendingFor.mockResolvedValue([]);
  });

  it('resolves the institution logo for institutions and their accounts', async () => {
    listArchivedInstitutions.mockResolvedValue([
      {
        id: 'inst-1',
        name: 'Banco X',
        logoPath: 'logos/bhd.png',
        customLogoPath: null,
        logoUrl: null,
      },
    ]);
    listArchivedAccounts.mockResolvedValue([
      {
        id: 'acc-1',
        name: 'Ahorro',
        institutionRef: {
          logoPath: 'logos/popular.png',
          customLogoPath: null,
          logoUrl: null,
        },
      },
    ]);

    const view = await service.get('user-1', {} as CursorQueryDto);

    expect(view.archived).toEqual([
      {
        type: 'institution',
        id: 'inst-1',
        label: 'Banco X',
        logoUrl: 'logos/bhd.png',
      },
      {
        type: 'account',
        id: 'acc-1',
        label: 'Ahorro',
        logoUrl: 'logos/popular.png',
      },
    ]);
  });

  it('returns a null logo when the institution has none', async () => {
    listArchivedInstitutions.mockResolvedValue([
      {
        id: 'inst-1',
        name: 'Banco X',
        logoPath: null,
        customLogoPath: null,
        logoUrl: null,
      },
    ]);

    const view = await service.get('user-1', {} as CursorQueryDto);

    expect(view.archived[0].logoUrl).toBeNull();
  });

  it('reads the institution logo from a deleted institution snapshot', async () => {
    listPendingPage.mockResolvedValue([
      deletionEntry(DELETION_ENTITY.institution, 'inst-1', {
        rows: [
          {
            model: DELETION_MODEL.institution,
            values: {
              id: 'inst-1',
              name: 'Banco X',
              logoPath: 'logos/bhd.png',
            },
          },
        ],
      }),
    ]);

    const view = await service.get('user-1', {} as CursorQueryDto);

    expect(view.items).toEqual([
      {
        type: 'institution',
        id: 'inst-1',
        label: 'Banco X',
        logoUrl: 'logos/bhd.png',
        deletedAt: '2026-10-12T10:00:00.000Z',
        sizeBytes: 10,
      },
    ]);
  });

  it('resolves a deleted account logo from its institution', async () => {
    listPendingPage.mockResolvedValue([
      deletionEntry(DELETION_ENTITY.account, 'acc-1', {
        rows: [
          {
            model: DELETION_MODEL.account,
            values: { id: 'acc-1', name: 'Ahorro', institutionId: 'inst-1' },
          },
        ],
      }),
    ]);
    listInstitutionLogos.mockResolvedValue([
      {
        id: 'inst-1',
        logoPath: 'logos/popular.png',
        customLogoPath: null,
        logoUrl: null,
      },
    ]);

    const view = await service.get('user-1', {} as CursorQueryDto);

    expect(listInstitutionLogos).toHaveBeenCalledWith('user-1', ['inst-1']);
    expect(view.items[0].logoUrl).toBe('logos/popular.png');
  });

  it('answer the pending deletions of a page in one read', async () => {
    listPendingFor.mockResolvedValue([
      {
        entityType: 'account',
        entityId: 'account-1',
        sizeBytes: 120,
        deletedAt: new Date('2026-12-08T12:00:00.000Z'),
      },
      {
        entityType: 'account',
        entityId: 'account-1',
        sizeBytes: 120,
        deletedAt: new Date('2026-12-08T12:00:00.000Z'),
      },
    ]);

    const pending = await service.pendingDeletions('user-1', [
      { kind: 'account', id: 'account-1' },
    ]);

    expect(pending.get('account:account-1')).toEqual({
      type: 'account',
      id: 'account-1',
      deletedAt: '2026-12-08T12:00:00.000Z',
      sizeBytes: 120,
    });
    expect(pending.size).toBe(1);
  });

  it('leaves the page without pending deletions when nothing is in the trash', async () => {
    const pending = await service.pendingDeletions('user-1', [
      { kind: 'transaction', id: 'transaction-1' },
    ]);

    expect(pending.size).toBe(0);
  });
});
