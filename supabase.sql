create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  active boolean not null default false,
  login_id text,
  role text not null default 'seller' check (role in ('admin', 'seller'))
);

create unique index staff_login_id_unique_idx
  on public.staff (login_id)
  where login_id is not null;

create index staff_store_id_idx on public.staff (store_id);

create table public.rugs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  size text not null check (char_length(size) between 1 and 30),
  price numeric not null check (price >= 0 and price <= 1000000000000),
  style text not null check (style in ('Klassik', 'Zamonaviy', 'Kilim')),
  shape text not null check (shape in ('rectangle', 'oval', 'circle')),
  image_url text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index rugs_store_created_idx on public.rugs (store_id, created_at desc);

create or replace function public.create_owner_store_for_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  new_store_id uuid;
  store_name text;
begin
  if new.raw_user_meta_data ->> 'account_type' is distinct from 'owner' then
    return new;
  end if;

  store_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'store_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Gilam do''koni'
  );

  insert into public.stores (name, owner_user_id)
  values (store_name, new.id)
  returning id into new_store_id;

  insert into public.staff (user_id, store_id, active, role)
  values (new.id, new_store_id, true, 'admin');

  return new;
end;
$function$;

create trigger on_auth_user_created_store_owner
after insert on auth.users
for each row
execute function public.create_owner_store_for_signup();

alter table public.stores enable row level security;
alter table public.staff enable row level security;
alter table public.rugs enable row level security;

create or replace function public.current_store_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select store_id
  from public.staff
  where user_id = auth.uid()
    and active = true
  limit 1
$function$;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.current_store_id() is not null
$function$;

revoke all on function public.current_store_id() from public;
revoke all on function public.is_active_staff() from public;
grant execute on function public.current_store_id() to authenticated;
grant execute on function public.is_active_staff() to authenticated;

grant usage on schema public to authenticated;
revoke all on public.stores from anon, authenticated;
revoke all on public.staff, public.rugs from anon;
grant select on public.staff, public.rugs to authenticated;
grant insert, update, delete on public.rugs to authenticated;

create policy "Staff can read own access"
on public.staff
for select
to authenticated
using (user_id = auth.uid());

create policy "Staff can read rugs in own store"
on public.rugs
for select
to authenticated
using (
  public.is_active_staff()
  and store_id = public.current_store_id()
);

create policy "Staff can add rugs in own store"
on public.rugs
for insert
to authenticated
with check (
  public.is_active_staff()
  and store_id = public.current_store_id()
  and created_by = auth.uid()
);

create policy "Staff can update own rugs"
on public.rugs
for update
to authenticated
using (
  public.is_active_staff()
  and store_id = public.current_store_id()
  and created_by = auth.uid()
)
with check (
  public.is_active_staff()
  and store_id = public.current_store_id()
  and created_by = auth.uid()
);

create policy "Staff can delete own rugs"
on public.rugs
for delete
to authenticated
using (
  public.is_active_staff()
  and store_id = public.current_store_id()
  and created_by = auth.uid()
);

create policy "Staff can view rug images in own store"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'rug-images'
  and (storage.foldername(name))[1] = public.current_store_id()::text
);

create policy "Staff can upload rug images to own folder"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'rug-images'
  and public.is_active_staff()
  and (storage.foldername(name))[1] = public.current_store_id()::text
  and (storage.foldername(name))[2] = auth.uid()::text
);

create policy "Staff can update own rug images"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'rug-images'
  and public.is_active_staff()
  and (storage.foldername(name))[1] = public.current_store_id()::text
  and (storage.foldername(name))[2] = auth.uid()::text
)
with check (
  bucket_id = 'rug-images'
  and public.is_active_staff()
  and (storage.foldername(name))[1] = public.current_store_id()::text
  and (storage.foldername(name))[2] = auth.uid()::text
);

create policy "Staff can delete own rug images"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'rug-images'
  and public.is_active_staff()
  and (storage.foldername(name))[1] = public.current_store_id()::text
  and (storage.foldername(name))[2] = auth.uid()::text
);

alter publication supabase_realtime add table public.rugs;
