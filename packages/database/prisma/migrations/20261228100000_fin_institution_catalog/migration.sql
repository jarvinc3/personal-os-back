-- CreateTable
CREATE TABLE "fin_institution_catalog" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "short_name" TEXT NOT NULL,
  "subtype" TEXT NOT NULL,
  "country" TEXT NOT NULL DEFAULT 'DO',
  "domain" TEXT,
  "email_domains" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "match_aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "color" TEXT,
  "simv_registration" TEXT,
  "notes" TEXT,
  "email_subdomains" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "fin_institution_catalog_pkey" PRIMARY KEY ("id")
);

-- Seed the approved catalog (39 institutions, issue #755).
INSERT INTO "fin_institution_catalog" (
  "id", "name", "short_name", "subtype", "country", "domain", "email_domains",
  "match_aliases", "color", "simv_registration", "notes", "email_subdomains", "sort_order"
) VALUES
  ('banreservas', 'Banco de Reservas de la República Dominicana', 'Banreservas', 'banco', 'DO', 'banreservas.com', ARRAY['banreservas.com', 'banreservas.com.do']::TEXT[], ARRAY['banreservas', 'banco de reservas']::TEXT[], '#C8102E', NULL, NULL, true, 1),
  ('popular', 'Banco Popular Dominicano', 'Popular', 'banco', 'DO', 'popularenlinea.com', ARRAY['popularenlinea.com', 'popular.com.do']::TEXT[], ARRAY['banco popular', 'popular dominicano', 'popular']::TEXT[], '#1B3A8C', NULL, NULL, true, 2),
  ('bhd', 'Banco BHD', 'BHD', 'banco', 'DO', 'bhd.com.do', ARRAY['bhd.com.do']::TEXT[], ARRAY['banco bhd', 'bhd']::TEXT[], '#0F9D58', NULL, NULL, false, 3),
  ('scotiabank', 'Scotiabank República Dominicana', 'Scotiabank', 'banco', 'DO', 'scotiabank.com.do', ARRAY['scotiabank.com.do']::TEXT[], ARRAY['scotiabank']::TEXT[], NULL, NULL, NULL, true, 4),
  ('santacruz', 'Banco Santa Cruz', 'Santa Cruz', 'banco', 'DO', 'bsc.com.do', ARRAY['bsc.com.do', 'bancosantacruz.com.do', 'santacruz.com.do']::TEXT[], ARRAY['banco santa cruz', 'santa cruz']::TEXT[], '#B71C1C', NULL, NULL, true, 5),
  ('caribe', 'Banco Caribe', 'Caribe', 'banco', 'DO', 'bancocaribe.com.do', ARRAY['bancocaribe.com.do']::TEXT[], ARRAY['banco caribe', 'caribe']::TEXT[], NULL, NULL, NULL, true, 6),
  ('qik', 'Qik Banco Digital Dominicano, S.A. – Banco Múltiple', 'Qik', 'neobanco', 'DO', 'qik.do', ARRAY['qik.do', 'qik.com.do']::TEXT[], ARRAY['qik']::TEXT[], '#F26A1B', NULL, NULL, true, 7),
  ('adopem', 'Banco ADOPEM', 'ADOPEM', 'microfinanza', 'DO', 'adopem.com.do', ARRAY['adopem.com.do', 'bancoadopem.com.do']::TEXT[], ARRAY['adopem', 'banco adopem']::TEXT[], NULL, NULL, NULL, true, 8),
  ('banfondesa', 'BANFONDESA', 'Banfondesa', 'microfinanza', 'DO', 'banfondesa.com.do', ARRAY['banfondesa.com.do']::TEXT[], ARRAY['banfondesa']::TEXT[], NULL, NULL, NULL, true, 9),
  ('alvi', 'Alvi', 'Alvi', 'fintech', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['alvi']::TEXT[], NULL, NULL, NULL, true, 10),
  ('wipay', 'Wipay', 'Wipay', 'fintech', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['wipay']::TEXT[], NULL, NULL, NULL, true, 11),
  ('tpago', 'tPago', 'tPago', 'fintech', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['tpago', 't pago']::TEXT[], NULL, NULL, NULL, true, 12),
  ('yappy', 'Yappy', 'Yappy', 'billetera_digital', 'PA', NULL, ARRAY[]::TEXT[], ARRAY['yappy']::TEXT[], NULL, NULL, NULL, true, 13),
  ('coopsanjose', 'Cooperativa San José', 'Coop San José', 'cooperativa', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['cooperativa san jose', 'coop san jose']::TEXT[], NULL, NULL, NULL, true, 14),
  ('coopmaimon', 'Cooperativa Maimón', 'Coopmaimón', 'cooperativa', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['cooperativa maimon', 'coopmaimon']::TEXT[], NULL, NULL, NULL, true, 15),
  ('cooppopular', 'Cooperativa Popular', 'Coop Popular', 'cooperativa', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['cooperativa popular', 'coop popular']::TEXT[], NULL, NULL, NULL, true, 16),
  ('coopsano', 'Cooperativa Sano', 'Coopsano', 'cooperativa', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['cooperativa sano', 'coopsano']::TEXT[], NULL, NULL, NULL, true, 17),
  ('cooplanacional', 'Cooperativa La Nacional', 'Coop La Nacional', 'cooperativa', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['cooperativa la nacional', 'coop la nacional']::TEXT[], NULL, NULL, NULL, true, 18),
  ('apap', 'APAP', 'APAP', 'asociacion_ahorro', 'DO', 'apap.com.do', ARRAY['apap.com.do']::TEXT[], ARRAY['apap', 'asociacion popular']::TEXT[], '#0066B3', NULL, NULL, true, 19),
  ('la_nacional', 'Asociación La Nacional', 'La Nacional', 'asociacion_ahorro', 'DO', 'lanacional.com.do', ARRAY['lanacional.com.do']::TEXT[], ARRAY['asociacion la nacional', 'la nacional']::TEXT[], NULL, NULL, NULL, true, 20),
  ('cibao', 'Asociación Cibao', 'Cibao', 'asociacion_ahorro', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['asociacion cibao', 'cibao']::TEXT[], NULL, NULL, NULL, true, 21),
  ('bancagricola', 'Banco Agrícola de la República Dominicana', 'Banco Agrícola', 'banco', 'DO', 'bancagricola.gob.do', ARRAY['bancagricola.gob.do']::TEXT[], ARRAY['banco agricola', 'bagricola']::TEXT[], NULL, NULL, NULL, true, 22),
  ('bandex', 'BANDEX', 'BANDEX', 'banco', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['bandex']::TEXT[], NULL, NULL, NULL, true, 23),
  ('alpha', 'Alpha Inversiones', 'Alpha', 'broker', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['alpha inversiones', 'alpha']::TEXT[], NULL, NULL, NULL, true, 24),
  ('vertex', 'Vertex Valores', 'Vertex', 'broker', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['vertex valores', 'vertex']::TEXT[], NULL, NULL, NULL, true, 25),
  ('ibkr', 'Interactive Brokers', 'IBKR', 'broker_internacional', 'US', 'interactivebrokers.com', ARRAY['interactivebrokers.com']::TEXT[], ARRAY['interactive brokers', 'ibkr']::TEXT[], NULL, NULL, NULL, true, 26),
  ('bhdfondos', 'Sociedad Administradora de Fondos de Inversión BHD, S.A.', 'BHD Fondos', 'safi', 'DO', 'bhdfondos.com.do', ARRAY['bhdfondos.com.do']::TEXT[], ARRAY['bhd fondos', 'safi bhd']::TEXT[], NULL, 'SIVAF-006', NULL, true, 27),
  ('afireservas', 'Administradora de Fondos de Inversión Reservas', 'AFI Reservas', 'safi', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['afi reservas']::TEXT[], NULL, NULL, NULL, true, 28),
  ('afipopular', 'AFI Popular', 'AFI Popular', 'safi', 'DO', 'afipopular.com.do', ARRAY['afipopular.com.do']::TEXT[], ARRAY['afi popular']::TEXT[], NULL, NULL, NULL, true, 29),
  ('afuniversal', 'AFI Universal', 'AFI Universal', 'safi', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['afi universal']::TEXT[], NULL, NULL, NULL, true, 30),
  ('excelfondos', 'Excel Fondos', 'Excel', 'safi', 'DO', 'excel.com.do', ARRAY[]::TEXT[], ARRAY['excel fondos', 'excel']::TEXT[], NULL, NULL, NULL, true, 31),
  ('jmmbfunds', 'JMMB Funds', 'JMMB', 'safi', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['jmmb funds', 'jmmb']::TEXT[], NULL, NULL, NULL, true, 32),
  ('altio', 'ALTIO', 'ALTIO', 'safi', 'DO', NULL, ARRAY[]::TEXT[], ARRAY['altio']::TEXT[], NULL, NULL, NULL, true, 33),
  ('alcanza', 'Alcanza', 'Alcanza', 'fondo', 'DO', 'alcanza.com.do', ARRAY[]::TEXT[], ARRAY['alcanza', 'aporte alcanza', 'fondo de pensiones t-3']::TEXT[], NULL, NULL, 'Ahorro digital por metas. Se vincula a cuenta de ahorros en pesos de Banco BHD. Producto de AFP Siembra según el sitio. Los aportes llegan por correo de BHD, no desde alcanza.com.do.', true, 34),
  ('lopezdeharo', 'Banco López de Haro', 'López de Haro', 'banco', 'DO', 'bancolopezdeharo.com', ARRAY['bancolopezdeharo.com']::TEXT[], ARRAY['lopez de haro', 'banco lopez de haro']::TEXT[], NULL, NULL, NULL, true, 35),
  ('vimenca', 'Banco Vimenca', 'Vimenca', 'banco', 'DO', 'vimenca.com', ARRAY['vimenca.com']::TEXT[], ARRAY['vimenca', 'banco vimenca']::TEXT[], NULL, NULL, NULL, true, 36),
  ('promerica', 'Banco Promerica', 'Promerica', 'banco', 'DO', 'promerica.com.do', ARRAY['promerica.com.do']::TEXT[], ARRAY['promerica', 'banco promerica']::TEXT[], NULL, NULL, NULL, true, 37),
  ('bdi', 'Banco BDI', 'BDI', 'banco', 'DO', 'bdi.com.do', ARRAY['bdi.com.do']::TEXT[], ARRAY['bdi', 'banco bdi']::TEXT[], NULL, NULL, NULL, true, 38),
  ('alaver', 'Alaver', 'Alaver', 'banco', 'DO', 'alaver.com.do', ARRAY['alaver.com.do']::TEXT[], ARRAY['alaver']::TEXT[], NULL, NULL, NULL, true, 39)
ON CONFLICT ("id") DO NOTHING;

-- The catalog is global and read only through the backend.
ALTER TABLE "fin_institution_catalog" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "fin_institution_catalog" FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF to_regrole(api_role) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE fin_institution_catalog FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
