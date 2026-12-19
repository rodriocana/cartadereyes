-- Carta de Reyes: esquema y seguridad para Supabase
-- Ejecuta este archivo completo en Supabase > SQL Editor > New query.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.couple_members (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (couple_id, user_id),
  unique (user_id)
);

create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  url text not null check (url ~* '^https?://'),
  price numeric(10,2) check (price is null or price >= 0),
  category text not null default 'Otros',
  created_at timestamptz not null default now()
);

-- La compra vive en una tabla aparte: el propietario del deseo no puede leerla.
create table if not exists public.wish_purchases (
  wish_id uuid primary key references public.wishes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists wishes_couple_created_idx on public.wishes(couple_id, created_at desc);
create index if not exists wishes_owner_idx on public.wishes(owner_id);

alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.wishes enable row level security;
alter table public.wish_purchases enable row level security;

-- Un usuario solo puede consultar su propia membresía.
drop policy if exists "members can read own membership" on public.couple_members;
create policy "members can read own membership" on public.couple_members
for select to authenticated using (user_id = auth.uid());

-- Los miembros de una pareja pueden consultar los datos básicos de su espacio.
drop policy if exists "members can read their couple" on public.couples;
create policy "members can read their couple" on public.couples
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = id and m.user_id = auth.uid())
);

-- Ambos miembros pueden ver los deseos de su espacio. Solo el autor modifica/elimina su deseo.
drop policy if exists "couple members can read wishes" on public.wishes;
create policy "couple members can read wishes" on public.wishes
for select to authenticated using (
  exists (select 1 from public.couple_members m where m.couple_id = wishes.couple_id and m.user_id = auth.uid())
);
drop policy if exists "members can add own wishes" on public.wishes;
create policy "members can add own wishes" on public.wishes
for insert to authenticated with check (
  owner_id = auth.uid() and
  exists (select 1 from public.couple_members m where m.couple_id = wishes.couple_id and m.user_id = auth.uid())
);
drop policy if exists "owners can update own wishes" on public.wishes;
create policy "owners can update own wishes" on public.wishes
for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "owners can delete own wishes" on public.wishes;
create policy "owners can delete own wishes" on public.wishes
for delete to authenticated using (owner_id = auth.uid());

-- Cada persona solo puede leer y gestionar sus propias marcas de compra.
-- Además, solo puede marcar deseos de otro miembro de su misma pareja.
drop policy if exists "users can read own purchase marks" on public.wish_purchases;
create policy "users can read own purchase marks" on public.wish_purchases
for select to authenticated using (user_id = auth.uid());
drop policy if exists "users can mark partner wishes purchased" on public.wish_purchases;
create policy "users can mark partner wishes purchased" on public.wish_purchases
for insert to authenticated with check (
  user_id = auth.uid() and
  exists (
    select 1 from public.wishes w
    join public.couple_members m on m.couple_id = w.couple_id
    where w.id = wish_id and w.owner_id <> auth.uid() and m.user_id = auth.uid()
  )
);
drop policy if exists "users can remove own purchase marks" on public.wish_purchases;
create policy "users can remove own purchase marks" on public.wish_purchases
for delete to authenticated using (user_id = auth.uid());

-- Crear un espacio y añadir al usuario que ejecuta la función.
create or replace function public.create_couple()
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  new_couple_id uuid;
  new_code text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  if exists (select 1 from public.couple_members where user_id = auth.uid()) then
    raise exception 'Tu cuenta ya pertenece a una carta.';
  end if;
  new_code := encode(extensions.gen_random_bytes(5), 'hex');
  insert into public.couples(invite_code) values (new_code) returning id into new_couple_id;
  insert into public.couple_members(couple_id, user_id) values (new_couple_id, auth.uid());
  return new_code;
end;
$$;

-- Unirse mediante código: bloquea el espacio durante la comprobación y limita a dos miembros.
create or replace function public.join_couple(p_invite_code text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  target_id uuid;
  member_count integer;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  if exists (select 1 from public.couple_members where user_id = auth.uid()) then
    raise exception 'Tu cuenta ya pertenece a una carta.';
  end if;
  select id into target_id from public.couples
    where invite_code = lower(trim(p_invite_code)) for update;
  if target_id is null then raise exception 'El código no es válido.'; end if;
  select count(*) into member_count from public.couple_members where couple_id = target_id;
  if member_count >= 2 then raise exception 'Esta carta ya tiene dos miembros.'; end if;
  insert into public.couple_members(couple_id, user_id) values (target_id, auth.uid());
  return target_id;
end;
$$;

revoke all on function public.create_couple() from public;
revoke all on function public.join_couple(text) from public;
grant execute on function public.create_couple() to authenticated;
grant execute on function public.join_couple(text) to authenticated;

-- No concedas acceso a anon. Supabase suele conceder permisos CRUD al rol authenticated
-- en proyectos nuevos; los GRANT explícitos de abajo dejan claro el alcance.
grant select on public.couples, public.couple_members, public.wishes, public.wish_purchases to authenticated;
grant insert, update, delete on public.wishes to authenticated;
grant insert, delete on public.wish_purchases to authenticated;
