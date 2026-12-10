import test from 'node:test';
import assert from 'node:assert/strict';
import math from './ledger-math.js';

const {
  computeConversion,
  computeEntryUsdValue,
  computeEntryHomeValue,
  computePhComparison,
  computeRateDeltaPct,
  splitExpenseAcrossTravelers,
  validateBackupPayload,
  escapeHtml,
  sanitizeCsvCell
} = math;

test('normal mode applies tax refund only when minimum spend is reached', () => {
  const below = computeConversion({
    typedAmount: 10000,
    reverseMode: false,
    localPerUsd: 1400,
    homePerUsd: 58.5,
    cardFxPct: 0,
    taxEligible: true,
    taxRefundPct: 8,
    taxRefundMin: 15000
  });
  assert.equal(below.taxQualified, false);
  assert.equal(below.netForeignAmount, 10000);
  assert.equal(below.taxShortfall, 5000);
  assert.ok(Math.abs(below.taxProgressPct - 66.6667) < 0.01);

  const above = computeConversion({
    typedAmount: 20000,
    reverseMode: false,
    localPerUsd: 1400,
    homePerUsd: 58.5,
    cardFxPct: 1.75,
    taxEligible: true,
    taxRefundPct: 8,
    taxRefundMin: 15000
  });
  assert.equal(above.taxQualified, true);
  assert.equal(above.netForeignAmount, 18400);
  assert.equal(above.taxShortfall, 0);
  assert.equal(above.taxProgressPct, 100);
  const expectedHome = 18400 * (58.5 / 1400) * 1.0175;
  assert.ok(Math.abs(above.convertedValue - expectedHome) < 1e-6);
});

test('reverse mode solves sticker price with refund when resulting foreign amount meets minimum spend', () => {
  const res = computeConversion({
    typedAmount: 1000,
    reverseMode: true,
    localPerUsd: 1400,
    homePerUsd: 58.5,
    cardFxPct: 0,
    taxEligible: true,
    taxRefundPct: 8,
    taxRefundMin: 15000
  });
  assert.equal(res.taxQualified, true);
  assert.ok(res.foreignAmount >= 15000);
  assert.ok(Math.abs(res.convertedValue - 1000) < 1e-6);
});

test('spend tally re-valuates logged entries consistently when rates update', () => {
  const fallback = { USD: 1, PHP: 58.6, KRW: 1410 };
  const liveRates = { USD: 1, PHP: 59.0, KRW: 1475 };

  const modernEntry = {
    foreignAmount: 15000,
    netForeignAmount: 13800,
    foreignCurrency: 'KRW',
    cardFxPct: 1.75,
    usdValue: 9.95
  };

  const updatedUsd = computeEntryUsdValue(modernEntry, liveRates, fallback);
  const expectedUsd = (13800 / 1475) * 1.0175;
  assert.ok(Math.abs(updatedUsd - expectedUsd) < 1e-9);

  const updatedHome = computeEntryHomeValue(modernEntry, liveRates, 'PHP', fallback);
  assert.ok(Math.abs(updatedHome - expectedUsd * 59.0) < 1e-9);

  // Legacy entries without netForeignAmount still fall back cleanly to stored usdValue
  const legacyEntry = { foreignAmount: 10000, foreignCurrency: 'KRW', usdValue: 7.5 };
  assert.equal(computeEntryHomeValue(legacyEntry, liveRates, 'PHP', fallback), 7.5 * 59.0);
});

test('PH comparison uses scale-aware threshold of max(20, 3%)', () => {
  // Small item: threshold is 20 PHP
  const smallSame = computePhComparison({ foreignInPhp: 110, phPrice: 120 });
  assert.equal(smallSame.status, 'same');
  assert.equal(smallSame.threshold, 20);

  // Expensive laptop: 3% of 100,000 is 3,000 PHP
  const laptopSame = computePhComparison({ foreignInPhp: 98500, phPrice: 100000 });
  assert.equal(laptopSame.threshold, 3000);
  assert.equal(laptopSame.status, 'same');

  const laptopSave = computePhComparison({ foreignInPhp: 95000, phPrice: 100000 });
  assert.equal(laptopSave.status, 'save');
});

