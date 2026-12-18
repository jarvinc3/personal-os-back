# Estados de cuenta PDF sintéticos

PDF de texto generados por `build-fixtures.mjs` para probar la extracción de estados de cuenta sin usar documentos reales. En todos los archivos la titular, las cuentas, las tarjetas, las referencias, los montos, las direcciones y los correos son ficticios y consistentes entre sí (`MARIA PEREZ`, `usuario@example.com`, cuentas y tarjetas enmascaradas terminadas en `1234`, referencias `REF-0000xx`, montos redondeados).

| Archivo                                 | Páginas | Banco   | Producto           | Qué cubre                                                                                                                                                                                 |
| --------------------------------------- | ------- | ------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apap/estado-cuenta-ahorro.pdf`         | 1       | APAP    | Cuenta de ahorro   | Encabezado con cuentas enmascaradas, `Balance Disponible`, `Fecha de Corte` y movimientos de débito/crédito.                                                                              |
| `apap/estado-cuenta-tarjeta.pdf`        | 2       | APAP    | Tarjeta de crédito | Resumen en RD$ y US$, transacciones, sección `MÁS LÍMITE` y resumen de pago mínimo/total.                                                                                                 |
| `bhd/estado-cuenta-tarjeta-credito.pdf` | 3       | BHD     | Tarjeta de crédito | Resumen del corte, línea de cuotas, transacciones en pesos y dólares, información de tasas y página de ayuda.                                                                             |
| `bhd/estado-cuenta-ahorro.pdf`          | 1       | BHD     | Cuenta de ahorro   | Fixture breve anterior de cuenta de ahorro.                                                                                                                                               |
| `bhd/estado-cuenta-visa-6506.pdf`       | 1       | BHD     | Tarjeta de crédito | Fixture breve anterior de tarjeta Visa.                                                                                                                                                   |
| `popular/estado-cuenta-ahorro-5089.pdf` | 1       | Popular | Cuenta de ahorro   | Fixture breve de cuenta de ahorro.                                                                                                                                                        |
| `qik/estado-cuenta-3695.pdf`            | 1       | Qik     | Cuenta de ahorro   | Fixture breve de cuenta de ahorro.                                                                                                                                                        |
| `qik/estado-cuenta-tarjeta-credito.pdf` | 3       | Qik     | Tarjeta de crédito | Período con cruce de año (`15 dic - 14 ene 2026`), resumen, créditos con `- RD$`, filas duplicadas, continuación en la página 2, `Información Adicional`, `Definiciones` y `Emitido Por`. |

Para regenerarlos desde la raíz del repositorio:

```bash
node packages/finance/test/fixtures/bank-statements/build-fixtures.mjs
```

Los archivos nuevos se leen con `PdfjsStatementTextExtractor` en `packages/finance/src/statements/infrastructure/bank-statement-pdf-fixtures.spec.ts`.
