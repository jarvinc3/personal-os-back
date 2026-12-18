// Minimal PDF writer used to build synthetic bank-statement fixtures.
// Text-only, Helvetica/WinAnsi, one or more pages per statement.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const LINES_PER_PAGE = 11;

function escapeText(value) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function isPageList(input) {
  return Array.isArray(input[0]);
}

function writePdf(objects) {
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (const offset of offsets) {
    pdf += `${offset.toString().padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

function singlePagePdf(lines) {
  const content = [
    'BT',
    '/F1 9 Tf',
    '14 TL',
    '40 750 Td',
    ...lines.map((line) => `(${escapeText(line)}) Tj T*`),
    'ET',
  ].join('\n');
  const contentLength = Buffer.byteLength(content, 'latin1');
  return writePdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${contentLength} >>\nstream\n${content}\nendstream`,
  ]);
}

function contentStream(lines) {
  const content = [
    'BT',
    '/F1 9 Tf',
    `${LINES_PER_PAGE} TL`,
    '40 760 Td',
    ...lines.map((line) => `(${escapeText(line)}) Tj T*`),
    'ET',
  ].join('\n');
  return { content, length: Buffer.byteLength(content, 'latin1') };
}

function multiPagePdf(pages) {
  const pageObjects = pages.map((_, index) => 5 + index * 2);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageObjects.map((number) => `${number} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  pages.forEach((lines, index) => {
    const { content, length } = contentStream(lines);
    const contentObject = 4 + index * 2;
    objects.push(`<< /Length ${length} >>\nstream\n${content}\nendstream`);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObject} 0 R >>`,
    );
  });
  return writePdf(objects);
}

export function buildPdf(input) {
  return isPageList(input) ? multiPagePdf(input) : singlePagePdf(input);
}

const BHD_FOOTER = (page, total) => [
  'Banco BHD S.A. | Av. Ejemplo No. 100, Santo Domingo, Rep. Dom. | Tel.: 809-000-0000',
  `bhd.com.do | RNC: 1-01-00000-1 | Página ${page} de ${total}`,
];

const BHD_SAVINGS = [
  'Banco BHD - Estado de cuenta de Ahorros',
  'Cuenta: 000-1234567-3447   Moneda: DOP',
  'Periodo: 01/09/2026 al 30/09/2026',
  'Balance anterior: 145,320.55',
  '',
  'Fecha       Descripcion                              Referencia        Debito       Credito',
  '02/09/2026  SUPERMERCADO NACIONAL SRL               REF-992001         4,512.30',
  '05/09/2026  PAGO NOMINA SEPTIEMBRE                  NOM-000145                    85,000.00',
  '09/09/2026  FARMACIA LOS HIDALGOS                   REF-992044         1,240.00',
  '14/09/2026  TRANSFERENCIA A ALTICE MOVIL            REF-992117         2,899.00',
  '21/09/2026  COLEGIO SANTO TOMAS                     REF-992233        18,500.00',
  '',
  'Balance al corte: 203,169.25',
];

const BHD_VISA = [
  'Banco BHD - Estado de cuenta Visa 6506',
  'Tarjeta: **** **** **** 6506   Moneda: DOP',
  'Periodo: 25/08/2026 al 24/09/2026',
  'Balance anterior: 32,450.00',
  '',
  'Fecha       Descripcion                              Referencia        Monto',
  '27/08/2026  AMAZON MARKETPLACE                       REF-778120         1,845.99',
  '30/08/2026  NETFLIX.COM                              REF-778210           649.00',
  '04/09/2026  LA SIRENA SUPERMERCADO                   REF-778455         6,320.75',
  '11/09/2026  UBER TRIP                                REF-778611           420.00',
  '18/09/2026  PAGO TARJETA BHD                         REF-778902        10,000.00',
  '',
  'Balance al corte: 31,685.74',
  'Pago minimo: 1,584.29',
  'Fecha limite de pago: 15/10/2026',
];

