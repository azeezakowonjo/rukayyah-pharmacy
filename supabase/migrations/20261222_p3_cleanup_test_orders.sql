-- P3: Remove synthetic smoke-test orders after final end-to-end verification
delete from public.rider_wallet_entries
where order_id in (
  select id from public.orders
  where order_ref in ('POS-224715', 'POS-795649', 'POS-381671')
);

delete from public.order_items
where order_id in (
  select id from public.orders
  where order_ref in ('POS-224715', 'POS-795649', 'POS-381671')
);

delete from public.orders
where order_ref in ('POS-224715', 'POS-795649', 'POS-381671');
