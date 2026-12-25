-- Phase 3: Database RLS & financial restriction foundation (Rukayyah Pharmacy)
-- Keeps service_role workflows (POS commit RPC, Paystack verify/webhook, reports) working
-- while blocking direct anon/authenticated client access to financial tables.

alter table if exists public.orders enable row level security;
alter table if exists public.order_items enable row level security;
alter table if exists public.prescriptions enable row level security;

-- Drop legacy wide-open public ALL policies if present
drop policy if exists "Public access orders" on public.orders;
drop policy if exists "Public access order_items" on public.order_items;
drop policy if exists "Public access prescriptions" on public.prescriptions;

-- Drop prior service_role policies if re-running safely
drop policy if exists orders_service_role_all on public.orders;
drop policy if exists order_items_service_role_all on public.order_items;
drop policy if exists prescriptions_service_role_all on public.prescriptions;

-- Explicit service_role policies (server-side API routes & RPCs)
create policy orders_service_role_all
  on public.orders
  for all
  to service_role
  using (true)
  with check (true);

create policy order_items_service_role_all
  on public.order_items
  for all
  to service_role
  using (true)
  with check (true);

create policy prescriptions_service_role_all
  on public.prescriptions
  for all
  to service_role
  using (true)
  with check (true);

-- Optional guard if rider_wallet_entries exists in a target environment
do $$
begin
  if to_regclass('public.rider_wallet_entries') is not null then
    execute 'alter table public.rider_wallet_entries enable row level security';
    execute 'revoke all on table public.rider_wallet_entries from anon, authenticated';
    execute 'drop policy if exists rider_wallet_service_role_all on public.rider_wallet_entries';
    execute 'create policy rider_wallet_service_role_all on public.rider_wallet_entries for all to service_role using (true) with check (true)';
  end if;
end
$$;