-- Nombres reservados de Tropical Sadness: quien tiene cuenta (email) se queda con su nombre y nadie más lo puede usar.
-- Los anónimos chatean igual, pero no con un nombre que ya tiene dueño. Mayúsculas no cuentan: "Pepe" y "pepe" son el mismo.
-- Se pega entero en Supabase > SQL Editor y se ejecuta una vez, después de foro.sql y perfiles.sql (se puede volver a correr).

-- 1) La tabla: un nombre por cuenta. Nadie la toca directo; la llenan los triggers de abajo
create table if not exists public.nicks (
  nick_key text primary key,
  user_id uuid not null unique references auth.users (id) on delete cascade
);
alter table public.nicks enable row level security;

-- ¿Es una cuenta de verdad? (la sesión anónima del chat no)
create or replace function public.nick_is_account(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = uid and email is not null and not is_anonymous)
$$;

-- 2) Reservas que ya existen: las cuentas con perfil se quedan con su nombre; si dos lo comparten, gana quien lo guardó primero
insert into public.nicks (nick_key, user_id)
select distinct on (lower(p.nick)) lower(p.nick), p.user_id
from public.profiles p
where public.nick_is_account(p.user_id)
order by lower(p.nick), p.updated_at
on conflict do nothing;

-- 3) ¿Está libre? Para la pantalla de entrada (todavía sin sesión) y el creador de avatar. El propio nombre cuenta como libre
create or replace function public.nick_libre(n text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.nicks where nick_key = lower(n) and user_id is distinct from auth.uid()
  )
$$;
grant execute on function public.nick_libre(text) to anon, authenticated;

-- 4) El perfil: no deja guardar un nombre ajeno y, si es una cuenta, le reserva el suyo (soltando el anterior)
create or replace function public.profiles_nick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.nicks where nick_key = lower(new.nick) and user_id <> new.user_id) then
    raise exception 'nick_tomado';
  end if;
  if public.nick_is_account(new.user_id) then
    -- Si otra cuenta lo reserva en el mismo instante, la clave primaria hace fallar a la segunda
    insert into public.nicks (nick_key, user_id) values (lower(new.nick), new.user_id)
    on conflict (user_id) do update set nick_key = excluded.nick_key;
  end if;
  return new;
end $$;
drop trigger if exists profiles_nick on public.profiles;
create trigger profiles_nick before insert or update of nick on public.profiles
  for each row execute function public.profiles_nick();

-- 5) El chat: nadie escribe con el nombre de otra cuenta (el navegador se puede saltear; esto no)
create or replace function public.chat_nick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.nicks where nick_key = lower(new.nick) and user_id <> auth.uid()) then
    raise exception 'nick_tomado';
  end if;
  return new;
end $$;
drop trigger if exists chat_nick on public.chat_messages;
create trigger chat_nick before insert on public.chat_messages
  for each row execute function public.chat_nick();
