// get-airdef-rating - окно рейтинга «Воздушного превосходства» (Mark 2026-10-25, макет одобрен): таблица сезона (место, ник, очки - без
// подробностей), своё место и «Мои бои» (все онлайн-бои сезона: засчитан ли - sql/025, 2 + 2 + 2 + 1 - и из чего очки). В таблице - только аккаунты игры
// (sql/022: airdef_rating_board); аккаунт сайта видит таблицу и свои бои, но без места - нужен аккаунт игры (перенос прогресса).
//   { player_id?, season? } → { season, live, starts_at, ends_at, next: { season, starts_at } | null, top: [{ place, nick, points, n, ava?, prem? }], me: { kind, place, points, n, nick, ava?, battles } | null }
// Межсезонье (sql/027, неделя между сезонами): по умолчанию - итоги прошедшего сезона (live: false), в next - когда начнётся следующий.
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { supabaseAdmin } from "../_shared/supabase-admin.ts";
import { sessionPlayer } from "../_shared/airdef-session.ts";

const TOP = 100, BATTLES = 60;
// запрос к базе с одним повтором: первые запросы после простоя функции (холодный старт) изредка падают - игрок видел 500 (2026-11-18)
// deno-lint-ignore no-explicit-any
async function again<T extends { error: any }>(f: () => PromiseLike<T>): Promise<T> {
  try { const r = await f(); if (!r.error) return r; console.error("get-airdef-rating retry", r.error?.message || r.error); } catch (e) { console.error("get-airdef-rating retry", e instanceof Error ? e.message : e); }
  await new Promise((r) => setTimeout(r, 400));
  return await f();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const db = supabaseAdmin();
    const now = new Date().toISOString();
    const [cur, lv] = await Promise.all([again(() => db.rpc("airdef_season_at", { ts: now })), again(() => db.rpc("airdef_season_live", { ts: now }))]);
    if (cur.error) throw cur.error;
    if (lv.error) throw lv.error;
    const at = Number(cur.data) || 0, live = Number(lv.data) || 0; // at - идущий или (в межсезонье) следующий сезон; live - идущий, 0 - межсезонье
    const season = Number.isInteger(body.season) && body.season > 0 && body.season <= at ? body.season : live || Math.max(1, at - 1);
    const [b, board, nb] = await Promise.all([again(() => db.rpc("airdef_season_bounds", { p: season })), again(() => db.rpc("airdef_rating_board", { p_season: season })),
      !live && at > season ? again(() => db.rpc("airdef_season_bounds", { p: at })) : Promise.resolve({ data: null, error: null })]);
    if (b.error) throw b.error;
    if (board.error) throw board.error;
    if (nb.error) throw nb.error;
    const nx = ((nb.data || []) as { starts_at: string }[])[0];
    const rows = (board.data || []) as { player_id: string; nick: string; points: number; n: number; place: number }[];
    const topRows = rows.slice(0, TOP);
    let me: Record<string, unknown> | null = null;
    const id = (await sessionPlayer(db, body, false).catch((e) => { console.error("get-airdef-rating who", e instanceof Error ? e.message : e); return { id: "" }; })).id || ""; // не узнали игрока - таблица всё равно нужна // своё место: аккаунт игры - по ключу сессии, сайта - по номеру; иначе - без «своего»
    if (typeof id === "string" && id.length >= 8 && id.length <= 64) {
      const { data: pl } = await db.from("players").select("kind").eq("id", id).maybeSingle();
      if (pl) {
        const mine = rows.find((r) => r.player_id === id);
        const [{ data: list, error }, cnt] = await Promise.all([
          db.from("airdef_mp_results").select("match_id, mode, team, win, rating, rp, result, claimed_at")
            .eq("player_id", id).eq("season", season).not("rating", "is", null).order("claimed_at", { ascending: false }).limit(BATTLES),
          db.rpc("airdef_rating_counted", { p_season: season, p_player: id })]);
        if (error) throw error;
        if (cnt.error) throw cnt.error;
        // засчитаны - как в таблице сезона (sql/039): по 2 лучших в обороне, вылете и «Мульти-волне» + 1 лучший бой «Авиа боя»
        const counted = (cnt.data || []) as { match_id: string; rating: number }[], best = new Set(counted.map((x) => x.match_id));
        const battles = (list || []).map((x) => {
          const res = (x.result || {}) as Record<string, unknown>;
          return { at: x.claimed_at, multi: res.mm === 1, avia: res.g === "avia", war: res.g === "avia" && Number(res.war) === 1, mode: x.mode, team: x.team, win: x.win, draw: Number((x.rp || {}).r) === 200, rating: x.rating, rp: x.rp, counted: best.has(x.match_id) };
        });
        const acc = pl.kind === "airdef" ? await db.from("airdef_accounts").select("nick").eq("player_id", id).maybeSingle() : null;
        me = { kind: pl.kind, nick: acc?.data?.nick ?? null, place: mine ? Number(mine.place) : null, points: mine ? Number(mine.points) : counted.reduce((a, x) => a + x.rating, 0), n: counted.length, battles };
      }
    }
    // надетые аватарки (кошелёк, sql/028: worn.ava; Mark 2026-11-04). Не прочитались - таблица всё равно нужна: у всех та, что по умолчанию
    const want = topRows.map((r) => r.player_id), avaOf = new Map<string, string>(), premOf = new Set<string>();
    if (me) want.push(id);
    if (want.length) {
      const wl = await db.from("airdef_wallet").select("player_id, worn, premium_until").in("player_id", want);
      if (wl.error) console.error("get-airdef-rating ava", wl.error);
      for (const x of wl.data || []) {
        const a = (x.worn as Record<string, unknown> | null)?.ava; if (typeof a === "string" && /^[a-z0-9_]{1,24}$/.test(a)) avaOf.set(x.player_id, a);
        if (x.premium_until && Date.parse(x.premium_until) > Date.now()) premOf.add(x.player_id); // премиум (sql/037) - знак «Крылья» у ника
      }
    }
    const top = topRows.map((r) => ({ place: Number(r.place), nick: r.nick, points: Number(r.points), n: r.n, ava: avaOf.get(r.player_id), ...(premOf.has(r.player_id) ? { prem: 1 } : {}) }));
    if (me && avaOf.has(id)) me.ava = avaOf.get(id);
    if (me && premOf.has(id)) (me as Record<string, unknown>).prem = 1;
    const bd = (b.data || [])[0] || {};
    return jsonResponse({ season, current: at, live: live === season, starts_at: bd.starts_at ?? null, ends_at: bd.ends_at ?? null, next: nx ? { season: at, starts_at: nx.starts_at } : null, total: rows.length, top, me });
  } catch (e) {
    console.error("get-airdef-rating", e instanceof Error ? e.message : JSON.stringify(e));
    return jsonResponse({ error: "Внутренняя ошибка сервера" }, 500);
  }
});
