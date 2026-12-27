-- Every country and every currency in use, what a person chose for their tax, and the rules noted for each tax year.

-- Printed by packages/db/make-countries.ts from packages/domain/rules. A test compares the tables with those files.
INSERT INTO currencies VALUES
  ('AED',2), ('AFN',2), ('ALL',2), ('AMD',2), ('AOA',2), ('ARS',2), ('AUD',2), ('AWG',2), ('AZN',2), ('BAM',2),
  ('BBD',2), ('BDT',2), ('BHD',3), ('BIF',0), ('BMD',2), ('BND',2), ('BOB',2), ('BRL',2), ('BSD',2), ('BTN',2),
  ('BWP',2), ('BYN',2), ('BZD',2), ('CAD',2), ('CDF',2), ('CHF',2), ('CLP',0), ('CNY',2), ('COP',2), ('CRC',2),
  ('CUP',2), ('CVE',2), ('CZK',2), ('DJF',0), ('DKK',2), ('DOP',2), ('DZD',2), ('EGP',2), ('ERN',2), ('ETB',2),
  ('EUR',2), ('FJD',2), ('FKP',2), ('GBP',2), ('GEL',2), ('GHS',2), ('GIP',2), ('GMD',2), ('GNF',0), ('GTQ',2),
  ('GYD',2), ('HKD',2), ('HNL',2), ('HTG',2), ('HUF',2), ('IDR',2), ('ILS',2), ('INR',2), ('IQD',3), ('IRR',2),
  ('ISK',0), ('JMD',2), ('JOD',3), ('JPY',0), ('KES',2), ('KGS',2), ('KHR',2), ('KMF',0), ('KPW',2), ('KRW',0),
  ('KWD',3), ('KYD',2), ('KZT',2), ('LAK',2), ('LBP',2), ('LKR',2), ('LRD',2), ('LSL',2), ('LYD',3), ('MAD',2),
  ('MDL',2), ('MGA',2), ('MKD',2), ('MMK',2), ('MNT',2), ('MOP',2), ('MRU',2), ('MUR',2), ('MVR',2), ('MWK',2),
  ('MXN',2), ('MYR',2), ('MZN',2), ('NAD',2), ('NGN',2), ('NIO',2), ('NOK',2), ('NPR',2), ('NZD',2), ('OMR',3),
  ('PAB',2), ('PEN',2), ('PGK',2), ('PHP',2), ('PKR',2), ('PLN',2), ('PYG',0), ('QAR',2), ('RON',2), ('RSD',2),
  ('RUB',2), ('RWF',0), ('SAR',2), ('SBD',2), ('SCR',2), ('SDG',2), ('SEK',2), ('SGD',2), ('SHP',2), ('SLE',2),
  ('SOS',2), ('SRD',2), ('SSP',2), ('STN',2), ('SVC',2), ('SYP',2), ('SZL',2), ('THB',2), ('TJS',2), ('TMT',2),
  ('TND',3), ('TOP',2), ('TRY',2), ('TTD',2), ('TWD',2), ('TZS',2), ('UAH',2), ('UGX',0), ('USD',2), ('UYU',2),
  ('UZS',2), ('VED',2), ('VES',2), ('VND',0), ('VUV',0), ('WST',2), ('XAF',0), ('XCD',2), ('XCG',2), ('XOF',0),
  ('XPF',0), ('YER',2), ('ZAR',2), ('ZMW',2), ('ZWG',2)
  ON CONFLICT DO NOTHING;
