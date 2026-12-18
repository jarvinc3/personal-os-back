# Intelligence — overview

## Propósito

Kernel de proveedores de IA, inferencias estructuradas y runtime de conversación con el agente. Intelligence posee la fuente de correo (Gmail por OAuth), la clasificación, la evidencia verificable, el conocimiento, las señales, las acciones del agente y la ayuda proactiva.

## Alcance

- Multi-provider: Groq y OpenRouter con un proveedor principal y uno de respaldo por tarea. Un proveedor que responde 429 o 402 queda en enfriamiento; si el principal falla, está en enfriamiento, no tiene cupo de ritmo o no tiene clave, la llamada pasa al otro. No hay round robin: la misma tarea no alterna mientras el principal responde. Si todos están en enfriamiento, la inferencia falla sin llamarlos y la telemetría lo registra como `PROVIDER_COOLDOWN`.
- Inferencia estructurada validada por quien consume el resultado.
- Telemetría de inferencia minimizada y retenida 90 días.
- Runtime de conversación con historial, resumen privado por usuario y streaming SSE con idempotencia por `clientMessageId`.
- Bucle de capacidades `READ` y `WRITE` con política de acciones obligatoria para mutaciones y confirmación de las irreversibles.
- Capacidades registradas de Finance, Users, Notifications e Intelligence; el runtime no importa implementaciones de dominio.
- Gmail: conexión OAuth de solo lectura, sync con cursor, clasificación y cola de revisión humana ([email-intelligence.md](capabilities/email-intelligence.md)).
- Evidencia, dataset, knowledge, señales, memorias, sugerencias por vista y ayuda proactiva (AI-12).
- Política común AI-10 con auditoría, vista previa, deshacer y retención ([actions.md](capabilities/actions.md), [retention.md](capabilities/retention.md)).
- Exportación y borrado de conversaciones y datos de IA en el ciclo de datos del usuario.

## Fuera de alcance

- Implementar reglas de negocio de los dominios: cada módulo publica y ejecuta sus capacidades.
- La interfaz de este cliente: el overlay de chat y las pantallas de Inteligencia viven en `personal-os-web`.
- Proveedores externos distintos de Groq y OpenRouter, o modelos locales.

## Arquitectura

```text
inference/       # proveedores, gateway de inferencia y telemetría
capabilities/    # registro genérico AI-8 y alcance de herramientas
conversations/   # store, contexto, orquestador y API AI-9
suggestions/     # sugerencias del agente por vista y descarte (#358)
proactive/       # ayuda proactiva por señal, relevancia y límites (AI-12)
actions/         # política y ejecución de acciones AI-10
email/           # Gmail, consentimiento, sync, clasificación y propuestas
evidence/        # dataset, runs y revisión humana
knowledge/       # proyección, privacidad y lápidas
memories/        # memorias confirmadas y propuestas del agente
signals/         # señales y evidencia durable
roles/           # roles de IA
consent/         # consentimiento de contribución
evaluation/      # conjunto de evaluación del agente
shared/          # tipos y utilidades internas
providers/       # clientes Groq y OpenRouter
```

El runtime de Intelligence no importa facades de dominio. Finance publica su proveedor de capacidades desde `@personal-os/finance` y la API compone los proveedores.

**Barrel:** `AiModule`, `AiCoreModule`, `AiService`, `AI_DATA_BRANCHES`.
