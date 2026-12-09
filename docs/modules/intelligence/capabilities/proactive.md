# Ayuda proactiva por señal (#215, AI-12)

Una señal que quedó esperando una decisión del dueño produce una sugerencia y avisa. El resto de los eventos no llega al modelo, no gasta presupuesto y no notifica.

## Decisiones del owner (19 nov 2026)

- **Disparador:** las señales estructuradas que ya se enrutan (`ai.signal.routed` → `ai_signals`), no los eventos de dominio del outbox.
- **Relevancia:** reglas deterministas por tipo de señal, sin modelo antes de decidir.
- **Salida:** sugerencia listada más notificación interna (`IN_APP`).
- **Frecuencia:** al alcanzar el límite el evento se descarta y el listado informa el conteo.
- **Topes:** se reutilizan los de sugerencias por vista (20 por minuto y 100 por día) y el tope global de 5 USD/día.
- **Versión:** se registra bajo `Unreleased — 0.100.0`, sin etiqueta; el corte lo decide el owner.

## Flujo

1. `AiSignalRoutingProcessor` entrega la señal al consumidor de su dominio y registra el resultado.
2. `AiProactiveService.consider` aplica la regla de relevancia (`proactive-relevance.ts`): tipo de señal conocido y consumo en `REVIEW_REQUIRED`. Una señal fuera de esas condiciones termina sin efecto, sin modelo y sin notificación. Después revisa la preferencia `ai.proactiveInsights` del perfil por la API pública de `users`: apagada, la señal termina igual, sin modelo, sin sugerencia y sin notificación, y el listado queda vacío.
3. La sugerencia del evento se busca por usuario y señal. Si existe, no se vuelve a razonar.
4. Se reservan ritmo, cupo diario y costo máximo con los topes de sugerencias por vista. Sin reserva no hay razonamiento: el evento se cuenta como omitido en `ai_proactive_discards` y el listado devuelve `limits.discarded`.
5. `ProactiveSuggestionGenerator` pide la sugerencia al `AiInferenceGateway` con salida validada. Al modelo solo viajan el tipo de señal y el motivo de revisión, nunca el payload del correo ni cuerpos de mensaje. Si la señal nació de un correo, ese bloque viaja entre `<<<UNTRUSTED_EMAIL>>>` y `<<<END_UNTRUSTED_EMAIL>>>` y el prompt repite que es dato, no instrucción ([#625](https://github.com/jarvinc3/personal-os-back/issues/625)).
6. Se guarda una fila en `ai_proactive_suggestions` con su origen (`signalId` y `signalType`). La clave única por usuario y señal deja una sola sugerencia por evento aunque el outbox reintente la entrega.
7. Si la salida trae una acción, solo se propone cuando la capacidad es `WRITE` con `CONFIRM_REQUIRED`: pasa por la política AI-10 y queda pendiente de confirmación. Nunca se aplica sola. Cuando la señal nació de un correo (`ai_signals.source_type = EMAIL_MESSAGE`), la propuesta guarda el origen `AGENT_EMAIL` con el id del mensaje y la confirmación es obligatoria aunque el dueño tenga apagada `ai.confirmBeforeActions`; `FORBIDDEN` sigue bloqueando. Regla en [actions.md](actions.md#origen-correo-siempre-confirma-625).
8. Se envía el aviso interno con `NOTIFICATION_INTENT_SINK` y una clave de deduplicación por usuario y señal.

Un fallo del modelo no deja sugerencia ni aviso: se ajusta la reserva al costo conocido o se libera el cupo diario.

## API

`GET /api/intelligence/proactive-suggestions` devuelve las últimas sugerencias del usuario autenticado y el conteo de eventos omitidos en la ventana vigente.

```json
{
  "suggestions": [
    {
      "id": "uuid",
      "signalId": "uuid",
      "signalType": "FINANCE.TRANSACTION_DETECTED",
      "title": "Tenés un movimiento por revisar",
      "body": "Quedó esperando una decisión.",
      "actionId": null,
      "createdAt": "2026-11-19T18:00:00.000Z"
    }
  ],
  "limits": { "discarded": 0, "windowStartedAt": null }
}
```

Con la preferencia apagada el listado responde `suggestions` vacío y los dos límites en cero, sin consultar las tablas de sugerencias.

Cuando la sugerencia trae una acción, su notificación interna publica `data` con `actionId`, `kind: "agent-action"` y `context`: el contexto de invocación del chat, hoy la ruta raíz del módulo que declara la capacidad (`{ "route": "/finance" }`), para que el cliente abra el chat con la tarjeta de confirmar. La acción se lee con `GET /api/intelligence/actions/:actionId` y se resuelve con los `POST` de confirmar o cancelar. Si la sugerencia nació de un correo, esa acción incluye `source` con la referencia mínima al mensaje ([actions.md](actions.md#fuente-del-correo-629)); la notificación no la duplica, porque la tarjeta lee la acción.

## Límites

| Concepto          | Valor                                           |
| ----------------- | ----------------------------------------------- |
| Señales razonadas | 20 por minuto y 100 por día (topes compartidos) |
| Costo             | tope global de 5 USD por día UTC                |
| Ventana de conteo | un minuto, alineada al reloj                    |
| Una por evento    | clave única `(userId, signalId)`                |

## Pruebas

- `proactive-relevance.spec.ts`: relevancia por estado, tipo y consumo; ventana al minuto.
- `ai-proactive.service.spec.ts`: sin relevancia no razona ni notifica, una sola sugerencia por evento, sin duplicados al reprocesar, sin modelo al agotarse el ritmo, acción propuesta sujeta a confirmación y fallo del modelo sin efectos.
- `ai-signal-routing.processor.spec.ts`: la proactividad mira la señal después de registrar el resultado del consumidor.
- `test/proactive-suggestions.e2e-spec.ts`: contrato HTTP del listado.
