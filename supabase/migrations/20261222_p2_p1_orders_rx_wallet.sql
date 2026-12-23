-- P1/P2: Order-RX linkage, rider assignment, idempotency, wallet ledger, and daily dues

alter table public.orders
  add column if not exists prescription_id uuid,
  add column if not exists rider_id uuid,
  add column if not exists fulfilment_status text not null default 'AWAITING_PACKING',
  add column if not exists sealed_at timestamptz,
  add column if not exists sealed_by uuid;

create unique index if not exists orders_payment_reference_uidx
  on public.orders (payment_reference)
  where payment_reference is not null and length(trim(payment_reference)) > 0;

create table if not exists public.rider_wallet_entries (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null,
  order_id uuid references public.orders(id) on delete set null,
  entry_type text not null check (entry_type in ('CREDIT_DELIVERY', 'PAYOUT', 'ADJUSTMENT')),
  status text not null default 'AVAILABLE' check (status in ('PENDING', 'AVAILABLE', 'SETTLED')),
  amount numeric(12,2) not null,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists rider_wallet_entries_rider_idx
  on public.rider_wallet_entries (rider_id, created_at desc);

create or replace view public.manager_daily_riders_due as
select
  date_trunc('day', e.created_at)::date as due_date,
  e.rider_id,
  count(*) filter (where e.entry_type = 'CREDIT_DELIVERY') as deliveries_count,
  coalesce(sum(e.amount) filter (where e.entry_type = 'CREDIT_DELIVERY'), 0) as fees_earned,
  coalesce(abs(sum(e.amount)) filter (where e.entry_type = 'PAYOUT'), 0) as prior_payouts,
  coalesce(sum(e.amount), 0) as net_due
from public.rider_wallet_entries e
group by 1, 2;