test('rate delta computes cross-rate percentage shift and ignores tiny noise', () => {
  const prev = { KRW: 1400, PHP: 58 };
  const next = { KRW: 1400, PHP: 58.58 };
  const pct = computeRateDeltaPct(prev, next, 'KRW', 'PHP');
  assert.ok(pct !== null && Math.abs(pct - 1) < 0.01);

  const flat = computeRateDeltaPct(prev, { KRW: 1400, PHP: 58.001 }, 'KRW', 'PHP');
  assert.equal(flat, null);
});

test('escapeHtml neutralizes HTML injection payloads', () => {
  assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(escapeHtml('<b>₩</b>'), '&lt;b&gt;₩&lt;/b&gt;');
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection prefixes', () => {
  assert.equal(sanitizeCsvCell('=HYPERLINK("http://evil","x")'), '"\'=HYPERLINK(""http://evil"",""x"")"');
  assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('Coffee & Pastry'), 'Coffee & Pastry');
});

test('splitExpenseAcrossTravelers divides amounts evenly with exact sum preservation and rate-update consistency', () => {
  const base = {
    id: 'grp_100',
    label: 'Meals',
    foreignAmount: 10000,
    netForeignAmount: 10000,
    foreignSymbol: '₩',
    foreignCurrency: 'KRW',
    cardFxPct: 1.75,
    taxQualified: false,
    usdValue: 7.2163,
    timestamp: '2026-12-07T04:00:00.000Z'
  };

  const shares = splitExpenseAcrossTravelers(base, ['John', 'Arah', 'Paolo']);
  assert.equal(shares.length, 3);
  assert.deepEqual(shares.map((s) => s.traveler), ['John', 'Arah', 'Paolo']);
  assert.deepEqual(shares.map((s) => s.foreignAmount), [3334, 3333, 3333]);
  assert.equal(shares.reduce((acc, s) => acc + s.foreignAmount, 0), 10000);
  assert.equal(shares.reduce((acc, s) => acc + s.netForeignAmount, 0), 10000);
  assert.ok(shares.every((s) => s.splitCount === 3 && s.splitGroupId === 'grp_100'));

  const liveRates = { USD: 1, PHP: 59.0, KRW: 1475 };
  const fallback = { USD: 1, PHP: 58.6, KRW: 1410 };
  const totalHomeFromShares = shares.reduce(
    (acc, s) => acc + computeEntryHomeValue(s, liveRates, 'PHP', fallback),
    0
  );
  const totalHomeWhole = computeEntryHomeValue(base, liveRates, 'PHP', fallback);
  assert.ok(Math.abs(totalHomeFromShares - totalHomeWhole) < 1e-9);

  // Decimal currency (SGD) preserves 2 decimal places evenly
  const sgdShares = splitExpenseAcrossTravelers({
    id: 'grp_sgd',
    label: 'Taxi',
    foreignAmount: 100,
    netForeignAmount: 100,
    foreignSymbol: 'S$',
    foreignCurrency: 'SGD',
    cardFxPct: 0,
    usdValue: 74.63
  });
  assert.deepEqual(sgdShares.map((s) => s.foreignAmount), [33.34, 33.33, 33.33]);
  assert.equal(Number(sgdShares.reduce((acc, s) => acc + s.foreignAmount, 0).toFixed(2)), 100);
});