INSERT INTO countries VALUES
  ('AD','eu-central','EUR'), ('AE','me-central','AED'), ('AF','eu-central','AFN'), ('AG','us-east','XCD'), ('AI','us-east','XCD'), ('AL','eu-central','ALL'), ('AM','eu-central','AMD'), ('AO','me-central','AOA'), ('AR','us-east','ARS'), ('AS','eu-central','USD'),
  ('AT','eu-central','EUR'), ('AU','eu-central','AUD'), ('AW','us-east','AWG'), ('AX','eu-central','EUR'), ('AZ','eu-central','AZN'), ('BA','eu-central','BAM'), ('BB','us-east','BBD'), ('BD','eu-central','BDT'), ('BE','eu-central','EUR'), ('BF','me-central','XOF'),
  ('BG','eu-central','EUR'), ('BH','me-central','BHD'), ('BI','me-central','BIF'), ('BJ','me-central','XOF'), ('BL','us-east','EUR'), ('BM','us-east','BMD'), ('BN','eu-central','BND'), ('BO','us-east','BOB'), ('BQ','us-east','USD'), ('BR','us-east','BRL'),
  ('BS','us-east','BSD'), ('BT','eu-central','BTN'), ('BW','me-central','BWP'), ('BY','eu-central','BYN'), ('BZ','us-east','BZD'), ('CA','us-east','CAD'), ('CC','eu-central','AUD'), ('CD','me-central','CDF'), ('CF','me-central','XAF'), ('CG','me-central','XAF'),
  ('CH','eu-central','CHF'), ('CI','me-central','XOF'), ('CK','eu-central','NZD'), ('CL','us-east','CLP'), ('CM','me-central','XAF'), ('CN','eu-central','CNY'), ('CO','us-east','COP'), ('CR','us-east','CRC'), ('CU','us-east','CUP'), ('CV','me-central','CVE'),
  ('CW','us-east','XCG'), ('CX','eu-central','AUD'), ('CY','eu-central','EUR'), ('CZ','eu-central','CZK'), ('DE','eu-central','EUR'), ('DJ','me-central','DJF'), ('DK','eu-central','DKK'), ('DM','us-east','XCD'), ('DO','us-east','DOP'), ('DZ','me-central','DZD'),
  ('EC','us-east','USD'), ('EE','eu-central','EUR'), ('EG','me-central','EGP'), ('EH','me-central','MAD'), ('ER','me-central','ERN'), ('ES','eu-central','EUR'), ('ET','me-central','ETB'), ('FI','eu-central','EUR'), ('FJ','eu-central','FJD'), ('FK','us-east','FKP'),
  ('FM','eu-central','USD'), ('FO','eu-central','DKK'), ('FR','eu-central','EUR'), ('GA','me-central','XAF'), ('GB','eu-central','GBP'), ('GD','us-east','XCD'), ('GE','eu-central','GEL'), ('GF','us-east','EUR'), ('GG','eu-central','GBP'), ('GH','me-central','GHS'),
  ('GI','eu-central','GIP'), ('GL','us-east','DKK'), ('GM','me-central','GMD'), ('GN','me-central','GNF'), ('GP','us-east','EUR'), ('GQ','me-central','XAF'), ('GR','eu-central','EUR'), ('GT','us-east','GTQ'), ('GU','eu-central','USD'), ('GW','me-central','XOF'),
  ('GY','us-east','GYD'), ('HK','eu-central','HKD'), ('HN','us-east','HNL'), ('HR','eu-central','EUR'), ('HT','us-east','HTG'), ('HU','eu-central','HUF'), ('ID','eu-central','IDR'), ('IE','eu-central','EUR'), ('IL','me-central','ILS'), ('IM','eu-central','GBP'),
  ('IN','eu-central','INR'), ('IQ','me-central','IQD'), ('IR','me-central','IRR'), ('IS','eu-central','ISK'), ('IT','eu-central','EUR'), ('JE','eu-central','GBP'), ('JM','us-east','JMD'), ('JO','me-central','JOD'), ('JP','eu-central','JPY'), ('KE','me-central','KES'),
  ('KG','eu-central','KGS'), ('KH','eu-central','KHR'), ('KI','eu-central','AUD'), ('KM','me-central','KMF'), ('KN','us-east','XCD'), ('KP','eu-central','KPW'), ('KR','eu-central','KRW'), ('KW','me-central','KWD'), ('KY','us-east','KYD'), ('KZ','eu-central','KZT'),
  ('LA','eu-central','LAK'), ('LB','me-central','LBP'), ('LC','us-east','XCD'), ('LI','eu-central','CHF'), ('LK','eu-central','LKR'), ('LR','me-central','LRD'), ('LS','me-central','LSL'), ('LT','eu-central','EUR'), ('LU','eu-central','EUR'), ('LV','eu-central','EUR'),
  ('LY','me-central','LYD'), ('MA','me-central','MAD'), ('MC','eu-central','EUR'), ('MD','eu-central','MDL'), ('ME','eu-central','EUR'), ('MF','us-east','EUR'), ('MG','me-central','MGA'), ('MH','eu-central','USD'), ('MK','eu-central','MKD'), ('ML','me-central','XOF'),
  ('MM','eu-central','MMK'), ('MN','eu-central','MNT'), ('MO','eu-central','MOP'), ('MP','eu-central','USD'), ('MQ','us-east','EUR'), ('MR','me-central','MRU'), ('MS','us-east','XCD'), ('MT','eu-central','EUR'), ('MU','me-central','MUR'), ('MV','eu-central','MVR'),
  ('MW','me-central','MWK'), ('MX','us-east','MXN'), ('MY','eu-central','MYR'), ('MZ','me-central','MZN'), ('NA','me-central','NAD'), ('NC','eu-central','XPF'), ('NE','me-central','XOF'), ('NF','eu-central','AUD'), ('NG','me-central','NGN'), ('NI','us-east','NIO'),
  ('NL','eu-central','EUR'), ('NO','eu-central','NOK'), ('NP','eu-central','NPR'), ('NR','eu-central','AUD'), ('NU','eu-central','NZD'), ('NZ','eu-central','NZD'), ('OM','me-central','OMR'), ('PA','us-east','PAB'), ('PE','us-east','PEN'), ('PF','eu-central','XPF'),
  ('PG','eu-central','PGK'), ('PH','eu-central','PHP'), ('PK','eu-central','PKR'), ('PL','eu-central','PLN'), ('PM','us-east','EUR'), ('PN','eu-central','NZD'), ('PR','us-east','USD'), ('PS','me-central','ILS'), ('PT','eu-central','EUR'), ('PW','eu-central','USD'),
  ('PY','us-east','PYG'), ('QA','me-central','QAR'), ('RE','me-central','EUR'), ('RO','eu-central','RON'), ('RS','eu-central','RSD'), ('RU','eu-central','RUB'), ('RW','me-central','RWF'), ('SA','me-central','SAR'), ('SB','eu-central','SBD'), ('SC','me-central','SCR'),
  ('SD','me-central','SDG'), ('SE','eu-central','SEK'), ('SG','eu-central','SGD'), ('SH','me-central','SHP'), ('SI','eu-central','EUR'), ('SJ','eu-central','NOK'), ('SK','eu-central','EUR'), ('SL','me-central','SLE'), ('SM','eu-central','EUR'), ('SN','me-central','XOF'),
  ('SO','me-central','SOS'), ('SR','us-east','SRD'), ('SS','me-central','SSP'), ('ST','me-central','STN'), ('SV','us-east','USD'), ('SX','us-east','XCG'), ('SY','me-central','SYP'), ('SZ','me-central','SZL'), ('TC','us-east','USD'), ('TD','me-central','XAF'),
  ('TG','me-central','XOF'), ('TH','eu-central','THB'), ('TJ','eu-central','TJS'), ('TK','eu-central','NZD'), ('TL','eu-central','USD'), ('TM','eu-central','TMT'), ('TN','me-central','TND'), ('TO','eu-central','TOP'), ('TR','me-central','TRY'), ('TT','us-east','TTD'),
  ('TV','eu-central','AUD'), ('TW','eu-central','TWD'), ('TZ','me-central','TZS'), ('UA','eu-central','UAH'), ('UG','me-central','UGX'), ('US','us-east','USD'), ('UY','us-east','UYU'), ('UZ','eu-central','UZS'), ('VA','eu-central','EUR'), ('VC','us-east','XCD'),
  ('VE','us-east','VES'), ('VG','us-east','USD'), ('VI','us-east','USD'), ('VN','eu-central','VND'), ('VU','eu-central','VUV'), ('WF','eu-central','XPF'), ('WS','eu-central','WST'), ('XK','eu-central','EUR'), ('YE','me-central','YER'), ('YT','me-central','EUR'),
  ('ZA','me-central','ZAR'), ('ZM','me-central','ZMW'), ('ZW','me-central','ZWG')
  ON CONFLICT DO NOTHING;