const BHD_CREDIT_CARD_HEADER = [
  'ESTADO DE CUENTA DE: TARJETA DE CRÉDITO BHD',
  'Tipo de tarjeta VISA CLASICA',
  'MARIA PEREZ',
  'Número de tarjeta 400000******1234',
  'usuario@example.com',
  'Límite de crédito RD$ 150,000.00 y US$ 5,000.00',
  'CALLE EJEMPLO NO. 123, SANTO DOMINGO, REPUBLICA DOMINICANA',
  'Fecha de corte 30/09/2026    Fecha límite de pago 15/10/2026',
];

const BHD_CREDIT_PAGE_1 = [
  ...BHD_CREDIT_CARD_HEADER,
  'Este es el resumen de tu corte a la fecha:',
  'PESOS DÓLARES',
  'Balance anterior 45,200.00 1,200.00',
  'Pagos y créditos 5,000.00 60.00',
  'Compras y débitos 23,600.00 120.00',
  'Balance al corte 63,800.00 1,260.00',
  'Es el monto total adeudado correspondiente a las transacciones realizadas durante el mes',
  'transcurrido, incluye los consumos y cargos. En caso de no cubrir la totalidad',
  'de este monto antes de la fecha límite de pago, se generarán cargos por mora.',
  'Este es el resumen de tu línea de crédito cuotas BHD:',
  'PESOS',
  'Crédito disponible 86,200.00',
  'Balance anterior 45,200.00',
  'Pagos 5,000.00',
  'Compras o avances del mes 23,600.00',
  'Cuota 1,218.00',
  'Balance al corte 63,800.00',
  'Es la cuota mensual de tu línea de cuotas BHD.',
  'Es el monto total a pagar del corte actual. Incluye los consumos, avances, cargos',
  'y saldos pendientes de cortes anteriores.',
  'Este es tu pago mínimo:',
  'PESOS DÓLARES',
  'Tarjeta de crédito 2,900.00 57.75',
  'Cuotas BHD 900.00 17.25',
  'Pago mínimo total 3,800.00 75.00',
  'Es el monto mínimo de pago requerido para mantener la tarjeta de crédito al día.',
  ...BHD_FOOTER(1, 3),
];

const BHD_CREDIT_PAGE_2 = [
  ...BHD_CREDIT_CARD_HEADER,
  'Fecha Fecha aplicación No. de Tarjeta Concepto Débitos Créditos',
  'TRANSACCIONES EN PESOS RD$',
  '02/09 02/09 1234 COMERCIO DE PRUEBA 12,500.00',
  '15/09 16/09 1234 SUPERMERCADO EJEMPLO 8,450.00',
  '25/09 25/09 1234 PAGO TARJETA 5,000.00',
  '30/09 30/09 1234 CARGO FINANCIAMIENTO 2,650.00',
  '** TOTAL TRANSACCIONES EN RD$ PESOS ** 23,600.00 5,000.00',
  'TRANSACCIONES EN DÓLARES US$',
  '10/09 11/09 1234 COMERCIO EXTRANJERO EJEMPLO 120.00',
  '25/09 25/09 1234 PAGO TARJETA 60.00',
  '** TOTAL TRANSACCIONES EN US$ DÓLARES ** 120.00 60.00',
  '* INFORMACION ESTRELLAS *',
  'Estrellas Gan. Del Mes 120.00',
  'Estrellas Venc. Del Mes 40.00',
  'Estrellas Canj. Mes 30.00',
  'Estrellas Disponibles 1,250.00',
  'Estrellas A Vencer 80.00',
  '** TASA FINANC RD**',
  'TASA FINANCIAMIENTO 28.50%',
  'TASA COMPRA CUOTA BHD 32.10%',
  'TASA AVANCE CUOTA BHD 35.00%',
  '** SALDOS PROMEDIOS RD**',
  'INTERESES FINANCIAMIENTO 1,920.00',
  'INTERES SI OPTA X FINAN 280.00',
  'BAL.PROM.CONS.MES ANTER 45,000.00',
  'BAL.PROM.CONS.MES ACT 62,000.00',
  '** TASA ANUAL EFECTIVA RD$**',
  'TASA ANUAL EFECTIVA 32.10%',
  '** TASA FINANC USD **',
  'TASA FINANCIAMIENTO 24.00%',
  '** SALDOS PROMEDIOS USD**',
  'INTERESES FINANCIAMIENTO 42.00',
  'INTERES SI OPTA X FINAN 6.00',
  'BAL.PROM.CONS.MES ANTER 1,200.00',
  'BAL.PROM.CONS.MES ACT 1,250.00',
  '** TASA ANUAL EFECTIVA USD$**',
  'TASA ANUAL EFECTIVA 27.50%',
  'Pago mínimo Pago total',
  'Cuotas vencidas Importe vencido Tarjeta de crédito Cuotas BHD',
  'Pago mínimo Tarjeta de crédito Cuotas BHD Pago total',
  'PESOS 0 0.00 2,900.00 900.00 3,800.00 60,610.00 3,190.00 63,800.00',
  'DÓLARES 0 0.00 57.75 17.25 75.00 1,197.00 63.00 1,260.00',
  ...BHD_FOOTER(2, 3),
];

