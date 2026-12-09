import {
  createIsolationHarness,
  expectNoAccess,
  readResourceId,
  readIds,
  type IsolationHarness,
} from './helpers/user-isolation.harness';

const NOTIFICATIONS = '/api/notifications';
const USERS = '/api/users';
const ALICE_PUSH_TOKEN = 'alice-device-token';
const ALICE_SECOND_PUSH_TOKEN = 'alice-second-device-token';
const BOB_PUSH_TOKEN = 'bob-device-token';

describe('Aislamiento entre usuarios: notificaciones y ajustes', () => {
  let isolation: IsolationHarness;
  let notificationId = '';

  beforeAll(async () => {
    isolation = await createIsolationHarness();
    const notification = await isolation.post({
      token: isolation.alice.token,
      path: NOTIFICATIONS,
      body: {
        type: 'ISOLATION_TEST',
        channel: 'IN_APP',
        title: 'Notificación de Alicia',
        body: 'Contenido de Alicia',
        data: { source: 'dev' },
      },
    });
    notificationId = readResourceId(notification);
  }, 120_000);

  afterAll(async () => {
    if (isolation) {
      await isolation.close();
    }
  }, 60_000);

  it('B no ve la notificación de A ni la puede marcar como leída', async () => {
    const listedByBob = await isolation.get({
      token: isolation.bob.token,
      path: NOTIFICATIONS,
    });
    expect(listedByBob.status).toBe(200);
    expect(readIds(listedByBob)).not.toContain(notificationId);

    const markedByBob = await isolation.patch({
      token: isolation.bob.token,
      path: `${NOTIFICATIONS}/${notificationId}/read`,
      body: {},
    });
    expectNoAccess({
      label: 'notificación',
      step: 'marcar como leída',
      response: markedByBob,
    });

    const unreadByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${NOTIFICATIONS}/unread-count`,
    });
    expect(unreadByAlice.status).toBe(200);
    expect(unreadByAlice.body).toMatchObject({ data: { count: 1 } });
  }, 60_000);

  it('B no puede desactivar el token push de A', async () => {
    const registered = await isolation.post({
      token: isolation.alice.token,
      path: `${NOTIFICATIONS}/push-tokens`,
      body: { platform: 'web', token: ALICE_PUSH_TOKEN },
    });
    expect(registered.status).toBe(201);

    const deactivatedByBob = await isolation.remove({
      token: isolation.bob.token,
      path: `${NOTIFICATIONS}/push-tokens/${ALICE_PUSH_TOKEN}`,
    });
    expect(deactivatedByBob.status).toBe(200);

    const aliceToken = await isolation.prisma.pushToken.findFirst({
      where: { token: ALICE_PUSH_TOKEN },
      select: { userId: true, isActive: true },
    });
    expect(aliceToken).toEqual({ userId: isolation.alice.id, isActive: true });
  }, 60_000);

  it('B no puede quedarse con el token push activo de A', async () => {
    const registeredByAlice = await isolation.post({
      token: isolation.alice.token,
      path: `${NOTIFICATIONS}/push-tokens`,
      body: { platform: 'web', token: ALICE_PUSH_TOKEN },
    });
    expect(registeredByAlice.status).toBe(201);

    const registeredByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${NOTIFICATIONS}/push-tokens`,
      body: { platform: 'web', token: ALICE_PUSH_TOKEN },
    });
    expect(registeredByBob.status).toBe(409);
    expect(registeredByBob.body).toMatchObject({
      details: { code: 'PUSH_TOKEN_IN_USE' },
    });

    const aliceToken = await isolation.prisma.pushToken.findFirst({
      where: { token: ALICE_PUSH_TOKEN },
      select: { userId: true, isActive: true },
    });
    expect(aliceToken).toEqual({ userId: isolation.alice.id, isActive: true });
  }, 60_000);

  it('A registra su propio token dos veces sin conflicto', async () => {
    const registered = await isolation.post({
      token: isolation.alice.token,
      path: `${NOTIFICATIONS}/push-tokens`,
      body: { platform: 'web', token: ALICE_PUSH_TOKEN },
    });
    expect(registered.status).toBe(201);

    const aliceToken = await isolation.prisma.pushToken.findFirst({
      where: { token: ALICE_PUSH_TOKEN },
      select: { userId: true, isActive: true },
    });
    expect(aliceToken).toEqual({ userId: isolation.alice.id, isActive: true });
  }, 60_000);

  it('B reclama el token que A liberó al cerrar sesión', async () => {
    const deactivatedByAlice = await isolation.remove({
      token: isolation.alice.token,
      path: `${NOTIFICATIONS}/push-tokens/${ALICE_PUSH_TOKEN}`,
    });
    expect(deactivatedByAlice.status).toBe(200);

    const registeredByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${NOTIFICATIONS}/push-tokens`,
      body: { platform: 'web', token: ALICE_PUSH_TOKEN },
    });
    expect(registeredByBob.status).toBe(201);

    const claimedToken = await isolation.prisma.pushToken.findFirst({
      where: { token: ALICE_PUSH_TOKEN },
      select: { userId: true, isActive: true },
    });
    expect(claimedToken).toEqual({ userId: isolation.bob.id, isActive: true });
  }, 60_000);

  it('el token de B se guarda en B sin tocar el otro token de A', async () => {
    const registeredByAlice = await isolation.post({
      token: isolation.alice.token,
      path: `${NOTIFICATIONS}/push-tokens`,
      body: { platform: 'ios', token: ALICE_SECOND_PUSH_TOKEN },
    });
    expect(registeredByAlice.status).toBe(201);

    const registeredByBob = await isolation.post({
      token: isolation.bob.token,
      path: `${NOTIFICATIONS}/push-tokens`,
      body: { platform: 'web', token: BOB_PUSH_TOKEN },
    });
    expect(registeredByBob.status).toBe(201);

    const tokens = await isolation.prisma.pushToken.findMany({
      where: { token: { in: [ALICE_SECOND_PUSH_TOKEN, BOB_PUSH_TOKEN] } },
      select: { token: true, userId: true },
      orderBy: { token: 'asc' },
    });
    expect(tokens).toEqual([
      { token: ALICE_SECOND_PUSH_TOKEN, userId: isolation.alice.id },
      { token: BOB_PUSH_TOKEN, userId: isolation.bob.id },
    ]);
  }, 60_000);

  it('GET /users/me responde con el perfil de quien llama', async () => {
    const readByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${USERS}/me`,
    });
    const readByBob = await isolation.get({
      token: isolation.bob.token,
      path: `${USERS}/me`,
    });
    expect(readByAlice.body).toMatchObject({
      data: { id: isolation.alice.id },
    });
    expect(readByBob.body).toMatchObject({ data: { id: isolation.bob.id } });
  }, 60_000);

  it('B no puede editar el perfil de A', async () => {
    const updatedByBob = await isolation.patch({
      token: isolation.bob.token,
      path: `${USERS}/me`,
      body: { fullName: 'Perfil de B' },
    });
    expect(updatedByBob.status).toBe(200);

    const readByAlice = await isolation.get({
      token: isolation.alice.token,
      path: `${USERS}/me`,
    });
    expect(readByAlice.body).toMatchObject({
      data: { id: isolation.alice.id, fullName: 'Isolation alice' },
    });
  }, 60_000);

  it('desactivar un módulo desde B no apaga el módulo de A', async () => {
    const disabledByBob = await isolation.patch({
      token: isolation.bob.token,
      path: `${USERS}/me/modules/ai`,
      body: { isEnabled: false },
    });
    expect(disabledByBob.status).toBe(200);

    const modules = await isolation.prisma.userModule.findMany({
      where: {
        module: { slug: 'ai' },
        userId: { in: [isolation.alice.id, isolation.bob.id] },
      },
      select: { userId: true, isEnabled: true },
    });
    expect(modules.find((row) => row.userId === isolation.alice.id)).toEqual({
      userId: isolation.alice.id,
      isEnabled: true,
    });
    expect(modules.find((row) => row.userId === isolation.bob.id)).toEqual({
      userId: isolation.bob.id,
      isEnabled: false,
    });
  }, 60_000);

  it('las ramas de datos de B solo cuentan lo de B', async () => {
    const readByBob = await isolation.get({
      token: isolation.bob.token,
      path: `${USERS}/me/data/branches`,
    });
    expect(readByBob.status).toBe(200);
    expect(JSON.stringify(readByBob.body)).not.toContain(isolation.alice.id);
  }, 60_000);
});
