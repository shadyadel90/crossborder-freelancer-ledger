import type { Database, Scope } from "@ledger/db";

/** Synthetic rows by the thousand. Triggers are off while they go in, because each one would add an event and take a lock. */
export async function fill(db: Database, s: Scope, user: string, { pages, lines, entries }: { pages: number; lines: number; entries: number }): Promise<void> {
  const c = await db.owner.connect(), k = `'${s.tenantId}'::uuid, '${s.regionId}', '${s.countryCode}'`, home = { EG: "EGP", GB: "GBP", US: "USD" }[s.countryCode]!;
  try {
    await c.query("BEGIN; SET LOCAL session_replication_role = replica");
    await c.query(`INSERT INTO documents (tenant_id, region_id, country_code, sha256, media_type, byte_size, storage_key, state, uploaded_by, uploaded_at, delete_after, file_name)
      SELECT ${k}, sha256(convert_to('page ' || i, 'UTF8')), 'text/csv', 900, 'k' || i, 'accepted', $1, now() - i * interval '6 hours', '2033-01-01', 'page-' || i || '.csv' FROM generate_series(1, $2::int) i`, [user, pages]);
    // One page in ten was read twice.
    for (const [nth, every] of [[0, 10], [1, 1]] as const) await c.query(`INSERT INTO extractions (tenant_id, region_id, country_code, document_id, provider, mode, status, proposal, attempts, cost_micro_usd, cost_simulated, created_at)
      SELECT ${k}, document_id, 'offline-mock', 'mock', 'proposed', jsonb_build_object('lines', (SELECT jsonb_agg(jsonb_build_object('date', to_char(d.uploaded_at - l * interval '1 day', 'YYYY-MM-DD'), 'description', 'Synthetic line ' || l, 'direction', CASE l % 4 WHEN 0 THEN 'out' ELSE 'in' END, 'amount', (100 + l) || '.00', 'currency', (ARRAY['USD','EUR','GBP'])[1 + l % 3])) FROM generate_series(1, $1::int) l)), 1, 100, true, d.uploaded_at + $2 * interval '1 minute'
      FROM documents d WHERE tenant_id = '${s.tenantId}' AND ('x' || substr(md5(document_id::text), 1, 6))::bit(24)::int % $3 = 0`, [lines, nth, every]);
    // The oldest readings are settled line by line until there are enough entries. The rest waits.
    await c.query(`INSERT INTO confirmations (tenant_id, region_id, country_code, extraction_id, line_index, confirmed_by, confirmed_at, entry_date, description, direction, amount_minor, currency)
      SELECT ${k}, x.extraction_id, l, $1, x.created_at, (x.created_at - l * interval '1 day')::date, 'Synthetic line ' || l, CASE l % 4 WHEN 0 THEN 'out' ELSE 'in' END, 10000 + l, (ARRAY['USD','EUR','GBP'])[1 + l % 3]
      FROM (SELECT DISTINCT ON (document_id) * FROM extractions WHERE tenant_id = '${s.tenantId}' ORDER BY document_id, seq DESC) x CROSS JOIN generate_series(0, $2::int - 1) l ORDER BY x.created_at, l LIMIT $3`, [user, lines, entries]);
    await c.query(`INSERT INTO fx_snapshots (tenant_id, region_id, country_code, fx_id, base, quote, rate_digits, rate_scale, source, is_sample, as_of, captured_at)
      SELECT ${k}, confirmation_id, currency, '${home}', CASE WHEN currency = '${home}' THEN 1 ELSE 5010 END, CASE WHEN currency = '${home}' THEN 0 ELSE 2 END, 'SAMPLE', true, entry_date, confirmed_at FROM confirmations WHERE tenant_id = '${s.tenantId}'`);
    await c.query(`INSERT INTO ledger_entries (tenant_id, region_id, country_code, entry_id, confirmation_id, fx_id, home_minor, home_currency, locked_by, locked_at, entry_date, direction, amount_minor, currency)
      SELECT ${k}, confirmation_id, confirmation_id, confirmation_id, CASE WHEN currency = '${home}' THEN amount_minor ELSE round(amount_minor * 50.10) END, '${home}', $1, confirmed_at, entry_date, direction, amount_minor, currency FROM confirmations WHERE tenant_id = '${s.tenantId}'`, [user]);
    // One entry in fifty was corrected.
    await c.query(`INSERT INTO confirmations (tenant_id, region_id, country_code, confirmation_id, confirmed_by, confirmed_at, entry_date, description, direction, amount_minor, currency)
      SELECT ${k}, md5(confirmation_id::text)::uuid, $1, confirmed_at, entry_date, description, direction, amount_minor + 1, currency FROM confirmations WHERE tenant_id = '${s.tenantId}' AND ('x' || substr(md5(confirmation_id::text), 1, 6))::bit(24)::int % 50 = 0`, [user]);
    await c.query(`INSERT INTO ledger_entries (tenant_id, region_id, country_code, entry_id, confirmation_id, fx_id, home_minor, home_currency, locked_by, locked_at, corrects_entry_id, entry_date, direction, amount_minor, currency)
      SELECT ${k}, md5(e.entry_id::text)::uuid, md5(e.entry_id::text)::uuid, e.fx_id, e.home_minor + 50, e.home_currency, $1, e.locked_at, e.entry_id, e.entry_date, e.direction, e.amount_minor + 1, e.currency FROM ledger_entries e WHERE tenant_id = '${s.tenantId}' AND ('x' || substr(md5(e.entry_id::text), 1, 6))::bit(24)::int % 50 = 0`, [user]);
    await c.query(`UPDATE documents d SET reading_id = x.extraction_id, lines = $1, lines_done = (SELECT count(*) FROM confirmations c WHERE c.tenant_id = d.tenant_id AND c.extraction_id = x.extraction_id)
      FROM (SELECT DISTINCT ON (document_id) * FROM extractions WHERE tenant_id = '${s.tenantId}' ORDER BY document_id, seq DESC) x WHERE x.document_id = d.document_id AND d.tenant_id = '${s.tenantId}'`, [lines]);
    await c.query("COMMIT");
  } catch (error) { await c.query("ROLLBACK"); throw error; } finally { c.release(); }
}