const BHD_CREDIT_PAGE_3 = [
  '¿Quieres entender tu estado de cuenta?',
  'En este instructivo te explicamos cada sección y cargo que aparece en el estado',
  'de cuenta de tus tarjetas de crédito del Banco BHD.',
  'ESTADO DE CUENTA DE: TARJETA DE CRÉDITO BHD',
  'Tipo de tarjeta NOMBRE DE PRODUCTO',
  'NOMBRE DEL CLIENTE',
  'usuario@example.com',
  'CALLE EJEMPLO NO. 123, SANTO DOMINGO, REPUBLICA DOMINICANA',
  'Límite de crédito RD$ 150,000.00 y US$ 5,000.00',
  'Número de tarjeta 400000******1234',
  'Fecha de corte 30/09/2026    Fecha límite de pago 15/10/2026',
  'Tipo de tarjeta: identifica el producto de tu tarjeta de crédito.',
  'Número de tarjeta: últimos dígitos enmascarados de tu tarjeta.',
  'Límite de crédito: es el monto máximo aprobado para consumos o avances.',
  'Fecha de corte: es la fecha en que se cierran las transacciones del mes.',
  'Fecha límite de pago: último día para el pago mínimo, parcial o total sin cargos por mora.',
  'Balance anterior: es el monto total del corte anterior de la tarjeta.',
  'Pagos y créditos: son los pagos realizados a la tarjeta durante el mes.',
  'Compras y débitos: son los consumos, pagos de servicios o avances del mes.',
  'Balance al corte: es el monto total adeudado correspondiente a las transacciones del mes.',
  'Resumen de tu línea de crédito cuotas BHD: muestra el límite adicional de la línea de cuotas.',
  'Crédito disponible de cuotas BHD: es el monto disponible para utilizar de la línea.',
  'Pagos de cuotas BHD: es el monto total pagado a la línea durante el mes.',
  'Compras o avances del mes de cuotas BHD: consumos o avances del mes.',
  'Cuota: es la cuota mensual de tu línea de Cuotas BHD.',
  'Balance al corte de cuotas BHD: es el monto total de la línea de cuotas.',
  'Pago mínimo total: es el monto mínimo de pago requerido para mantener la tarjeta al día.',
  'Pago mínimo del corte: incluye intereses y cargos del período.',
  'Saldos promedios en RD$ y US$: es el valor base para el cálculo de intereses.',
  'Tasa anual efectiva: es la tasa de interés anual aplicada al producto.',
  ...BHD_FOOTER(3, 3),
];

