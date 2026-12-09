/**
 * Modelo con el que arranca cada tarea de IA mientras el dueño no configure
 * otro. Todas las tareas usan este par por defecto, así que desplegar el
 * cambio de modelos por tarea no altera el comportamiento ni el gasto. El
 * round robin elige el proveedor; la tarea elige el modelo dentro de él.
 */
export const DEFAULT_AI_MODEL = {
  groq: 'qwen/qwen3.8-27b',
  openRouter: 'deepseek/deepseek-v4-flash',
} as const;