test('validateBackupPayload accepts valid versioned backups and rejects malformed or unsupported data', () => {
  const validPayload = {
    version: 1,
    exportedAt: '2026-12-08T10:00:00.000Z',
    entries: [
      {
        id: 'e1',
        traveler: 'John',
        label: 'Coffee',
        foreignAmount: 5000,
        netForeignAmount: 5000,
        foreignSymbol: '₩',
        foreignCurrency: 'KRW',
        cardFxPct: 0,
        taxQualified: false,
        usdValue: 3.55,
        timestamp: '2026-12-08T08:00:00.000Z'
      },
      {
        id: 'e2_0',
        traveler: 'Arah',
        label: 'Dinner',
        foreignAmount: 10000,
        foreignSymbol: '₩',
        foreignCurrency: 'KRW',
        cardFxPct: 1.75,
        taxQualified: true,
        usdValue: 7.1,
        splitCount: 3,
        splitGroupId: 'grp_2',
        timestamp: '2026-12-08T09:00:00.000Z'
      }
    ]
  };

  const okRes = validateBackupPayload(validPayload, { allowedTravelers: ['John', 'Arah', 'Paolo'] });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.entries.length, 2);
  assert.equal(okRes.entries[0].id, 'e2_0'); // sorted newest-first

  // Unsupported version
  const badVer = validateBackupPayload({ version: 3, entries: validPayload.entries });
  assert.equal(badVer.ok, false);

  // Unsupported top-level field
  const extraTop = validateBackupPayload({ ...validPayload, extra: true });
  assert.equal(extraTop.ok, false);

  // Unsupported entry field
  const extraEntryField = validateBackupPayload({
    version: 1,
    entries: [{ ...validPayload.entries[0], hackerField: 123 }]
  });
  assert.equal(extraEntryField.ok, false);

  // Unknown traveler rejected instead of silently reassigned
  const badTraveler = validateBackupPayload({
    version: 1,
    entries: [{ ...validPayload.entries[0], traveler: 'Mallory' }]
  });
  assert.equal(badTraveler.ok, false);

  // Negative/zero foreignAmount rejected
  const badAmount = validateBackupPayload({
    version: 1,
    entries: [{ ...validPayload.entries[0], foreignAmount: 0 }]
  });
  assert.equal(badAmount.ok, false);

  // Duplicate IDs rejected
  const dupId = validateBackupPayload({
    version: 1,
    entries: [validPayload.entries[0], { ...validPayload.entries[1], id: 'e1' }]
  });
  assert.equal(dupId.ok, false);

  // Empty entries rejected for v1
  const emptyEntries = validateBackupPayload({ version: 1, entries: [] });
  assert.equal(emptyEntries.ok, false);
});

test('validateBackupPayload validates full v2 backups including preferences, rates, theme, and soundEnabled', () => {
  const fullV2 = {
    version: 2,
    exportedAt: '2026-12-10T13:00:00.000Z',
    entries: [
      {
        id: 'v2_1',
        traveler: 'Paolo',
        label: 'Subway',
        foreignAmount: 210,
        netForeignAmount: 210,
        foreignSymbol: '¥',
        foreignCurrency: 'JPY',
        cardFxPct: 0,
        taxQualified: false,
        usdValue: 1.36,
        timestamp: '2026-12-10T12:00:00.000Z'
      }
    ],
    preferences: {
      selectedTraveler: 'Paolo',
      selectedCountry: 'JP',
      homeCurrency: 'PHP',
      selectedCategory: 'transit',
      taxFreeEnabled: false,
      cardFxPct: 0,
      cardLabel: '0% Cash'
    },
    rates: {
      ratesUSD: { USD: 1, PHP: 58.6, JPY: 154 },
      lastUpdated: '2026-12-10T11:30:00.000Z',
      providerUpdated: 1796902200000
    },
    theme: 'dark',
    soundEnabled: false
  };

  const res = validateBackupPayload(fullV2);
  assert.equal(res.ok, true);
  assert.equal(res.version, 2);
  assert.equal(res.preferences.selectedCountry, 'JP');
  assert.equal(res.rates.ratesUSD.JPY, 154);
  assert.equal(res.theme, 'dark');
  assert.equal(res.soundEnabled, false);

  // Reject unknown preference field instead of silently discarding
  assert.equal(
    validateBackupPayload({
      ...fullV2,
      preferences: { ...fullV2.preferences, unknownPref: 'x' }
    }).ok,
    false
  );

  // Reject unknown rates field
  assert.equal(
    validateBackupPayload({
      ...fullV2,
      rates: { ...fullV2.rates, badKey: 1 }
    }).ok,
    false
  );

  // Reject invalid exchange rate value
  assert.equal(
    validateBackupPayload({
      ...fullV2,
      rates: { ...fullV2.rates, ratesUSD: { USD: 1, PHP: -5 } }
    }).ok,
    false
  );

  // Reject invalid theme value
  assert.equal(validateBackupPayload({ ...fullV2, theme: 'sepia' }).ok, false);

  // Reject empty v2 backup with no entries, preferences, or rates
  assert.equal(validateBackupPayload({ version: 2, entries: [] }).ok, false);
});