const APAP_PAYMENT_SUMMARY = [
  'Moneda Saldo promedio diario capital mes anterior Intereses por financiamiento mes anterior',
  'Saldo promedio diario capital mes actual Intereses por financiamiento mes actual',
  'RD$ 45,000.00 980.00 63,000.00 1,290.00',
  'US$ 1,200.00 24.00 1,200.00 24.00',
  'CASHBACK TARJETA SIRENA APAP',
  'Cashback Sirena Cashback Plan Cashback total al corte',
  '45.00 12.00 57.00',
  '45.00 12.00 57.00',
  'CONOCE LOS CARGOS Y COMISIONES DE TU TARJETA EN EL INSTRUCTIVO DE CARGOS EN LA WEB',
  'APAP.COM.DO, SECCION TARJETAS',
  'Número de plástico Cuotas vencidas Importe vencido Pago mínimo Pago total',
  '400000XXXXXX1234 0 RD$ 0.00 RD$ 3,190.00 RD$ 63,800.00',
  '400000XXXXXX1234 0 US$ 0.00 US$ 60.00 US$ 1,200.00',
  'Avenida Ejemplo No. 100, Santo Domingo, República Dominicana',
  'servicio@example.com',
  'RNC 1-01-00000-2',
];

const APAP_CARD_HEADER = (page) => [
  'ESTADO DE CUENTA APAP PÁG. ' + page,
  'Nombre y dirección Número de plástico y tipo de tarjeta Fecha de corte',
  'MARIA PEREZ 12/28 400000XXXXXX1234 30/09/2026',
  'CALLE EJEMPLO NO. 123, SANTO DOMINGO VISA CLASICA',
  'Moneda Límite de crédito Cuotas vencidas Importe vencido Balance anterior',
  'Pago mínimo Balance al corte Interés anual TAE Pague antes de',
  'RD$ 150,000.00 0 0.00 45,200.00 3,190.00 63,800.00 28.50% 32.10% 15/10/2026',
  'US$ 5,000.00 0 0.00 1,200.00 60.00 1,200.00 24.00% 27.50% 15/10/2026',
];

const APAP_SAVINGS = [
  'ESTADO DE CUENTA DE AHORRO APAP PÁG. 1',
  'Nombre Número de Cuenta Moneda Número de Cuenta TAE Balance Disponible Fecha de Corte',
  'MARIA PEREZ ******1234 DOP DO01******************** 4.25% 126,450.75 30/09/2026',
  'PRODUCTO 1234',
  'AHORRO',
  'Fecha de transacción Fecha de entrada Número de referencia Concepto Débito Crédito',
  '02/09/2026 02/09/2026 REF-000001 PAG. A INTERESES -1,250.00',
  '30/09/2026 30/09/2026 REF-000002 INTERES CREDITO 2,345.67',
];

const APAP_CARD = [
  [
    ...APAP_CARD_HEADER(1),
    'Fecha de transacción Fecha de entrada Número de referencia Concepto Débito Crédito',
    'Pesos Dominicanos',
    '02/09/2026 02/09/2026 REF-000101 COMERCIO DE PRUEBA 12,500.00',
    '15/09/2026 16/09/2026 REF-000102 SUPERMERCADO EJEMPLO 8,450.00',
    '25/09/2026 25/09/2026 REF-000103 PAGO TARJETA 5,000.00',
    'SUBTOTAL TRANSACCIONES EN RD$ PESOS 20,950.00 5,000.00',
    'TOTAL DE TRANSACCIONES EN RD$ PESOS 20,950.00 5,000.00',
    ...APAP_PAYMENT_SUMMARY,
  ],
  [
    ...APAP_CARD_HEADER(2),
    'MÁS LÍMITE',
    'Fecha de transacción Fecha de entrada Tasa Número de referencia Detalle del Cargo Débito Crédito',
    '30/09/2026 30/09/2026 28.50% REF-000104 COMISION DE FINANCIAMIENTO 2,650.00',
    'SUBTOTAL TRANSACCIONES EN RD$ PESOS 2,650.00',
    'TOTAL DE TRANSACCIONES EN RD$ PESOS 2,650.00',
    ...APAP_PAYMENT_SUMMARY,
  ],
];

