-- Las tablas de ladrillos (puntajes) y del obby (tiempos: se guarda 9999999 menos los milisegundos, así el mejor también es el
-- más alto; timeScore en components/ascii3d/obby.ts): el mejor puntaje de cada cuenta. El obby cambia cada día y tiene una tabla por día (day); ninguna se borra. Sin cuenta se ve, pero no se entra:
-- los nombres anónimos no se guardan (ver nombres.sql).
-- Se pega entero en Supabase > SQL Editor y se ejecuta una vez, después de perfiles.sql y nombres.sql (se puede volver a correr).
--
-- El puntaje no lo manda el navegador: la web repite la partida y lo anota ella (app/api/arcade), con SUPABASE_SERVICE_ROLE_KEY.
-- Para borrar uno: delete from public.arcade_records where user_id = '...';

-- 1) La tabla. Nadie la toca directo; se usa por las dos funciones de abajo
create table if not exists public.arcade_records (
  game text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  score int not null check (score between 1 and 9999999),
  at timestamptz not null default now(),
  primary key (game, user_id)
);
alter table public.arcade_records enable row level security;
-- Los juegos con tabla (aparte, para que volver a correr esto los actualice en una tabla que ya existe)
alter table public.arcade_records drop constraint if exists arcade_records_game_check;
alter table public.arcade_records add constraint arcade_records_game_check check (game in ('ladrillos', 'obby'));
-- El día del recorrido (dayOf en obby.ts); en ladrillos, siempre 0
alter table public.arcade_records add column if not exists day int not null default 0;
alter table public.arcade_records drop constraint if exists arcade_records_pkey;
alter table public.arcade_records add primary key (game, day, user_id);

-- 2) Anota un puntaje en una cuenta; queda solo si supera el que tenía. Solo la llama la web, nunca un navegador (la versión
-- anterior, que sí se podía llamar desde el navegador, se quita)
drop function if exists public.arcade_anotar(text, int);
drop function if exists public.arcade_anotar(text, int, uuid);
create or replace function public.arcade_anotar(g text, s int, uid uuid, d int default 0) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.nick_is_account(uid) then
    raise exception 'sin_cuenta';
  end if;
  insert into public.arcade_records (game, day, user_id, score) values (g, d, uid, s)
  on conflict (game, day, user_id) do update set score = excluded.score, at = now()
    where excluded.score > public.arcade_records.score;
end $$;
revoke execute on function public.arcade_anotar(text, int, uuid, int) from public, anon, authenticated;
grant execute on function public.arcade_anotar(text, int, uuid, int) to service_role;

-- 3) Los diez mejores, con el nombre que cada quien tiene hoy en su perfil (en un empate, quien llegó primero)
drop function if exists public.arcade_top(text);
create or replace function public.arcade_top(g text, d int default 0) returns table (nick text, score int)
language sql stable security definer set search_path = '' as $$
  select p.nick, r.score
  from public.arcade_records r join public.profiles p on p.user_id = r.user_id
  where r.game = g and r.day = d
  order by r.score desc, r.at
  limit 10
$$;
grant execute on function public.arcade_top(text, int) to anon, authenticated;

-- 4) Quién ganó el obby cada uno de los últimos 14 días que se jugó
create or replace function public.obby_campeones() returns table (day int, nick text, score int)
language sql stable security definer set search_path = '' as $$
  select distinct on (r.day) r.day, p.nick, r.score
  from public.arcade_records r join public.profiles p on p.user_id = r.user_id
  where r.game = 'obby'
  order by r.day desc, r.score desc, r.at
  limit 14
$$;
grant execute on function public.obby_campeones() to anon, authenticated;
