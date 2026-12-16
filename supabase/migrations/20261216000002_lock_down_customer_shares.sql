-- Step 2 of 2. Apply ONLY AFTER the app version that uses the customer-share
-- Netlify function is live, or open customer links will stop working.
--
-- Closes the share tables to the public (anon) role. Before this, the anon
-- key — which ships to every browser — could read every share, PINs and
-- financial data included, and edit any of them. Customers now go through the
-- customer-share function (service role, PIN checked server-side).
-- Signed-in lenders keep their existing "manage own shares" policies.

drop policy if exists "Customers view via share_id"   on public.balance_sheet_shares;
drop policy if exists "Customers submit via share_id" on public.balance_sheet_shares;
drop policy if exists "Customers view via share_id"   on public.budget_shares;
drop policy if exists "Customers submit via share_id" on public.budget_shares;
drop policy if exists "Customers view via share_id"   on public.inspection_shares;
drop policy if exists "Customers submit via share_id" on public.inspection_shares;

revoke all on public.balance_sheet_shares from anon;
revoke all on public.budget_shares        from anon;
revoke all on public.inspection_shares    from anon;
