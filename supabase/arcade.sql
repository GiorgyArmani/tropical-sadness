-- La tabla de puntajes del arcade (por ahora, ladrillos): el mejor puntaje de cada cuenta. Sin cuenta se ve, pero no se entra:
-- los nombres anónimos no se guardan (ver nombres.sql).
-- Se pega entero en Supabase > SQL Editor y se ejecuta una vez, después de perfiles.sql y nombres.sql (se puede volver a correr).
--
-- shortcut: el puntaje lo manda el navegador, así que alguien con ganas puede inventarlo; si hay premios, hay que validar la
-- partida en un servidor. Para borrar uno falso: delete from public.arcade_records where user_id = '...';

-- 1) La tabla. Nadie la toca directo; se usa por las dos funciones de abajo
create table if not exists public.arcade_records (
  game text not null check (game in ('ladrillos')),
  user_id uuid not null references auth.users (id) on delete cascade,
  score int not null check (score between 1 and 9999999),
  at timestamptz not null default now(),
  primary key (game, user_id)
);
alter table public.arcade_records enable row level security;

-- 2) Anota un puntaje en la cuenta de quien llama; queda solo si supera el que tenía
create or replace function public.arcade_anotar(g text, s int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.nick_is_account(auth.uid()) then
    raise exception 'sin_cuenta';
  end if;
  insert into public.arcade_records (game, user_id, score) values (g, auth.uid(), s)
  on conflict (game, user_id) do update set score = excluded.score, at = now()
    where excluded.score > public.arcade_records.score;
end $$;
revoke execute on function public.arcade_anotar(text, int) from public, anon;
grant execute on function public.arcade_anotar(text, int) to authenticated;

-- 3) Los diez mejores, con el nombre que cada quien tiene hoy en su perfil (en un empate, quien llegó primero)
create or replace function public.arcade_top(g text) returns table (nick text, score int)
language sql stable security definer set search_path = '' as $$
  select p.nick, r.score
  from public.arcade_records r join public.profiles p on p.user_id = r.user_id
  where r.game = g
  order by r.score desc, r.at
  limit 10
$$;
grant execute on function public.arcade_top(text) to anon, authenticated;
