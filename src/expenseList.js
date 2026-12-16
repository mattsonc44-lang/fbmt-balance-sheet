// Default budget expense categories and the locally cached list, used by
// the lender app and the customer budget forms.

const DEFAULT_EXPENSE_LIST = [
  'Seed','Fertilizer','Chemicals / Pesticides','Crop Insurance',
  'Fuel & Oil','Repairs & Maintenance','Custom Hire','Labor - Hired',
  'Land Rent / Cash Rent','Utilities','Trucking & Hauling',
  'Storage & Drying','Interest - Operating','Interest - Term Debt',
  'Accounting & Legal','Supplies','Veterinary & Medicine',
  'Feed - Purchased','Livestock Supplies','Real Estate Taxes',
  'Insurance - Farm','Depreciation','Other',
];

// Expense category list — bank-wide, same Supabase+cache pattern as commodity prices.
function loadExpenseListLocal() {
  try { const s=localStorage.getItem('fbmt_expenseList'); if(s) return JSON.parse(s); } catch {}
  return DEFAULT_EXPENSE_LIST.map((name,id)=>({id,name}));
}
function loadExpenseList() { return loadExpenseListLocal(); }

export { DEFAULT_EXPENSE_LIST, loadExpenseListLocal, loadExpenseList };
