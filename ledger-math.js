(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TravelLedgerMath = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function computeConversion(params) {
    const typedAmount = Number.isFinite(params.typedAmount) && params.typedAmount > 0 ? params.typedAmount : 0;
    const reverseMode = Boolean(params.reverseMode);
    const localPerUsd = Number.isFinite(params.localPerUsd) && params.localPerUsd > 0 ? params.localPerUsd : 1;
    const homePerUsd = Number.isFinite(params.homePerUsd) && params.homePerUsd > 0 ? params.homePerUsd : 1;
    const cardFxPct = Number.isFinite(params.cardFxPct) && params.cardFxPct >= 0 ? params.cardFxPct : 0;
    const taxEligible = Boolean(params.taxEligible);
    const taxRefundPct = Number.isFinite(params.taxRefundPct) && params.taxRefundPct > 0 ? params.taxRefundPct : 0;
    const taxRefundMin = Number.isFinite(params.taxRefundMin) && params.taxRefundMin > 0 ? params.taxRefundMin : 0;

    const localToHomeRate = homePerUsd / localPerUsd;
    const fxMultiplier = 1 + (cardFxPct / 100);
    const baseRefundFactor = 1 - (taxRefundPct / 100);

    let foreignAmount = typedAmount;
    let taxQualified = false;

    if (reverseMode) {
      const safeBaseFactor = baseRefundFactor > 0 ? baseRefundFactor : 1;
      const discountedForeign = typedAmount / (localToHomeRate * fxMultiplier * safeBaseFactor);
      const unrefundedForeign = typedAmount / (localToHomeRate * fxMultiplier);
      if (taxEligible && discountedForeign >= taxRefundMin) {
        foreignAmount = discountedForeign;
        taxQualified = true;
      } else {
        foreignAmount = unrefundedForeign;
        taxQualified = false;
      }
    } else {
      foreignAmount = typedAmount;
      taxQualified = taxEligible && foreignAmount > 0 && foreignAmount >= taxRefundMin;
    }

    const refundFactor = taxQualified ? baseRefundFactor : 1;
    const netForeignAmount = foreignAmount * refundFactor;
    const convertedValue = netForeignAmount * localToHomeRate * fxMultiplier;
    const usdValue = (netForeignAmount / localPerUsd) * fxMultiplier;
    const taxShortfall = Math.max(0, taxRefundMin - foreignAmount);
    const taxProgressPct = taxRefundMin > 0
      ? Math.max(0, Math.min(100, (foreignAmount / taxRefundMin) * 100))
      : 100;

    return {
      foreignAmount,
      netForeignAmount,
      convertedValue,
      taxQualified,
      refundFactor,
      localToHomeRate,
      fxMultiplier,
      usdValue,
      taxShortfall,
      taxProgressPct
    };
  }

  function computeEntryUsdValue(entry, ratesUSD, fallbackRatesUSD) {
    if (!entry || typeof entry !== 'object') return 0;
    const netForeign = Number(entry.netForeignAmount);
    const curr = entry.foreignCurrency;
    const rates = ratesUSD || {};
    const fallbacks = fallbackRatesUSD || {};

    if (Number.isFinite(netForeign) && netForeign > 0 && curr && (rates[curr] > 0 || fallbacks[curr] > 0)) {
      const localPerUsd = rates[curr] > 0 ? rates[curr] : fallbacks[curr];
      const fxPct = Number.isFinite(entry.cardFxPct) && entry.cardFxPct >= 0 ? entry.cardFxPct : 0;
      const fxMultiplier = 1 + (fxPct / 100);
      return (netForeign / localPerUsd) * fxMultiplier;
    }

    const storedUsd = Number(entry.usdValue);
    return Number.isFinite(storedUsd) && storedUsd >= 0 ? storedUsd : 0;
  }

  function computeEntryHomeValue(entry, ratesUSD, homeCurrency, fallbackRatesUSD) {
    const rates = ratesUSD || {};
    const fallbacks = fallbackRatesUSD || {};
    const homePerUsd = rates[homeCurrency] > 0
      ? rates[homeCurrency]
      : (fallbacks[homeCurrency] > 0 ? fallbacks[homeCurrency] : 1);
    return computeEntryUsdValue(entry, rates, fallbacks) * homePerUsd;
  }

  function computePhComparison(params) {
    const foreignInPhp = Number(params.foreignInPhp);
    const phPrice = Number(params.phPrice);

    if (!Number.isFinite(phPrice) || phPrice <= 0 || !Number.isFinite(foreignInPhp) || foreignInPhp <= 0) {
      return { status: 'none', diffPhp: 0, pctDiff: 0, threshold: 20 };
    }

    const diffPhp = phPrice - foreignInPhp;
    const pctDiff = Math.abs((diffPhp / phPrice) * 100);
    const threshold = Math.max(20, Math.round(phPrice * 0.03));

    if (diffPhp > threshold) {
      return { status: 'save', diffPhp, pctDiff, threshold };
    }
    if (diffPhp < -threshold) {
      return { status: 'pricier', diffPhp, pctDiff, threshold };
    }
    return { status: 'same', diffPhp, pctDiff, threshold };
  }

  function computeRateDeltaPct(prevRatesUSD, nextRatesUSD, countryCurrency, homeCurrency) {
    if (!prevRatesUSD || !nextRatesUSD || !countryCurrency || !homeCurrency) return null;
    const prevLocal = Number(prevRatesUSD[countryCurrency]);
    const prevHome = Number(prevRatesUSD[homeCurrency]);
    const nextLocal = Number(nextRatesUSD[countryCurrency]);
    const nextHome = Number(nextRatesUSD[homeCurrency]);

    if (!(prevLocal > 0 && prevHome > 0 && nextLocal > 0 && nextHome > 0)) return null;

    const prevCross = prevHome / prevLocal;
    const nextCross = nextHome / nextLocal;
    const pct = ((nextCross - prevCross) / prevCross) * 100;
    if (!Number.isFinite(pct) || Math.abs(pct) < 0.01) return null;
    return pct;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeCsvCell(val) {
    let s = String(val == null ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function splitNumberEvenly(total, count, decimals) {
    const n = Number.isInteger(count) && count > 0 ? count : 1;
    const scale = Number.isInteger(decimals) && decimals >= 0 ? decimals : 2;
    const factor = Math.pow(10, scale);
    const totalUnits = Math.round((Number.isFinite(total) && total > 0 ? total : 0) * factor);
    const baseUnits = Math.floor(totalUnits / n);
    const remainder = totalUnits - (baseUnits * n);
    const shares = [];
    for (let i = 0; i < n; i += 1) {
      const units = baseUnits + (i < remainder ? 1 : 0);
      shares.push(units / factor);
    }
    return shares;
  }

  function splitExpenseAcrossTravelers(baseEntry, travelers) {
    if (!baseEntry || typeof baseEntry !== 'object') return [];
    const list = Array.isArray(travelers) && travelers.length > 0
      ? travelers.filter((t) => typeof t === 'string' && t.trim())
      : ['John', 'Arah', 'Paolo'];
    if (list.length === 0) return [];

    const foreignAmount = Number(baseEntry.foreignAmount);
    if (!Number.isFinite(foreignAmount) || foreignAmount <= 0) return [];

    const netForeignRaw = Number(baseEntry.netForeignAmount);
    const netForeignAmount = Number.isFinite(netForeignRaw) && netForeignRaw > 0 ? netForeignRaw : foreignAmount;
    const usdRaw = Number(baseEntry.usdValue);
    const usdValue = Number.isFinite(usdRaw) && usdRaw >= 0 ? usdRaw : 0;

    const curr = typeof baseEntry.foreignCurrency === 'string' ? baseEntry.foreignCurrency.toUpperCase() : '';
    const isZeroDecimalCurr = curr === 'KRW' || curr === 'JPY' || curr === 'VND';
    const foreignScale = isZeroDecimalCurr && Math.abs(foreignAmount - Math.round(foreignAmount)) < 1e-6 ? 0 : 2;
    const netScale = isZeroDecimalCurr && Math.abs(netForeignAmount - Math.round(netForeignAmount)) < 1e-6 ? 0 : 2;

    const foreignShares = splitNumberEvenly(foreignAmount, list.length, foreignScale);
    const netShares = splitNumberEvenly(netForeignAmount, list.length, netScale);
    const usdShares = splitNumberEvenly(usdValue, list.length, 4);

    const groupId = typeof baseEntry.id === 'string' && baseEntry.id.trim()
      ? baseEntry.id.trim()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const timestamp = typeof baseEntry.timestamp === 'string' && baseEntry.timestamp
      ? baseEntry.timestamp
      : new Date().toISOString();

    return list.map((traveler, idx) => ({
      id: `${groupId}_${idx}`,
      traveler,
      label: typeof baseEntry.label === 'string' && baseEntry.label.trim() ? baseEntry.label.trim() : 'Expense',
      foreignAmount: foreignShares[idx],
      netForeignAmount: netShares[idx],
      foreignSymbol: typeof baseEntry.foreignSymbol === 'string' ? baseEntry.foreignSymbol : '',
      foreignCurrency: typeof baseEntry.foreignCurrency === 'string' ? baseEntry.foreignCurrency : '',
      cardFxPct: Number.isFinite(baseEntry.cardFxPct) && baseEntry.cardFxPct >= 0 ? baseEntry.cardFxPct : 0,
      taxQualified: Boolean(baseEntry.taxQualified),
      usdValue: usdShares[idx],
      splitCount: list.length,
      splitGroupId: groupId,
      timestamp
    }));
  }

  return {
    computeConversion,
    computeEntryUsdValue,
    computeEntryHomeValue,
    computePhComparison,
    computeRateDeltaPct,
    splitExpenseAcrossTravelers,
    escapeHtml,
    sanitizeCsvCell
  };
}));
