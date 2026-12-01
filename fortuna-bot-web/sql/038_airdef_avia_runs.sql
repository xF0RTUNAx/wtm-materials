-- «Авиа бой» (Mark 2026-12-01): одиночные бои режима тоже получают опыт и серебро через airdef-solo (game = 'avia', era - АР 1-6).
-- В рейтинг одиночные бои не идут (как в «Вылете», «Обороне» и «Мульти-волне»: рейтинг - только онлайн).
-- Имя ограничения в 021 не задано - Postgres назвал его airdef_runs_game_check.
alter table airdef_runs drop constraint if exists airdef_runs_game_check;
alter table airdef_runs add constraint airdef_runs_game_check check (game in ('air', 'defense', 'multi', 'avia'));
