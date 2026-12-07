-- Рейтинг сезона - 8 боёв (Mark 2026-12-07): 2 лучших боя вылета, 2 лучших обороны, 2 лучших «Мульти-волны» и 2 лучших «Авиа боя»:
-- 1 лучший бой истребителей и 1 лучший бой «Смешанных» (наземная война). Было (039): 2 + 2 + 2 + 1 лучший «Авиа боя» любого вида.
-- Вид боя: «Авиа бой» - result.g = 'avia' («Смешанные» - result.war = 1, кладёт game-server/avia-rooms.js с 2026-12-07; бои до этого -
-- истребители), «Мульти-волна» - result.mm = 1, иначе - по роли (team). Равные очки - раньше засчитанный.
-- Таблица и очки сезона (airdef_rating_points / board, 025) и профиль (029) - через эту функцию, их менять не нужно.
-- Применить: SUPABASE_ACCESS_TOKEN= supabase db query --linked --workdir . -f sql/040_airdef_rating_8.sql (после 039)

create or replace function airdef_rating_counted(p_season int, p_player uuid default null)
returns table (player_id uuid, match_id text, rating int, kind text) language plpgsql stable security definer set search_path = public as $$
begin
  return query execute
    'with b as (
       select r.player_id, r.match_id, r.rating, r.claimed_at,
         case when r.result->>''g'' = ''avia'' then (case when r.result->>''war'' = ''1'' then ''avia_mix'' else ''avia'' end)
              when r.result->>''mm'' = ''1'' then ''multi'' when r.team = ''pvo'' then ''pvo'' else ''air'' end kind
       from airdef_mp_results r where r.season = $1 and r.rating is not null' || case when p_player is null then '' else ' and r.player_id = $2' end || '),
     k as (select b.*, row_number() over (partition by b.player_id, b.kind order by b.rating desc, b.claimed_at, b.match_id) rn from b)
     select k.player_id, k.match_id, k.rating, k.kind from k where k.rn <= case when k.kind in (''avia'', ''avia_mix'') then 1 else 2 end'
    using p_season, p_player;
end $$;

-- права - только service_role (как в 022, 025, 039)
revoke execute on function airdef_rating_counted(int, uuid) from public, anon, authenticated;
grant execute on function airdef_rating_counted(int, uuid) to service_role;