-- Which way of counting a person uses for a tax year, or a percentage of their own. Neither means back to the first way of the country.
-- The newest line counts and none is ever changed.
CREATE TABLE tax_choices (
  tenant_id uuid NOT NULL, region_id text NOT NULL, country_code char(2) NOT NULL,
  choice_id bigint GENERATED ALWAYS AS IDENTITY,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2000 AND 2100),
  scheme_id text CHECK (scheme_id ~ '^[a-z0-9-]{1,40}$'),
  own_basis_points integer CHECK (own_basis_points BETWEEN 0 AND 10000),
  chosen_by uuid NOT NULL,
  chosen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, region_id, country_code, choice_id),
  CHECK (num_nonnulls(scheme_id, own_basis_points) <= 1),
  FOREIGN KEY (tenant_id, region_id, country_code, chosen_by) REFERENCES users
);
CREATE INDEX tax_choices_newest ON tax_choices (tenant_id, region_id, country_code, tax_year, choice_id DESC);
ALTER TABLE tax_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_choices FORCE ROW LEVEL SECURITY;
CREATE POLICY in_scope ON tax_choices USING (app.in_scope(tenant_id, region_id, country_code)) WITH CHECK (app.in_scope(tenant_id, region_id, country_code));
GRANT SELECT, INSERT ON tax_choices TO ledger_app;
CREATE TRIGGER tax_choices_append_only BEFORE UPDATE OR DELETE ON tax_choices FOR EACH ROW EXECUTE FUNCTION app.append_only();
CREATE TRIGGER tax_choices_no_truncate BEFORE TRUNCATE ON tax_choices FOR EACH STATEMENT EXECUTE FUNCTION app.append_only();

