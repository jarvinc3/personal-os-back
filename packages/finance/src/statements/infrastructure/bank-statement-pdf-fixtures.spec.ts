import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { StatementPdfModule } from '../application/ports/statement-pdf.port';
import { PdfjsStatementTextExtractor } from './pdfjs-statement-text.extractor';

const FIXTURES_DIRECTORY = resolve(
  __dirname,
  '../../../test/fixtures/bank-statements',
);
const PDFJS_MODULE_PATH = createRequire(__filename).resolve(
  'pdfjs-dist/legacy/build/pdf.mjs',
);

// pdf.js is ESM and Jest's VM blocks dynamic import, so the real library runs
// in a Node child process and returns the positioned text items.
const PDFJS_EXTRACTION_SCRIPT = `
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const pdfjs = await import(pathToFileURL(process.env.PDFJS_MODULE_PATH).href);
const data = new Uint8Array(readFileSync(0));
const task = pdfjs.getDocument({ data, useSystemFonts: true });
const document = await task.promise;
const pages = [];
for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
  const page = await document.getPage(pageNumber);
  const content = await page.getTextContent();
  pages.push(
    content.items.map((item) => ({
      str: item.str,
      transform: item.transform,
    })),
  );
  page.cleanup();
}
await task.destroy();
process.stdout.write(JSON.stringify(pages));
`;

type ExtractedTextItem = { str: string; transform: number[] };

function isExtractedTextItem(value: unknown): value is ExtractedTextItem {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return (
    'str' in value &&
    typeof value.str === 'string' &&
    'transform' in value &&
    Array.isArray(value.transform)
  );
}

function extractPagesWithPdfjs(bytes: Uint8Array): ExtractedTextItem[][] {
  const raw = execFileSync(
    process.execPath,
    ['--input-type=module', '--eval', PDFJS_EXTRACTION_SCRIPT],
    {
      input: Buffer.from(bytes),
      env: { ...process.env, PDFJS_MODULE_PATH },
      maxBuffer: 20 * 1024 * 1024,
    },
  ).toString();
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('pdf.js child returned an invalid page list');
  }
  return parsed.map((page) => {
    if (!Array.isArray(page)) {
      throw new Error('pdf.js child returned an invalid page');
    }
    return page.filter(isExtractedTextItem);
  });
}

function loadRealPdfjs(): StatementPdfModule {
  return {
    getDocument({ data }) {
      const pages = extractPagesWithPdfjs(data);
      return {
        promise: Promise.resolve({
          numPages: pages.length,
          getPage: (pageNumber: number) =>
            Promise.resolve({
              getTextContent: () =>
                Promise.resolve({ items: pages[pageNumber - 1] ?? [] }),
              cleanup: () => undefined,
            }),
        }),
        destroy: () => Promise.resolve(),
      };
    },
  };
}

const extractor = new PdfjsStatementTextExtractor(() =>
  Promise.resolve(loadRealPdfjs()),
);

function readStatement(relativePath: string): Uint8Array {
  return new Uint8Array(
    readFileSync(resolve(FIXTURES_DIRECTORY, relativePath)),
  );
}

function statementLines(text: string): string[] {
  return text.split('\n');
}

function detectBank(text: string): 'APAP' | 'BHD' | null {
  if (text.includes('Banco BHD')) {
    return 'BHD';
  }
  if (text.includes('APAP')) {
    return 'APAP';
  }
  return null;
}

function detectStatementKind(
  text: string,
): 'AHORRO' | 'TARJETA_CREDITO' | null {
  if (text.includes('ESTADO DE CUENTA DE AHORRO')) {
    return 'AHORRO';
  }
  if (/tarjeta de crédito|tipo de tarjeta|Número de plástico/i.test(text)) {
    return 'TARJETA_CREDITO';
  }
  return null;
}

function maskedIdentifiers(text: string): string[] {
  return (
    text.match(
      /(?<![\d*])(?:\*{4,}\d{4}|DO\d{2}\*{4,}|\d{6}(?:\*{6}|X{6})\d{4})(?![\d*])/g,
    ) ?? []
  );
}