const POPULAR = [
  'Banco Popular Dominicano - Estado de cuenta',
  'Cuenta de Ahorros: ****5089   Moneda: DOP',
  'Desde 01/09/2026 hasta 30/09/2026',
  'Saldo anterior: 58,900.10',
  '',
  'Fecha       Concepto                        Documento      Debito      Credito',
  '03/09/2026  COMPRA POS JUMBO               DOC-551209      3,220.40',
  '07/09/2026  PAGO PRESTAMO PERSONAL         DOC-551244      9,800.00',
  '12/09/2026  DEPOSITO EFECTIVO SUCURSAL     DOC-551301                  6,500.00',
  '19/09/2026  PLANILLA SERVICIOS CLARO       DOC-551388      1,890.55',
  '26/09/2026  TRANSFERENCIA RECIBIDA         DOC-551420                 22,000.00',
  '',
  'Saldo al corte: 72,489.15',
];

const QIK = [
  'Qik Banco Digital - Estado de cuenta',
  'Cuenta: ****3695   Moneda: DOP',
  'Periodo 01/09/2026 - 30/09/2026',
  'Balance inicial: 12,300.00',
  '',
  'Fecha       Detalle                         Referencia        Monto',
  '05/09/2026  Pago de servicios EDESUR        QK-441200        2,150.35',
  '10/09/2026  Retiro cajero automatico        QK-441255        3,000.00',
  '15/09/2026  Transferencia recibida          QK-441301       15,000.00',
  '23/09/2026  Compra supermercado Bravo       QK-441400        4,780.90',
  '28/09/2026  Suscripcion Spotify             QK-441455          349.00',
  '',
  'Balance final: 17,019.75',
];

const QIK_FOOTER = (page, total) => [
  'Qik Banco Digital | Av. Ejemplo No. 100, Santo Domingo, Rep. Dom. | Tel.: 809-000-0000',
  `Página ${page} de ${total}`,
];

const QIK_CREDIT_HEADER = [
  'Estado de Cuenta Tarjeta de Crédito Qik',
  'MARIA PEREZ',
  'usuario@example.com',
  'Este es tu estado de cuenta de enero',
  'Tarjeta ************1234',
  'Período: 15 dic - 14 ene 2026',
  'Fecha de corte: 14 ene 2026',
  'Límite Aprobado: RD$ 150,000.00',
];

const QIK_CREDIT_SUMMARY = [
  'Fecha Límite de Pago: 05 feb 2026',
  'Balance al corte: RD$ 48,375.00',
  'Monto mínimo a pagar: RD$ 2,418.75',
  'Balance al corte anterior 32,450.00',
  'Compras y retiros: RD$ 31,250.00',
  'Pagos realizados en el mes: RD$ 15,000.00',
  'Cashback ganado: RD$ 325.00',
];

const QIK_CREDIT_COLUMNS =
  'Fecha        Entrada      Descripción                             Monto';

const QIK_CREDIT_PAGE_1 = [
  ...QIK_CREDIT_HEADER,
  ...QIK_CREDIT_SUMMARY,
  '',
  QIK_CREDIT_COLUMNS,
  '15/12/2025   16/12/2025   SUPERMERCADO EJEMPLOSANTO DOMINGODO    RD$ 4,250.00',
  '18/12/2025   19/12/2025   FARMACIA CENTRAL EJEMPLOSANTO DOMINGODO RD$ 1,875.00',
  '19/12/2025   19/12/2025   PAGO DESDE CUENTA DE AHORRO QIK       - RD$ 10,000.00',
  '22/12/2025   23/12/2025   RESTAURANTE EL EJEMPLO SANTO DOMINGODO RD$ 2,300.00',
  '24/12/2025   26/12/2025   TIENDA EJEMPLOSANTO DOMINGODO          RD$ 6,400.00',
  '                         Compra con tarjeta - Sucursal Ejemplo',
  '26/12/2025   26/12/2025   Cashback 1%                            - RD$ 125.00',
  '',
  ...QIK_FOOTER(1, 3),
];

