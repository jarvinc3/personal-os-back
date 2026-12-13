import { TIMEOUT_MS_KEY } from '@personal-os/core';
import { AccountsController } from '../../catalog/presentation/accounts.controller';
import { CardsController } from '../../catalog/presentation/cards.controller';
import { CategoriesController } from '../../catalog/presentation/categories.controller';
import { InstitutionsController } from '../../catalog/presentation/institutions.controller';
import { MerchantsController } from '../../merchants/presentation/merchants.controller';
import { TransactionsController } from '../../ledger/presentation/transactions.controller';
import { TransfersController } from '../../ledger/presentation/transfers.controller';
import { CASCADE_TIMEOUT_MS, MOVEMENT_TIMEOUT_MS } from './cascade-timeout';

type ControllerClass = { readonly name: string; readonly prototype: object };

type Route = {
  label: string;
  controller: ControllerClass;
  method: string;
};

/** Rutas que guardan el snapshot de un producto entero y revierten su ledger. */
const CASCADE_ROUTES: readonly Route[] = [
  {
    label: 'DELETE /api/finance/institutions/:id',
    controller: InstitutionsController,
    method: 'remove',
  },
  {
    label: 'POST /api/finance/institutions/:id/restore',
    controller: InstitutionsController,
    method: 'restore',
  },
  {
    label: 'DELETE /api/finance/accounts/:id',
    controller: AccountsController,
    method: 'remove',
  },
  {
    label: 'POST /api/finance/accounts/:id/restore',
    controller: AccountsController,
    method: 'restore',
  },
  {
    label: 'DELETE /api/finance/cards/:id',
    controller: CardsController,
    method: 'remove',
  },
  {
    label: 'POST /api/finance/cards/:id/restore',
    controller: CardsController,
    method: 'restore',
  },
  {
    label: 'DELETE /api/finance/categories/:id',
    controller: CategoriesController,
    method: 'remove',
  },
  {
    label: 'POST /api/finance/categories/:id/restore',
    controller: CategoriesController,
    method: 'restore',
  },
  {
    label: 'DELETE /api/finance/merchants/:id',
    controller: MerchantsController,
    method: 'remove',
  },
  {
    label: 'POST /api/finance/merchants/:id/restore',
    controller: MerchantsController,
    method: 'restore',
  },
  {
    label: 'POST /api/finance/merchants/:id/merge',
    controller: MerchantsController,
    method: 'merge',
  },
];

/** Rutas de una o dos filas del ledger: más margen que el global, menos que una cascada. */
const MOVEMENT_ROUTES: readonly Route[] = [
  {
    label: 'DELETE /api/finance/transactions/:id',
    controller: TransactionsController,
    method: 'remove',
  },
  {
    label: 'POST /api/finance/transactions/:id/restore',
    controller: TransactionsController,
    method: 'restore',
  },
  {
    label: 'POST /api/finance/transactions/:id/merge',
    controller: TransactionsController,
    method: 'merge',
  },
  {
    label: 'DELETE /api/finance/transfers/:id',
    controller: TransfersController,
    method: 'remove',
  },
];

/** Consultas y ediciones de una fila: conservan el tope global de 5 s. */
const LIGHT_ROUTES: readonly Route[] = [
  {
    label: 'GET /api/finance/institutions',
    controller: InstitutionsController,
    method: 'list',
  },
  {
    label: 'PATCH /api/finance/accounts/:id',
    controller: AccountsController,
    method: 'update',
  },
  {
    label: 'PATCH /api/finance/transactions/:id',
    controller: TransactionsController,
    method: 'update',
  },
];

function timeoutFor({ controller, method }: Route): number | undefined {
  const handler: unknown = Object.getOwnPropertyDescriptor(
    controller.prototype,
    method,
  )?.value;
  return typeof handler === 'function'
    ? Reflect.getMetadata(TIMEOUT_MS_KEY, handler)
    : undefined;
}

describe('margen de las rutas con cascada de Finanzas', () => {
  it.each(CASCADE_ROUTES)('$label declara el margen de la cascada', (route) => {
    expect(timeoutFor(route)).toBe(CASCADE_TIMEOUT_MS);
  });

  it.each(MOVEMENT_ROUTES)(
    '$label declara el margen de un movimiento',
    (route) => {
      expect(timeoutFor(route)).toBe(MOVEMENT_TIMEOUT_MS);
    },
  );

  it.each(LIGHT_ROUTES)('$label conserva el tope global', (route) => {
    expect(timeoutFor(route)).toBeUndefined();
  });
});
