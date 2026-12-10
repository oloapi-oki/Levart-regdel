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

  const ALLOWED_BACKUP_V1_KEYS = new Set(['version', 'exportedAt', 'entries']);
  const ALLOWED_BACKUP_V2_KEYS = new Set([
    'version',
    'exportedAt',
    'entries',
    'preferences',
    'rates',
    'theme',
    'soundEnabled'
  ]);
  const ALLOWED_PREF_KEYS = new Set([
    'selectedTraveler',
    'selectedCountry',
    'homeCurrency',
    'selectedCategory',
    'taxFreeEnabled',
    'cardFxPct',
    'cardLabel'
  ]);
  const ALLOWED_RATE_KEYS = new Set(['ratesUSD', 'lastUpdated', 'providerUpdated']);
  const ALLOWED_BACKUP_ENTRY_KEYS = new Set([
    'id',
    'traveler',
    'label',
    'foreignAmount',
    'netForeignAmount',
    'foreignSymbol',
    'foreignCurrency',
    'cardFxPct',
    'taxQualified',
    'usdValue',
    'splitCount',
    'splitGroupId',
    'timestamp'
  ]);

  function isPlainObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
  }

  function validateBackupEntry(raw, index, allowedTravelers) {
    const pos = `entry #${index + 1}`;
    if (!isPlainObject(raw)) {
      return { ok: false, error: `Invalid ${pos}: expected an expense object.` };
    }

    const keys = Object.keys(raw);
    for (let i = 0; i < keys.length; i += 1) {
      if (!ALLOWED_BACKUP_ENTRY_KEYS.has(keys[i])) {
        return { ok: false, error: `Unsupported field "${keys[i]}" in ${pos}.` };
      }
    }

    const travelers = Array.isArray(allowedTravelers) && allowedTravelers.length > 0
      ? allowedTravelers
      : ['John', 'Arah', 'Paolo'];
    if (typeof raw.traveler !== 'string' || !travelers.includes(raw.traveler)) {
      return { ok: false, error: `Invalid or unsupported traveler in ${pos}.` };
    }

    if (typeof raw.foreignAmount !== 'number' || !Number.isFinite(raw.foreignAmount) || raw.foreignAmount <= 0) {
      return { ok: false, error: `Invalid foreignAmount in ${pos}.` };
    }

    if (typeof raw.usdValue !== 'number' || !Number.isFinite(raw.usdValue) || raw.usdValue < 0) {
      return { ok: false, error: `Invalid usdValue in ${pos}.` };
    }

    let id;
    if (raw.id !== undefined) {
      if (typeof raw.id !== 'string' || !raw.id.trim() || raw.id.trim().length > 80) {
        return { ok: false, error: `Invalid id in ${pos}.` };
      }
      id = raw.id.trim();
    } else {
      id = `${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;
    }

    let label = 'Expense';
    if (raw.label !== undefined) {
      if (typeof raw.label !== 'string') {
        return { ok: false, error: `Invalid label in ${pos}.` };
      }
      const trimmed = raw.label.trim().slice(0, 80);
      if (trimmed) label = trimmed;
    }

    let netForeignAmount;
    if (raw.netForeignAmount !== undefined) {
      if (typeof raw.netForeignAmount !== 'number' || !Number.isFinite(raw.netForeignAmount) || raw.netForeignAmount <= 0) {
        return { ok: false, error: `Invalid netForeignAmount in ${pos}.` };
      }
      netForeignAmount = raw.netForeignAmount;
    }

    let foreignSymbol = '';
    if (raw.foreignSymbol !== undefined) {
      if (typeof raw.foreignSymbol !== 'string') {
        return { ok: false, error: `Invalid foreignSymbol in ${pos}.` };
      }
      foreignSymbol = raw.foreignSymbol.replace(/[<>]/g, '').trim().slice(0, 6);
    }

    let foreignCurrency = '';
    if (raw.foreignCurrency !== undefined) {
      if (typeof raw.foreignCurrency !== 'string') {
        return { ok: false, error: `Invalid foreignCurrency in ${pos}.` };
      }
      const cleanedCurrency = raw.foreignCurrency.trim().toUpperCase();
      if (cleanedCurrency && !/^[A-Z]{3,6}$/.test(cleanedCurrency)) {
        return { ok: false, error: `Invalid foreignCurrency in ${pos}.` };
      }
      foreignCurrency = cleanedCurrency;
    }

    let cardFxPct = 0;
    if (raw.cardFxPct !== undefined) {
      if (typeof raw.cardFxPct !== 'number' || !Number.isFinite(raw.cardFxPct) || raw.cardFxPct < 0 || raw.cardFxPct > 100) {
        return { ok: false, error: `Invalid cardFxPct in ${pos}.` };
      }
      cardFxPct = raw.cardFxPct;
    }

    let taxQualified = false;
    if (raw.taxQualified !== undefined) {
      if (typeof raw.taxQualified !== 'boolean') {
        return { ok: false, error: `Invalid taxQualified flag in ${pos}.` };
      }
      taxQualified = raw.taxQualified;
    }

    let splitCount;
    if (raw.splitCount !== undefined) {
      if (!Number.isInteger(raw.splitCount) || raw.splitCount < 2 || raw.splitCount > 12) {
        return { ok: false, error: `Invalid splitCount in ${pos}.` };
      }
      splitCount = raw.splitCount;
    }

    let splitGroupId;
    if (raw.splitGroupId !== undefined) {
      if (typeof raw.splitGroupId !== 'string' || !raw.splitGroupId.trim() || !/^[A-Za-z0-9_-]{1,64}$/.test(raw.splitGroupId.trim())) {
        return { ok: false, error: `Invalid splitGroupId in ${pos}.` };
      }
      splitGroupId = raw.splitGroupId.trim();
    }

    let timestamp = new Date().toISOString();
    if (raw.timestamp !== undefined) {
      if (typeof raw.timestamp !== 'string' || Number.isNaN(Date.parse(raw.timestamp))) {
        return { ok: false, error: `Invalid timestamp in ${pos}.` };
      }
      timestamp = raw.timestamp;
    }

    const entry = {
      id,
      traveler: raw.traveler,
      label,
      foreignAmount: raw.foreignAmount,
      foreignSymbol,
      foreignCurrency,
      cardFxPct,
      taxQualified,
      usdValue: raw.usdValue,
      timestamp
    };
    if (netForeignAmount !== undefined) entry.netForeignAmount = netForeignAmount;
    if (splitCount !== undefined) entry.splitCount = splitCount;
    if (splitGroupId !== undefined) entry.splitGroupId = splitGroupId;

    return { ok: true, entry };
  }

  function validateBackupPreferences(raw, opts) {
    if (!isPlainObject(raw)) {
      return { ok: false, error: 'Invalid preferences object in backup.' };
    }
    const keys = Object.keys(raw);
    for (let i = 0; i < keys.length; i += 1) {
      if (!ALLOWED_PREF_KEYS.has(keys[i])) {
        return { ok: false, error: `Unsupported preference field "${keys[i]}".` };
      }
    }

    const allowedTravelers = Array.isArray(opts.allowedTravelers) ? opts.allowedTravelers : ['John', 'Arah', 'Paolo'];
    const allowedCountries = Array.isArray(opts.allowedCountries) ? opts.allowedCountries : ['KR', 'JP', 'VN', 'SG', 'TW'];
    const allowedHomeCurrencies = Array.isArray(opts.allowedHomeCurrencies)
      ? opts.allowedHomeCurrencies
      : ['PHP', 'USD', 'EUR', 'AUD', 'GBP', 'CAD', 'SGD'];
    const allowedCategories = Array.isArray(opts.allowedCategories)
      ? opts.allowedCategories
      : ['general', 'souvenirs', 'coffee', 'dinein', 'transit', 'apparel', 'shoes', 'bags', 'health', 'electronics'];

    const clean = {};
    if (raw.selectedTraveler !== undefined) {
      if (typeof raw.selectedTraveler !== 'string' || !allowedTravelers.includes(raw.selectedTraveler)) {
        return { ok: false, error: 'Invalid selectedTraveler in backup preferences.' };
      }
      clean.selectedTraveler = raw.selectedTraveler;
    }
    if (raw.selectedCountry !== undefined) {
      if (typeof raw.selectedCountry !== 'string' || !allowedCountries.includes(raw.selectedCountry)) {
        return { ok: false, error: 'Invalid selectedCountry in backup preferences.' };
      }
      clean.selectedCountry = raw.selectedCountry;
    }
    if (raw.homeCurrency !== undefined) {
      if (typeof raw.homeCurrency !== 'string' || !allowedHomeCurrencies.includes(raw.homeCurrency)) {
        return { ok: false, error: 'Invalid homeCurrency in backup preferences.' };
      }
      clean.homeCurrency = raw.homeCurrency;
    }
    if (raw.selectedCategory !== undefined) {
      if (typeof raw.selectedCategory !== 'string' || !allowedCategories.includes(raw.selectedCategory)) {
        return { ok: false, error: 'Invalid selectedCategory in backup preferences.' };
      }
      clean.selectedCategory = raw.selectedCategory;
    }
    if (raw.taxFreeEnabled !== undefined) {
      if (typeof raw.taxFreeEnabled !== 'boolean') {
        return { ok: false, error: 'Invalid taxFreeEnabled in backup preferences.' };
      }
      clean.taxFreeEnabled = raw.taxFreeEnabled;
    }
    if (raw.cardFxPct !== undefined) {
      if (typeof raw.cardFxPct !== 'number' || !Number.isFinite(raw.cardFxPct) || raw.cardFxPct < 0 || raw.cardFxPct > 100) {
        return { ok: false, error: 'Invalid cardFxPct in backup preferences.' };
      }
      clean.cardFxPct = raw.cardFxPct;
    }
    if (raw.cardLabel !== undefined) {
      if (typeof raw.cardLabel !== 'string' || !raw.cardLabel.trim() || raw.cardLabel.trim().length > 60) {
        return { ok: false, error: 'Invalid cardLabel in backup preferences.' };
      }
      clean.cardLabel = raw.cardLabel.trim();
    }

    return { ok: true, preferences: clean };
  }

  function validateBackupRates(raw) {
    if (raw === null) return { ok: true, rates: null };
    if (!isPlainObject(raw)) {
      return { ok: false, error: 'Invalid rates object in backup.' };
    }
    const keys = Object.keys(raw);
    for (let i = 0; i < keys.length; i += 1) {
      if (!ALLOWED_RATE_KEYS.has(keys[i])) {
        return { ok: false, error: `Unsupported rates field "${keys[i]}".` };
      }
    }
    if (!isPlainObject(raw.ratesUSD)) {
      return { ok: false, error: 'Backup rates object is missing ratesUSD.' };
    }
    const rateEntries = Object.entries(raw.ratesUSD);
    if (rateEntries.length === 0) {
      return { ok: false, error: 'Backup ratesUSD map cannot be empty.' };
    }
    const cleanRatesUSD = {};
    for (let i = 0; i < rateEntries.length; i += 1) {
      const code = rateEntries[i][0];
      const val = rateEntries[i][1];
      if (!/^[A-Z]{3,6}$/.test(code) || typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
        return { ok: false, error: `Invalid exchange rate for "${code}".` };
      }
      cleanRatesUSD[code] = val;
    }
    let lastUpdated = null;
    if (raw.lastUpdated !== undefined && raw.lastUpdated !== null) {
      if (typeof raw.lastUpdated !== 'string' || Number.isNaN(Date.parse(raw.lastUpdated))) {
        return { ok: false, error: 'Invalid rates lastUpdated timestamp.' };
      }
      lastUpdated = raw.lastUpdated;
    }
    let providerUpdated = null;
    if (raw.providerUpdated !== undefined && raw.providerUpdated !== null) {
      if (typeof raw.providerUpdated !== 'number' || !Number.isFinite(raw.providerUpdated) || raw.providerUpdated <= 0) {
        return { ok: false, error: 'Invalid rates providerUpdated timestamp.' };
      }
      providerUpdated = raw.providerUpdated;
    }
    return {
      ok: true,
      rates: {
        ratesUSD: cleanRatesUSD,
        lastUpdated,
        providerUpdated
      }
    };
  }

  function validateBackupPayload(parsed, options) {
    const opts = options || {};
    const allowedTravelers = Array.isArray(opts.allowedTravelers) ? opts.allowedTravelers : ['John', 'Arah', 'Paolo'];

    let rawEntries = null;
    let exportedAt = null;
    let version = 1;
    let preferences;
    let rates;
    let theme;
    let soundEnabled;

    if (Array.isArray(parsed)) {
      rawEntries = parsed;
    } else if (isPlainObject(parsed)) {
      if (parsed.version !== 1 && parsed.version !== 2) {
        return { ok: false, error: 'Unsupported or missing backup version.' };
      }
      version = parsed.version;
      const allowedTopKeys = version === 1 ? ALLOWED_BACKUP_V1_KEYS : ALLOWED_BACKUP_V2_KEYS;
      const topKeys = Object.keys(parsed);
      for (let i = 0; i < topKeys.length; i += 1) {
        if (!allowedTopKeys.has(topKeys[i])) {
          return { ok: false, error: `Unsupported backup field "${topKeys[i]}".` };
        }
      }
      if (parsed.exportedAt !== undefined) {
        if (typeof parsed.exportedAt !== 'string' || Number.isNaN(Date.parse(parsed.exportedAt))) {
          return { ok: false, error: 'Invalid backup exportedAt timestamp.' };
        }
        exportedAt = parsed.exportedAt;
      }
      if (!Array.isArray(parsed.entries)) {
        return { ok: false, error: 'Backup file is missing a valid entries list.' };
      }
      rawEntries = parsed.entries;

      if (version === 2) {
        if (parsed.preferences !== undefined) {
          const prefRes = validateBackupPreferences(parsed.preferences, opts);
          if (!prefRes.ok) return prefRes;
          preferences = prefRes.preferences;
        }
        if (parsed.rates !== undefined) {
          const rateRes = validateBackupRates(parsed.rates);
          if (!rateRes.ok) return rateRes;
          rates = rateRes.rates;
        }
        if (parsed.theme !== undefined && parsed.theme !== null) {
          if (parsed.theme !== 'light' && parsed.theme !== 'dark') {
            return { ok: false, error: 'Invalid theme setting in backup.' };
          }
          theme = parsed.theme;
        }
        if (parsed.soundEnabled !== undefined && parsed.soundEnabled !== null) {
          if (typeof parsed.soundEnabled !== 'boolean') {
            return { ok: false, error: 'Invalid soundEnabled flag in backup.' };
          }
          soundEnabled = parsed.soundEnabled;
        }
      }
    } else {
      return { ok: false, error: 'Invalid backup file format.' };
    }

    if (version === 1 && rawEntries.length === 0) {
      return { ok: false, error: 'Backup file contains no expense entries.' };
    }
    if (version === 2 && rawEntries.length === 0 && !preferences && !rates) {
      return { ok: false, error: 'Backup file contains no restorable data.' };
    }

    const entries = [];
    const seenIds = new Set();
    for (let i = 0; i < rawEntries.length; i += 1) {
      const res = validateBackupEntry(rawEntries[i], i, allowedTravelers);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      if (seenIds.has(res.entry.id)) {
        return { ok: false, error: `Duplicate entry ID "${res.entry.id}" in backup file.` };
      }
      seenIds.add(res.entry.id);
      entries.push(res.entry);
    }

    entries.sort((a, b) => Date.parse(b.timestamp || 0) - Date.parse(a.timestamp || 0));

    return {
      ok: true,
      version,
      exportedAt,
      entries,
      preferences,
      rates,
      theme,
      soundEnabled
    };
  }

  return {
    computeConversion,
    computeEntryUsdValue,
    computeEntryHomeValue,
    computePhComparison,
    computeRateDeltaPct,
    splitExpenseAcrossTravelers,
    validateBackupPayload,
    escapeHtml,
    sanitizeCsvCell
  };
}));
