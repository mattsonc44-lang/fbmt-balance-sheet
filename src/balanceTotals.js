// Balance sheet math shared by the lender app (App.jsx) and the customer
// forms (CustomerForms.jsx). Plain functions, no React.

const numVal = v => Number(String(v||"").replace(/[^0-9.-]/g,""))||0;
// ── Balance sheet totals ────────────────────────────────────────────────────
// The ONE place assets, liabilities, working capital and net worth are worked
// out. The wizard, the printed balance sheet, saved-sheet totals, linked
// entity net worths, the "what changed" explainer and the customer form all
// call this, so they can't drift apart.

const shareOf = r => numVal(r.share || '100') / 100;

// Market livestock row value (before share %). Uses the detailed inputs
// (# head × avg weight × price per lb/cwt, or # head × $/head) when they give
// a non-zero total; otherwise the legacy single Value field, so sheets saved
// before the breakout keep working.
const marketLineValue = (r) => {
  const head  = numVal(r.number);
  const wt    = numVal(r.weightPerHd);
  const price = numVal(r.pricePerUnit);
  const basis = r.priceBasis || (wt > 0 ? 'cwt' : 'head');  // default to cwt when a weight is present
  let computed = 0;
  if (head > 0 && price > 0) {
    if (basis === 'head')     computed = head * price;
    else if (basis === 'lb')  computed = head * wt * price;
    else if (basis === 'cwt') computed = head * (wt / 100) * price;
  }
  return computed > 0 ? computed : numVal(r.value);
};

// Breeding stock row value (before share %): # head × $/head when both are
// entered, otherwise the legacy single Value field.
const breedingLineValue = (r) => {
  const computed = numVal(r.number) * numVal(r.valuePerHd);
  return computed > 0 ? computed : numVal(r.value);
};

// Real-estate row value. Bases: 'acre' (default/legacy) acres × valuePerAcre;
// 'lot' flat $/lot; 'total' lump value. valuePerAcre holds the number entered
// under any basis.
const reLineValue = (r) => {
  const basis = r.valueBasis || 'acre';
  const vpu = numVal(r.valuePerAcre);
  return basis === 'acre' ? numVal(r.acres) * vpu : vpu;
};

// Lender's per-row depreciation haircut on vehicles / equipment, as a percent
// (0-100). Blank = no haircut. The borrower's stated value is left untouched.
const depVal = (r) => {
  const d = Math.max(0, Math.min(100, numVal(r.depreciation)));
  return numVal(r.value) * (1 - d / 100);
};

// Owner's % stake in a business attached to a personal financial statement.
// A blank box means 100% (the box's placeholder); otherwise clamp to 0-100.
const pfsOwnershipPct = (b) => {
  const v = b && b.ownershipPct;
  if (v === '' || v == null) return 100;
  const pct = Number(v);
  return Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 100;
};

// Owner's share of each linked entity's net worth. nwByName maps entity
// name → that entity's net worth. Ownership defaults to 100%.
const linkedEntitiesValue = (linkedEntities, nwByName) =>
  (Array.isArray(linkedEntities) ? linkedEntities : []).reduce((s, e) => {
    const name = typeof e === 'string' ? e : (e && e.name);
    if (!name) return s;
    const pct = numVal((e && e.ownership) || '100') || 100;
    return s + (Number((nwByName || {})[name]) || 0) * (pct / 100);
  }, 0);