describe('bank statement PDF fixtures', () => {
  it('extracts the APAP savings statement with its masked accounts, balance and movements', async () => {
    const text = await extractor.extractText({
      bytes: readStatement('apap/estado-cuenta-ahorro.pdf'),
    });

    expect(detectBank(text)).toBe('APAP');
    expect(detectStatementKind(text)).toBe('AHORRO');
    expect(text).toContain('PÁG. 1');
    expect(new Set(maskedIdentifiers(text))).toEqual(
      new Set(['******1234', 'DO01********************']),
    );
    expect(text).toContain(
      'Nombre Número de Cuenta Moneda Número de Cuenta TAE Balance Disponible Fecha de Corte',
    );
    expect(text).toContain(
      'MARIA PEREZ ******1234 DOP DO01******************** 4.25% 126,450.75 30/09/2026',
    );
    expect(text).toContain(
      'Fecha de transacción Fecha de entrada Número de referencia Concepto Débito Crédito',
    );
    expect(text).toContain(
      '02/09/2026 02/09/2026 REF-000001 PAG. A INTERESES -1,250.00',
    );
    expect(text).toContain(
      '30/09/2026 30/09/2026 REF-000002 INTERES CREDITO 2,345.67',
    );
  });

  it('extracts both APAP card pages with their currency and limits sections', async () => {
    const text = await extractor.extractText({
      bytes: readStatement('apap/estado-cuenta-tarjeta.pdf'),
    });
    const lines = statementLines(text);

    expect(detectBank(text)).toBe('APAP');
    expect(detectStatementKind(text)).toBe('TARJETA_CREDITO');
    expect(
      lines.filter((line) => line.startsWith('ESTADO DE CUENTA APAP')),
    ).toHaveLength(2);
    expect(text).toContain('PÁG. 1');
    expect(text).toContain('PÁG. 2');
    expect(new Set(maskedIdentifiers(text))).toEqual(
      new Set(['400000XXXXXX1234']),
    );
    expect(text).toContain('MARIA PEREZ 12/28 400000XXXXXX1234 30/09/2026');
    expect(text).toContain(
      'Pago mínimo Balance al corte Interés anual TAE Pague antes de',
    );
    expect(text).toContain(
      'RD$ 150,000.00 0 0.00 45,200.00 3,190.00 63,800.00 28.50% 32.10% 15/10/2026',
    );
    expect(text).toContain(
      'US$ 5,000.00 0 0.00 1,200.00 60.00 1,200.00 24.00% 27.50% 15/10/2026',
    );

    const pesosSection = lines.indexOf('Pesos Dominicanos');
    const purchase = lines.indexOf(
      '02/09/2026 02/09/2026 REF-000101 COMERCIO DE PRUEBA 12,500.00',
    );
    expect(pesosSection).toBeGreaterThanOrEqual(0);
    expect(purchase).toBeGreaterThan(pesosSection);
    expect(lines).toContain(
      '15/09/2026 16/09/2026 REF-000102 SUPERMERCADO EJEMPLO 8,450.00',
    );
    expect(lines).toContain(
      '25/09/2026 25/09/2026 REF-000103 PAGO TARJETA 5,000.00',
    );

    const extraLimitSection = lines.indexOf('MÁS LÍMITE');
    const financeCharge = lines.indexOf(
      '30/09/2026 30/09/2026 28.50% REF-000104 COMISION DE FINANCIAMIENTO 2,650.00',
    );
    expect(extraLimitSection).toBeGreaterThanOrEqual(0);
    expect(financeCharge).toBeGreaterThan(extraLimitSection);
    expect(lines).toContain('SUBTOTAL TRANSACCIONES EN RD$ PESOS 2,650.00');
  });

  it('extracts all three BHD credit-card pages with pesos and dollars movements', async () => {
    const text = await extractor.extractText({
      bytes: readStatement('bhd/estado-cuenta-tarjeta-credito.pdf'),
    });
    const lines = statementLines(text);

    expect(detectBank(text)).toBe('BHD');
    expect(detectStatementKind(text)).toBe('TARJETA_CREDITO');
    for (const marker of ['Página 1 de 3', 'Página 2 de 3', 'Página 3 de 3']) {
      expect(text).toContain(marker);
    }
    expect(
      lines.filter((line) =>
        line.startsWith('ESTADO DE CUENTA DE: TARJETA DE CRÉDITO BHD'),
      ),
    ).toHaveLength(3);
    expect(new Set(maskedIdentifiers(text))).toEqual(
      new Set(['400000******1234']),
    );
    expect(text).toContain('MARIA PEREZ');
    expect(text).toContain('usuario@example.com');
    expect(text).toContain('Límite de crédito RD$ 150,000.00 y US$ 5,000.00');
    expect(text).toContain(
      'Fecha de corte 30/09/2026 Fecha límite de pago 15/10/2026',
    );
    expect(text).toContain('Balance anterior 45,200.00 1,200.00');
    expect(text).toContain('Pagos y créditos 5,000.00 60.00');
    expect(text).toContain('Compras y débitos 23,600.00 120.00');
    expect(text).toContain('Balance al corte 63,800.00 1,260.00');
    expect(text).toContain('Pago mínimo total 3,800.00 75.00');

    const pesosSection = lines.indexOf('TRANSACCIONES EN PESOS RD$');
    const dollarsSection = lines.indexOf('TRANSACCIONES EN DÓLARES US$');
    const pesosPurchase = lines.indexOf(
      '02/09 02/09 1234 COMERCIO DE PRUEBA 12,500.00',
    );
    const pesosPayment = lines.indexOf(
      '25/09 25/09 1234 PAGO TARJETA 5,000.00',
    );
    const dollarsPurchase = lines.indexOf(
      '10/09 11/09 1234 COMERCIO EXTRANJERO EJEMPLO 120.00',
    );
    expect(pesosSection).toBeGreaterThanOrEqual(0);
    expect(dollarsSection).toBeGreaterThan(pesosSection);
    expect(pesosPurchase).toBeGreaterThan(pesosSection);
    expect(pesosPurchase).toBeLessThan(dollarsSection);
    expect(pesosPayment).toBeGreaterThan(pesosSection);
    expect(pesosPayment).toBeLessThan(dollarsSection);
    expect(dollarsPurchase).toBeGreaterThan(dollarsSection);
    expect(lines).toContain('30/09 30/09 1234 CARGO FINANCIAMIENTO 2,650.00');
    expect(lines).toContain(
      '** TOTAL TRANSACCIONES EN RD$ PESOS ** 23,600.00 5,000.00',
    );
    expect(lines).toContain(
      '** TOTAL TRANSACCIONES EN US$ DÓLARES ** 120.00 60.00',
    );
  });

  it('accepts every synthetic statement without a password', async () => {
    const files = [
      'apap/estado-cuenta-ahorro.pdf',
      'apap/estado-cuenta-tarjeta.pdf',
      'bhd/estado-cuenta-tarjeta-credito.pdf',
    ];
    for (const file of files) {
      await expect(
        extractor.assertReadable({ bytes: readStatement(file) }),
      ).resolves.toBeUndefined();
    }
  });
});
