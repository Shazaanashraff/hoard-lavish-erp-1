import { describe, expect, it } from 'vitest';
import { webGroupKey } from '../utils/webGrouping';

// Same examples as fn_web_group_key in supabase/migrations/025_web_store.sql (verified on the sandbox).
describe('webGroupKey', () => {
  it.each([
    ['NT RELAX PANT — Black / 32', '32', 'NT RELAX PANT'],
    ['RALPH LAUREN LONG  —  / XL', 'XL', 'RALPH LAUREN LONG'],
    ['02 LINEN PANT - M', 'M', '02 LINEN PANT'],
    ['03 LINEN PANT-30', '30', '03 LINEN PANT'],
    ['HST POLO -L', 'L', 'HST POLO'],
    ['LOUNGE PANT - BLACK S', 'S', 'LOUNGE PANT'],
    ['BASE SHORT M', 'M', 'BASE SHORT'],
    ['rext short 30 ', '30', 'REXT SHORT'],
    ['ARMAF UNTOLD 105 ml', '', 'ARMAF UNTOLD 105 ML'],
    ['U.S POLO ASSN 01 - XL', 'XL', 'U.S POLO ASSN 01'],
  ])('%s → %s', (name, size, key) => {
    expect(webGroupKey(name, size)).toBe(key);
  });
});