// opts.linkedEntityVal: value of linked entities to add as an asset (the
//   caller works it out, since it needs other sheets).
// opts.applyDepreciation: false shows stated values for vehicles/equipment
//   (the customer form, where the lender's haircut doesn't apply).
// opts.agOnly: true keeps the ag totals even on a personal financial
//   statement (the printed ag balance sheet layout).
function computeBalanceTotals(d, { linkedEntityVal = 0, applyDepreciation = true, agOnly = false } = {}) {
  d = d || {};
  const n = numVal;
  const sum = (arr, f) => (Array.isArray(arr) ? arr : []).reduce((s, r) => s + (r ? f(r) : 0), 0);

  // Current assets
  const cash            = n(d.cashGlacier) + sum(d.cashOther, r => n(r.amount));
  const receivables     = sum(d.receivables, r => n(r.amount));
  const federalPayments = Array.isArray(d.federalPayments) ? sum(d.federalPayments, r => n(r.amount)) : n(d.federalPayments);
  const marketLivestock = sum(d.livestockMarket, r => marketLineValue(r) * shareOf(r));
  const farmProducts    = sum(d.farmProducts, r => n(r.quantity) * n(r.pricePerUnit) * shareOf(r));
  const cropInvestment  = sum(d.cropInvestment, r => n(r.acres) * n(r.valuePerAcre));
  const supplies        = sum(d.supplies, r => n(r.value));
  const otherCurrent    = sum(d.otherCurrent, r => n(r.amount));
  const totalCurrentAssets = cash + receivables + federalPayments + marketLivestock + farmProducts + cropInvestment + supplies + otherCurrent;

  // Long-term assets
  const assetValue    = applyDepreciation ? depVal : (r => n(r.value));
  const breedingStock = sum(d.breedingStock, r => breedingLineValue(r) * shareOf(r));
  const realEstate    = sum(d.realEstate, reLineValue);
  const reContracts   = sum(d.reContracts, r => n(r.amount));
  const vehicles      = sum(d.vehicles, assetValue);
  const machinery     = sum(d.machinery, assetValue);
  const otherAssets   = sum(d.otherAssets, r => n(r.amount));
  const totalLTAssets = breedingStock + realEstate + reContracts + vehicles + machinery + otherAssets;

  // Current liabilities
  const operatingNotes = sum(d.operatingNotes, r => n(r.balance));
  const accountsDue    = sum(d.accountsDue, r => n(r.amount));
  const intermedCurrent   = sum(d.intermediatDebt, r => n(r.annualPmt));
  const intermedLT        = sum(d.intermediatDebt, r => Math.max(0, n(r.principal) - n(r.annualPmt)));
  const intermedPrincipal = sum(d.intermediatDebt, r => n(r.principal));
  // Unified reDebt: the next payment covers accrued interest first; only the
  // rest reduces principal. Principal reduction + accrued interest are
  // current; the remaining principal is long-term. Legacy reCurrent and
  // reMortgages arrays still count so older sheets keep working.
  const reDebtPrinCurrent = sum(d.reDebt, r => Math.max(0, n(r.annualPmt) - n(r.accruedInterest)));
  const reDebtAccrued     = sum(d.reDebt, r => n(r.accruedInterest));
  const reDebtLT          = sum(d.reDebt, r => Math.max(0, n(r.principal) - Math.max(0, n(r.annualPmt) - n(r.accruedInterest))));
  const reCurrent    = sum(d.reCurrent, r => n(r.annualPmt)) + reDebtPrinCurrent + reDebtAccrued;
  const taxesDue     = n(d.taxesDue);
  const otherCurrentLiab = sum(d.otherCurrentLiab, r => n(r.amount));
  const totalCurrentLiab = operatingNotes + accountsDue + intermedCurrent + reCurrent + taxesDue + otherCurrentLiab;

  // Long-term liabilities
  const reMortgages      = sum(d.reMortgages, r => n(r.principal)) + reDebtLT;
  const otherLiabilities = sum(d.otherLiabilities, r => n(r.balance));
  const totalLTLiab      = intermedLT + reMortgages + otherLiabilities;

  let totalAssets      = totalCurrentAssets + totalLTAssets + linkedEntityVal;
  let totalLiabilities = totalCurrentLiab + totalLTLiab;

  // Personal financial statements use their own schedules. Each linked
  // business's adjusted equity × ownership % counts as an asset.
  let pfsBizEquityShare = 0;
  if (d.sheetType === 'pfs' && !agOnly) {
    pfsBizEquityShare = sum(d.pfsLinkedBusinesses, b => {
      const e = b.extract || {};
      const adjA = n(e.totalAssets) + sum(b.manualAssets, r => n(r.amount));
      const adjL = n(e.totalLiabilities) + sum(b.manualLiabilities, r => n(r.amount));
      return (adjA - adjL) * (pfsOwnershipPct(b) / 100);
    });
    totalAssets =
        sum(d.pfsCash, r => n(r.balance))
      + sum(d.pfsSecurities, r => n(r.marketValue))
      + sum(d.pfsLifeInsurance, r => n(r.cashValue))
      + sum(d.pfsReceivables, r => n(r.marketValue))
      + sum(d.pfsRealEstate, r => n(r.marketValue))
      + n(d.assetProfitSharing) + n(d.assetPensionIRA)
      + n(d.assetAutos) + n(d.assetPersonalProperty)
      + n(d.assetOther1Amt) + n(d.assetOther2Amt)
      + pfsBizEquityShare
      + linkedEntityVal;
    totalLiabilities =
        sum(d.pfsShortTermNotes, r => n(r.balance))
      + sum(d.pfsCreditAccounts, r => n(r.balance))
      + sum(d.pfsLifeInsurance, r => n(r.loans))
      + sum(d.pfsRealEstate, r => n(r.mortgageBalance))
      + n(d.liabTaxes) + n(d.liabOther1Amt) + n(d.liabOther2Amt);
  }

  return {
    cash, receivables, federalPayments, marketLivestock, farmProducts, cropInvestment,
    supplies, otherCurrent, totalCurrentAssets,
    breedingStock, realEstate, reContracts, vehicles, machinery, otherAssets, totalLTAssets,
    linkedEntityVal, pfsBizEquityShare, totalAssets,
    operatingNotes, accountsDue, intermedCurrent, intermedLT, intermedPrincipal,
    reDebtPrinCurrent, reDebtAccrued, reDebtLT, reCurrent, taxesDue, otherCurrentLiab,
    totalCurrentLiab, reMortgages, otherLiabilities, totalLTLiab, totalLiabilities,
    workingCapital: totalCurrentAssets - totalCurrentLiab,
    netWorth: totalAssets - totalLiabilities,
  };
}

export {
  numVal,
  shareOf,
  marketLineValue,
  breedingLineValue,
  reLineValue,
  depVal,
  pfsOwnershipPct,
  linkedEntitiesValue,
  computeBalanceTotals,
};
