-- Hill Country Ride leaderboard.
-- Paste the whole file into the Supabase SQL editor and press Run. It is safe to run again.
-- Players never touch the tables. They can only call the three functions at the bottom.

create table if not exists public.rides (
  id          uuid primary key default gen_random_uuid(),
  player      uuid not null references auth.users (id) on delete cascade,
  started_at  timestamptz not null default clock_timestamp(),
  used_at     timestamptz
);
create index if not exists rides_player_started on public.rides (player, started_at desc);

create table if not exists public.scores (
  player      uuid primary key references auth.users (id) on delete cascade,
  nickname    text not null check (char_length(nickname) between 2 and 16),
  score       integer not null check (score >= 0),
  time_ms     integer not null check (time_ms > 0),
  finished    boolean not null,
  achieved_at timestamptz not null default clock_timestamp()
);
create index if not exists scores_rank on public.scores (score desc, time_ms, achieved_at);

-- Row level security with no policies: every direct read or write is refused.
alter table public.rides  enable row level security;
alter table public.scores enable row level security;
revoke all on public.rides, public.scores from public, anon, authenticated;

-- Hands out a ticket when a ride starts, so the server knows the real start time.
create or replace function public.start_ride()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  ticket uuid;
begin
  if me is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  delete from public.rides where player = me and started_at < clock_timestamp() - interval '2 hours';
  if (select count(*) from public.rides where player = me and started_at > clock_timestamp() - interval '10 minutes') >= 40 then
    raise exception 'Too many rides, wait a few minutes' using errcode = 'P0001';
  end if;
  insert into public.rides (player) values (me) returning id into ticket;
  return ticket;
end $$;

-- Checks a finished ride, works out the score itself, and keeps the player's best.
-- The sum matches total() in js/score.js. Change both together.
create or replace function public.submit_ride(
  p_ride uuid, p_nickname text, p_distance integer, p_coconuts integer, p_flags integer, p_jumps integer,
  p_escapes integer, p_crashes integer, p_caught integer, p_finished boolean, p_time_ms integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := auth.uid();
  nick   text := btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g'));
  began  timestamptz;
  passed numeric;
  total  integer;
  better boolean;
begin
  if me is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if p_ride is null or p_distance is null or p_coconuts is null or p_flags is null or p_jumps is null or p_escapes is null
     or p_crashes is null or p_caught is null or p_finished is null or p_time_ms is null then
    raise exception 'The ride is incomplete' using errcode = '22023';
  end if;
  if char_length(nick) not between 2 and 16 or nick ~ '[[:cntrl:]<>&"]' then
    raise exception 'Nickname must be 2 to 16 letters or numbers' using errcode = '22023';
  end if;

  -- Each ticket works once, for the player who asked for it, within an hour.
  update public.rides set used_at = clock_timestamp()
   where id = p_ride and player = me and used_at is null and started_at > clock_timestamp() - interval '1 hour'
   returning started_at into began;
  if began is null then raise exception 'This ride was already saved or has expired' using errcode = '22023'; end if;
  passed := extract(epoch from clock_timestamp() - began) * 1000;

  if p_distance not between 0 and 1714 or p_coconuts not between 0 and 10 or p_flags not between 0 and 5
     or p_jumps not between 0 and 40 or p_escapes not between 0 and 2 or p_caught not between 0 and 2
     or p_escapes + p_caught > 2 or p_crashes not between 0 and 500
     or p_time_ms not between 1000 and 3600000
     or p_time_ms > passed + 3000                       -- claims more riding time than has gone by
     or p_distance > p_time_ms / 1000.0 * 15            -- faster than the bike can go
     or (p_finished and (p_distance <> 1714 or p_time_ms < 130000)) then
    raise exception 'That ride does not add up' using errcode = '22023';
  end if;

  total := greatest(0,
      p_distance + p_coconuts * 50 + p_flags * 100 + p_jumps * 25 + p_escapes * 150
    + case when p_finished then 1000 + greatest(0, 300 - ceil(p_time_ms / 1000.0)::integer) * 10 else 0 end
    - p_crashes * 200 - p_caught * 100);

  insert into public.scores as s (player, nickname, score, time_ms, finished)
  values (me, nick, total, p_time_ms, p_finished)
  on conflict (player) do update
    set score = excluded.score, time_ms = excluded.time_ms, finished = excluded.finished, achieved_at = clock_timestamp()
    where excluded.score > s.score or (excluded.score = s.score and excluded.time_ms < s.time_ms);
  better := found;
  update public.scores set nickname = nick where player = me and nickname <> nick;
  return jsonb_build_object('score', total, 'improved', better);
end $$;

-- Top 20 plus the caller's own place. Never returns player ids.
create or replace function public.get_leaderboard()
returns jsonb language sql stable security definer set search_path = '' as $$
  with ranked as (
    select row_number() over (order by score desc, time_ms, achieved_at) as place,
           nickname, score, time_ms, finished, player = auth.uid() as mine
      from public.scores)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', place, 'name', nickname, 'score', score, 'time', time_ms, 'finished', finished, 'mine', coalesce(mine, false)) order by place)
                        from ranked where place <= 20), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', place, 'name', nickname, 'score', score, 'time', time_ms, 'finished', finished, 'mine', true)
             from ranked where mine));
$$;

revoke all on function public.start_ride() from public, anon;
revoke all on function public.submit_ride(uuid, text, integer, integer, integer, integer, integer, integer, integer, boolean, integer) from public, anon;
revoke all on function public.get_leaderboard() from public, anon;
grant execute on function public.start_ride() to authenticated;
grant execute on function public.submit_ride(uuid, text, integer, integer, integer, integer, integer, integer, integer, boolean, integer) to authenticated;
grant execute on function public.get_leaderboard() to authenticated;
