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
