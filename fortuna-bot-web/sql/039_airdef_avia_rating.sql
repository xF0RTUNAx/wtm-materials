-- «Авиа бой» в рейтинге сезона (AVIA_DESIGN.md §1 и §10, Mark 2026-11-30): было 2 лучших в обороне + 2 в вылете + 2 в «Мульти-волне»
-- + 1 «оставшийся лучший» любого вида (025) - этот седьмой слот отдаётся «Авиа бою»: 2 + 2 + 2 + 1 лучший бой «Авиа боя».
-- Вид боя: «Авиа бой» - result.g = 'avia' (game-server/avia-rooms.js; рейтинг у него только в быстром бою «Про»), «Мульти-волна» -
-- result.mm = 1, иначе - по роли (team). Равные очки - раньше засчитанный. Таблица и очки сезона (airdef_rating_points / board, 025) -
-- через эту функцию, их менять не нужно.
-- Применить: SUPABASE_ACCESS_TOKEN= supabase db query --linked --workdir . -f sql/039_airdef_avia_rating.sql (после 025)

create or replace function airdef_rating_counted(p_season int, p_player uuid default null)
returns table (player_id uuid, match_id text, rating int, kind text) language plpgsql stable security definer set search_path = public as $$
begin
  return query execute
    'with b as (
       select r.player_id, r.match_id, r.rating, r.claimed_at,
         case when r.result->>''g'' = ''avia'' then ''avia'' when r.result->>''mm'' = ''1'' then ''multi'' when r.team = ''pvo'' then ''pvo'' else ''air'' end kind
       from airdef_mp_results r where r.season = $1 and r.rating is not null' || case when p_player is null then '' else ' and r.player_id = $2' end || '),
     k as (select b.*, row_number() over (partition by b.player_id, b.kind order by b.rating desc, b.claimed_at, b.match_id) rn from b)
     select k.player_id, k.match_id, k.rating, k.kind from k where k.rn <= case when k.kind = ''avia'' then 1 else 2 end'
    using p_season, p_player;
end $$;

-- права - только service_role (как в 022 и 025)
revoke execute on function airdef_rating_counted(int, uuid) from public, anon, authenticated;
grant execute on function airdef_rating_counted(int, uuid) to service_role;
