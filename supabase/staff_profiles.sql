create table if not exists public.staff_profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique not null,
  email text unique not null,
  full_name text not null,
  staff_role text not null check (
    staff_role in (
      'MANAGER',
      'SUPERINTENDENT_PHARMACIST',
      'REMOTE_PHARMACIST',
      'CASHIER',
      'RIDER'
    )
  ),
  session_role text not null check (session_role in ('MANAGER', 'PHARMACIST', 'STAFF', 'RIDER')),
  pcn_license text,
  rider_code text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.staff_profiles enable row level security;