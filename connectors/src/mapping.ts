// Partner records come in different shapes; a connector's mapping turns them into one raw record.
export interface RawProduct {
  id: string;
  partner: string;
  run_id: string;
  sku: string;
  title: string;
  brand?: string;
  description?: string;
  price?: string | number;
  price_cents?: string | number;
  rating?: string | number;
  reviews?: string | number;
  category_hint?: string;
}

export function applyMapping(
  record: Record<string, unknown>,
  mapping: Record<string, string>,
  partner: string,
  runId: string,
): RawProduct {
  const out: Record<string, unknown> = { partner, run_id: runId };
  for (const [canonical, field] of Object.entries(mapping)) {
    const v = record[field];
    if (v !== undefined && v !== '') out[canonical] = v;
  }
  if (!out.sku || !out.title) throw new Error(`record without sku or title: ${JSON.stringify(record).slice(0, 120)}`);
  out.id = `${partner}:${out.sku}`;
  return out as unknown as RawProduct;
}