const QIK_CREDIT_PAGE_2 = [
  QIK_CREDIT_COLUMNS,
  '02/01/2026   02/01/2026   PAGO ACH CUENTA EXTERNA                - RD$ 5,000.00',
  '04/01/2026   05/01/2026   CAFE EJEMPLO CENTROSTO DOMINGODO       RD$ 350.00',
  '04/01/2026   05/01/2026   CAFE EJEMPLO CENTROSTO DOMINGODO       RD$ 350.00',
  '07/01/2026   08/01/2026   COLEGIO EJEMPLO SANTO DOMINGODO        RD$ 8,500.00',
  '09/01/2026   09/01/2026   Cashback_qik_completivo                - RD$ 80.00',
  '10/01/2026   11/01/2026   TRANSPORTE EJEMPLO SANTO DOMINGODO     RD$ 2,750.00',
  '12/01/2026   13/01/2026   SERVICIO EJEMPLO INTERNET              RD$ 1,525.00',
  '13/01/2026   14/01/2026   LIBRERIA EJEMPLO SANTO DOMINGODO       RD$ 2,950.00',
  '14/01/2026   14/01/2026   REBATE RECOMPENSAS QIK                 - RD$ 120.00',
  '',
  'Información Adicional',
  'Cuotas vencidas: 0',
  'Balance promedio diario: RD$ 41,200.00',
  'Balance de capital promedio del mes anterior: RD$ 32,450.00',
  'Intereses por financiamiento: RD$ 0.00',
  'Tasa anual: 28.50%',
  'TAE: 32.10%',
  '',
  'Definiciones',
  'Balance al corte: es el monto total adeudado correspondiente a las transacciones del período.',
  'Fecha de corte: es la fecha en que se cierran las transacciones del mes.',
  'Fecha Límite de Pago: último día para pagar sin cargos por mora.',
  'Período: rango de fechas que cubre este estado de cuenta.',
  'Monto mínimo a pagar: es el monto mínimo requerido para mantener la tarjeta al día.',
  '',
  ...QIK_FOOTER(2, 3),
];

const QIK_CREDIT_PAGE_3 = [
  'Emitido Por: Qik Banco Digital',
  ...QIK_FOOTER(3, 3),
];

const fixtures = {
  'bhd/estado-cuenta-ahorro.pdf': BHD_SAVINGS,
  'bhd/estado-cuenta-visa-6506.pdf': BHD_VISA,
  'bhd/estado-cuenta-tarjeta-credito.pdf': [
    BHD_CREDIT_PAGE_1,
    BHD_CREDIT_PAGE_2,
    BHD_CREDIT_PAGE_3,
  ],
  'apap/estado-cuenta-ahorro.pdf': [APAP_SAVINGS],
  'apap/estado-cuenta-tarjeta.pdf': APAP_CARD,
  'popular/estado-cuenta-ahorro-5089.pdf': POPULAR,
  'qik/estado-cuenta-3695.pdf': QIK,
  'qik/estado-cuenta-tarjeta-credito.pdf': [
    QIK_CREDIT_PAGE_1,
    QIK_CREDIT_PAGE_2,
    QIK_CREDIT_PAGE_3,
  ],
};

for (const [relativePath, pages] of Object.entries(fixtures)) {
  const target = join(here, relativePath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, buildPdf(pages));
  console.log(`wrote ${relativePath}`);
}