CREATE FUNCTION app.choice_needs_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app.setting('actor_kind') IS DISTINCT FROM 'human' OR NEW.chosen_by IS DISTINCT FROM app.setting('user_id')::uuid
     OR NOT EXISTS (SELECT 1 FROM users u WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (NEW.tenant_id, NEW.region_id, NEW.country_code, NEW.chosen_by) AND u.role = 'owner') THEN
    RAISE EXCEPTION 'HUMAN_REQUIRED: only the signed-in owner chooses how their tax is counted' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tax_choices_owner BEFORE INSERT ON tax_choices FOR EACH ROW EXECUTE FUNCTION app.choice_needs_owner();

CREATE FUNCTION app.audit_choice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM app.audit(NEW.tenant_id, NEW.region_id, NEW.country_code, 'tax.chosen', NULL,
    jsonb_build_object('year', NEW.tax_year, 'scheme', NEW.scheme_id, 'percent', trim_scale(NEW.own_basis_points / 100::numeric)::text));
  RETURN NULL;
END $$;
CREATE TRIGGER tax_choices_audit AFTER INSERT ON tax_choices FOR EACH ROW EXECUTE FUNCTION app.audit_choice();

-- The rules noted last for a tax year. An event from before this file names no year, and counts for every year that had begun by then.
CREATE FUNCTION app.noted_rules(tax_year integer) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT a.detail->>'is' FROM audit_log a
  WHERE a.action = 'rules.used' AND app.in_scope(a.tenant_id, a.region_id, a.country_code)
    AND coalesce((a.detail->>'year')::int = noted_rules.tax_year, noted_rules.tax_year <= extract(year FROM a.at))
  ORDER BY a.seq DESC LIMIT 1
$$;
-- The function with one argument stays, for a server that has not been replaced yet.
CREATE FUNCTION app.note_rules(version text, tax_year integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE last text := app.noted_rules(tax_year);
BEGIN
  IF last IS DISTINCT FROM version THEN
    PERFORM app.audit(app.setting('tenant_id')::uuid, app.setting('region_id'), app.setting('country_code')::char(2), 'rules.used', NULL,
      jsonb_build_object('was', last, 'is', version, 'year', tax_year));
  END IF;
END $$;
