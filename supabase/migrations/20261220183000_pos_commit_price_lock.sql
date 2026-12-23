-- Migration: Lock POS commit pricing to catalog and align order_items columns
-- Verified against: POS-LOCK-182208 (RUK-INS-MIX -> subtotal 12350.00, cold_chain 1500.00, total 13850.00)

begin;

create or replace function public.commit_pos_order(
  p_customer_name text,
  p_customer_phone text,
  p_delivery_address text,
  p_items jsonb,
  p_order_ref text,
  p_payment_gateway text,
  p_payment_reference text,
  p_pharmacist_signoff text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_item record;
  v_prod record;
  v_id uuid;
  v_stock integer;
  v_unit_cost numeric;
  v_unit_retail numeric;
  v_item_cold_fee numeric;
  v_line_total numeric;
  v_subtotal numeric := 0;
  v_delivery_fee numeric := 0;
  v_order_id uuid;
  v_payload jsonb;
  v_rec public.orders;
  v_inserted_order public.orders;
  v_cold_chain boolean := false;
  v_cold_chain_fee numeric := 0;
  v_label_verified boolean := false;
  v_clean_ref text := btrim(coalesce(p_order_ref, ''));
  v_clean_pay_ref text := btrim(coalesce(p_payment_reference, ''));
begin
  if v_clean_ref = '' then
    raise exception 'Order reference is required' using errcode = '22023';
  end if;

  if exists (select 1 from public.orders o where o.order_ref = v_clean_ref) then
    raise exception 'Duplicate order_ref: %', v_clean_ref using errcode = '23505';
  end if;

  if p_payment_gateway not in ('PAYSTACK', 'FLUTTERWAVE', 'POS_TERMINAL_TRANSFER') then
    raise exception 'Unsupported POS payment gateway: %', p_payment_gateway using errcode = '23514';
  end if;

  if length(v_clean_pay_ref) < 4 then
    raise exception 'Payment reference is required before POS commit' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one POS item is required' using errcode = '22023';
  end if;

  v_label_verified := nullif(trim(coalesce(p_pharmacist_signoff, '')), '') is not null;
  v_order_id := gen_random_uuid();

  -- Lock products, validate stock, compute catalog-backed totals, and decrement stock
  for v_item in
    select
      coalesce(nullif(trim(elem->>'medicine_id'), ''), nullif(trim(elem->>'sku'), '')) as item_key,
      sum(coalesce((elem->>'qty')::int, (elem->>'quantity')::int, 0))::int as req_qty
    from jsonb_array_elements(p_items) as elem
    group by coalesce(nullif(trim(elem->>'medicine_id'), ''), nullif(trim(elem->>'sku'), ''))
  loop
    if v_item.item_key is null or v_item.req_qty <= 0 then
      raise exception 'Invalid POS item payload' using errcode = '22023';
    end if;

    if v_item.item_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_id := v_item.item_key::uuid;
      select p.*,
             coalesce(nullif(to_jsonb(p)->>'stock_qty', '')::int, nullif(to_jsonb(p)->>'stock', '')::int, 0) as current_stock
        into v_prod
      from public.products p
      where p.id = v_id
      for update;
    else
      select p.*,
             coalesce(nullif(to_jsonb(p)->>'stock_qty', '')::int, nullif(to_jsonb(p)->>'stock', '')::int, 0) as current_stock
        into v_prod
      from public.products p
      where to_jsonb(p)->>'sku' = v_item.item_key
         or to_jsonb(p)->>'code' = v_item.item_key
      for update;
    end if;

    if not found then
      raise exception 'Medicine not found: %', v_item.item_key using errcode = '22023';
    end if;

    v_stock := v_prod.current_stock;
    if v_stock < v_item.req_qty then
      raise exception 'Insufficient stock for % (available: %, requested: %)',
        v_prod.id, v_stock, v_item.req_qty using errcode = 'P0001';
    end if;

    v_unit_retail := coalesce(
      nullif(to_jsonb(v_prod)->>'retail_price', '')::numeric,
      nullif(to_jsonb(v_prod)->>'unit_retail_price', '')::numeric,
      nullif(to_jsonb(v_prod)->>'price', '')::numeric,
      0
    );
    v_unit_cost := coalesce(
      nullif(to_jsonb(v_prod)->>'cost_price', '')::numeric,
      nullif(to_jsonb(v_prod)->>'unit_cost_price', '')::numeric,
      v_unit_retail
    );
    v_line_total := v_unit_retail * v_item.req_qty;
    v_subtotal := v_subtotal + v_line_total;

    if coalesce((to_jsonb(v_prod)->>'cold_chain_required')::boolean, false) then
      v_cold_chain := true;
      v_cold_chain_fee := greatest(
        v_cold_chain_fee,
        coalesce(nullif(to_jsonb(v_prod)->>'cold_chain_fee', '')::numeric, 0)
      );
    end if;

    update public.products
      set stock_qty = v_stock - v_item.req_qty
    where id = v_prod.id;
  end loop;

  v_payload := jsonb_strip_nulls(jsonb_build_object(
    'id', v_order_id,
    'order_ref', v_clean_ref,
    'reference', v_clean_ref,
    'channel', 'POS_STORE',
    'delivery_zone', 'WALK_IN',
    'delivery_fee', v_delivery_fee,
    'cold_chain_required', v_cold_chain,
    'cold_chain_fee', v_cold_chain_fee,
    'cold_chain_verified', v_cold_chain,
    'dosage_label_verified', v_label_verified,
    'tamper_seal_verified', v_label_verified,
    'customer_name', p_customer_name,
    'customer_phone', coalesce(nullif(btrim(p_customer_phone), ''), 'POS-COUNTER'),
    'delivery_address', coalesce(nullif(btrim(p_delivery_address), ''), '8/9 Sokoto Road, Beside Union Bank, Samaru, Zaria'),
    'payment_gateway', p_payment_gateway,
    'payment_reference', v_clean_pay_ref,
    'pharmacist_signoff', nullif(trim(coalesce(p_pharmacist_signoff, '')), ''),
    'notes', nullif(trim(coalesce(p_pharmacist_signoff, '')), ''),
    'items', p_items,
    'subtotal_amount', v_subtotal,
    'total_amount', v_subtotal + v_delivery_fee + v_cold_chain_fee,
    'total', v_subtotal + v_delivery_fee + v_cold_chain_fee,
    'status', 'PAID',
    'payment_status', 'PAID',
    'is_paid_verified', true,
    'stock_deducted', true
  ));

  v_rec := jsonb_populate_record(null::public.orders, v_payload);
  v_rec.id := coalesce(v_rec.id, v_order_id);

  insert into public.orders
  select (v_rec).*
  returning * into v_inserted_order;

  -- Insert line items (line_total is generated by Postgres; omit from INSERT)
  for v_item in
    select
      coalesce(nullif(trim(elem->>'medicine_id'), ''), nullif(trim(elem->>'sku'), '')) as item_key,
      sum(coalesce((elem->>'qty')::int, (elem->>'quantity')::int, 0))::int as req_qty
    from jsonb_array_elements(p_items) as elem
    group by coalesce(nullif(trim(elem->>'medicine_id'), ''), nullif(trim(elem->>'sku'), ''))
  loop
    if v_item.item_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select p.* into v_prod from public.products p where p.id = v_item.item_key::uuid;
    else
      select p.* into v_prod
      from public.products p
      where to_jsonb(p)->>'sku' = v_item.item_key
         or to_jsonb(p)->>'code' = v_item.item_key;
    end if;

    v_unit_retail := coalesce(
      nullif(to_jsonb(v_prod)->>'retail_price', '')::numeric,
      nullif(to_jsonb(v_prod)->>'unit_retail_price', '')::numeric,
      nullif(to_jsonb(v_prod)->>'price', '')::numeric,
      0
    );
    v_unit_cost := coalesce(
      nullif(to_jsonb(v_prod)->>'cost_price', '')::numeric,
      nullif(to_jsonb(v_prod)->>'unit_cost_price', '')::numeric,
      v_unit_retail
    );
    v_item_cold_fee := case
      when coalesce((to_jsonb(v_prod)->>'cold_chain_required')::boolean, false)
      then coalesce(nullif(to_jsonb(v_prod)->>'cold_chain_fee', '')::numeric, 0)
      else 0
    end;

    insert into public.order_items (
      order_id,
      product_id,
      quantity,
      unit_cost_price,
      unit_retail_price,
      cold_chain_fee
    )
    values (
      v_inserted_order.id,
      v_prod.id,
      v_item.req_qty,
      v_unit_cost,
      v_unit_retail,
      v_item_cold_fee
    );
  end loop;

  return jsonb_build_object(
    'order_id', v_inserted_order.id,
    'order_ref', v_inserted_order.order_ref,
    'subtotal_amount', v_inserted_order.subtotal_amount,
    'delivery_fee', v_inserted_order.delivery_fee,
    'cold_chain_fee', v_inserted_order.cold_chain_fee,
    'total_amount', v_inserted_order.total_amount,
    'order', to_jsonb(v_inserted_order)
  );
end;
$function$;

grant execute on function public.commit_pos_order(
  text, text, text, jsonb, text, text, text, text
) to authenticated, service_role;

commit;