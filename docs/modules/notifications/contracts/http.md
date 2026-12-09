# Notifications — HTTP

Auth: JWT. Envelope `{ data, meta }`.

| Método | Path                                    | Notas                                                                                                                                                                                                                  |
| ------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/notifications`                    | Query `cursor`, `limit`, `channel` (`IN_APP`\|`PUSH`\|`EMAIL`, default IN_APP), `unreadOnly`. Shape `{ items, nextCursor, hasMore }`. Si `channels.inApp=false`, lista IN_APP vacía                                    |
| GET    | `/api/notifications/unread-count`       | `{ count }` canal IN_APP                                                                                                                                                                                               |
| PATCH  | `/api/notifications/read-all`           | `{ updated }`                                                                                                                                                                                                          |
| PATCH  | `/api/notifications/:id/read`           | Ownership                                                                                                                                                                                                              |
| POST   | `/api/notifications`                    | Crea para el usuario autenticado (no `userId` en body)                                                                                                                                                                 |
| POST   | `/api/notifications/push-tokens`        | `{ platform, token }`. Idempotente para el dueño. Token activo de otra cuenta: `409` `details.code=PUSH_TOKEN_IN_USE` sin escribir. Token inactivo de otra cuenta (lo liberó al cerrar sesión): se reasigna y reactiva |
| DELETE | `/api/notifications/push-tokens/:token` | Desactiva el token; `:token` URL-encoded. `PATCH /push-tokens/:token/deactivate` queda como alias deprecado                                                                                                            |

`POST /notifications` aplica policy (`channels`, quiet hours, `data.moduleSlug` + `notificationKey`).
