-- 1. Backfill any NULL dispatch_gate_status rows safely before/alongside constraint checks
update public.orders
set dispatch_gate_status = case
  when coalesce(upper(channel), '') = 'POS_STORE'
    and coalesce(upper(payment_status), '') = 'PAID'
    then 'CLEARED_POS'
  when coalesce(upper(payment_status), '') = 'PAID'
    and coalesce(upper(fulfilment_status), '') = 'SEALED_READY'
    then 'READY_FOR_DISPATCH'
  when coalesce(upper(payment_status), '') = 'PAID'
    then 'AWAITING_SEAL'
  else 'AWAITING_PAYMENT'
end
where dispatch_gate_status is null;

-- 2. Set a safe database default for future inserts
alter table public.orders
  alter column dispatch_gate_status set default 'AWAITING_PAYMENT';

-- 3. Keep dispatch_gate_status synchronized on INSERT/UPDATE for POS vs online orders
create or replace function public.sync_order_dispatch_gate_status()
returns trigger
language plpgsql
as $$
begin
  if new.dispatch_gate_status is null or btrim(new.dispatch_gate_status) = '' then
    if coalesce(upper(new.channel), '') = 'POS_STORE'
       and coalesce(upper(new.payment_status), '') = 'PAID' then
      new.dispatch_gate_status := 'CLEARED_POS';
    elsif coalesce(upper(new.payment_status), '') = 'PAID'
      and coalesce(upper(new.fulfilment_status), '') = 'SEALED_READY' then
      new.dispatch_gate_status := 'READY_FOR_DISPATCH';
    elsif coalesce(upper(new.payment_status), '') = 'PAID' then
      new.dispatch_gate_status := 'AWAITING_SEAL';
    else
      new.dispatch_gate_status := 'AWAITING_PAYMENT';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_order_dispatch_gate_status on public.orders;
create trigger trg_sync_order_dispatch_gate_status
  before insert or update of channel, payment_status, fulfilment_status, dispatch_gate_status
  on public.orders
  for each row
  execute function public.sync_order_dispatch_gate_status();