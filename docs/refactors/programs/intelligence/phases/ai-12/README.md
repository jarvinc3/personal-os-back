# AI-12 — Proactive Intelligence

**Issue:** [back #215](https://github.com/jarvinc3/personal-os-back/issues/215)
**Estado:** cerrada; entregada en `0.100.1` (#215).

## Objetivo

Usar señales y contexto para decidir si corresponde no actuar, sugerir algo o proponer una acción, sin convertir cada evento en una llamada a un modelo o en un mensaje de chat.

## Comportamiento entregado

Correlaciona señales enrutadas, aplica relevancia determinista y policy antes de cualquier razonamiento opcional, y devuelve un resultado seguro: ninguna acción, una sugerencia o una acción gobernada por AI-10. El detalle vigente está en [ayuda proactiva](../../../../../modules/intelligence/capabilities/proactive.md).

## Gate

La ayuda proactiva no dispara inferencia para cada evento, respeta aislamiento y policy, y no envía mensajes o mutaciones sin autorización explícita.
