import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildWebOffers } from '../../scripts/sync-web-offers.mjs';

describe('website offers engine', () => {
  it('is the POS engine, copied: run `npm run web:sync-offers` after changing utils/offers.ts', () => {
    const committed = readFileSync(resolve('web/lib/offers-core.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(committed).toBe(buildWebOffers());
  });
});
