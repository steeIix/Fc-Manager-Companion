# FC26 Manager Companion — v4

A browser-based reader for FC 26 career saves. The app preserves original save files and never edits them.

## Run

From the app folder, run `npm ci` and `npm run dev`. For deployment, use `npm run build` with output directory `dist`. A prebuilt dist is included; serve it over HTTP, for example `python -m http.server 8080 --directory dist`. Keep the same browser and site address when upgrading to retain browser data.

## Saves in import order

Create a game in **Games & saves**, then open your CmMgr files in the order you want to compare them. Each import is a separate Save 1, Save 2, Save 3 observation, even if the filename is reused. Loading a stored save does not create a duplicate. Renaming a snapshot does not change its order.

All comparisons and timelines use this sequence. There are no inferred in-game dates or elapsed-time claims. Career season numbers are read from each save; the first imported save is not necessarily career season 1.

Existing snapshots migrate using their original capture order. Old estimated dates, ages and market values are cleared; player observations, raw files and shortlists remain. Older snapshots that never retained raw files cannot be reopened, and may lack birth dates, contracts or history fields until their original file is available.

**Export entire game** backs up snapshots, original files, shortlist and labelled manual history corrections in one `.fc26game.json` file. **Import game** restores a separate copy. Browser storage is local to the site: export before clearing it or moving browsers.

## Recorded player information

The mapped player data contains birth dates and contract end years. It does not provide a verified current-age or market-value field. Without an established current date, the app displays birth dates and contract end years, and omits current ages, estimated market values, ageing alerts and automatic “expires this year” warnings.

Player timelines chart OVR, POT or contract end year across saves, with club changes in the observation table. Missing observations break the chart line. Individual attributes are read from the save. Wages appear where recorded.

## Manager history

A zero league position is not a finishing place. Earlier-season zeroes display **Not recorded**; current-season zeroes display **In progress**. A recorded result from another snapshot can fill the gap only when season, club and league match and that snapshot records the season as completed. Conflicting results remain unresolved.

A club's previous-season position is not used to fill a different season after a club change. Use **Set known finish** if you know the actual result. Manual entries are labelled **User-entered**, persist in game exports, and can be removed with **Use recorded result**. Original FC bytes stay unchanged.

## Search and squad depth

Primary-position matching is the default: a primary CAM does not block an RM merely because RM is a secondary preference. Secondary matching is optional. All strictly higher-rated peers are listed; equal OVR is not counted as ahead.

Starting-slot counts use a complete recorded XI (11 players, one goalkeeper), or your explicit slot-count selection. There are no fallback formation guesses. When the XI is incomplete, choose the count before using outside-starting-slots or buried filters. With two CM slots, two CMs can start and the third is behind both. Recorded starters elsewhere are excluded from blockers when a complete XI is available. These indicators describe rating and recorded lineup data, not guaranteed playing time.

Search supports position, club, nation, league, OVR/POT, growth, contract end year, preferred foot, skill moves, weak foot, injury, loan records and squad role. Star players to keep a per-game shortlist and compare their ratings and club changes.

The squad planner offers six formations, assigning each player at most once and ranking options by OVR. It flags vacancies, missing cover and cover shared between positions. Suggested formations use eligible primary and secondary positions. Contract alerts require you to choose an end year; no current year is assumed.

## Youth academy

My club → Youth includes career_youthplayers even without senior roster links. It shows available player attributes, recorded potential, variance, low-potential swing, academy months and tier, plus recorded scout information. The bundled mapping does not establish exact potential-range formulas or individual youth-to-scout links; these are not invented. Youth records missing a player row remain visible with unavailable attributes.

## Verification

Run `python tests/make-fixtures.py`, `npm test`, and `npm run build`. For browser workflows, install Playwright Chromium with `npx playwright install chromium --only-shell`, then run `npm run test:browser`. An optional REAL_SAVE environment variable loads an external save for a final browser check. Personal saves and test screenshots are not included in this archive.

Tests cover binary parsing, migration, sequential saves, raw-file export/import, game isolation, primary-position blockers, explicit slot counts, unique formations, missing history, manual finishes and table alignment.

Unofficial fan project, not affiliated with EA.

## Market values (v6)

The save doesn't store market values (the game computes them live), so the app estimates them with a model fitted on FC 26's own launch values: a rating curve × age curve × position group, plus terms for potential gap and youth (high-potential teenagers are valued much more aggressively, as in the game). Typical error is under 5%; top players land within ~10%. Values are rounded to game-like steps (€1M above €50M). Women's players currently use the same curve.

The in-game date is inferred from the latest past event the game wrote into the save; contract dates are only used when they are within a month of that, so pre-contract agreements can't push the date forward.

## Dark mode

Toggle from the landing page or the sidebar; the choice is remembered in the browser and defaults to your system setting.

## Archetypes

Every player is labelled with an archetype derived from their attributes, NBA 2K-style (e.g. "Roaming Shadow Striker", "Ball-Playing Cover Defender"). `src/archetypes.ts` defines 30 archetypes across eight position groups (keepers, centre-backs, full-backs, defensive / central / attacking midfielders, wingers, strikers), each as a weighted attribute signature. Scores are z-normalised against every player in the same position group in the save, so the label describes a player's *shape* rather than how good they are; a close second archetype becomes a hybrid prefix, and a player strong across the board gets "Complete …". The profile shows the fit percentage and the scores for every archetype in the group.

Style tags ("Finesse Shot", "Tiki Taka", "Deflector", …) are attribute-threshold badges modelled on PlayStyles. They are derived, not read from the game: the save only stores legacy trait bits and not the PlayStyle table.

Search can filter by archetype and by style tag.

## Design

The UI follows the "Modernist" design handoff (`src/styles.css`): Archivo, zero-radius, 2px rules, and a club-colour accent. `useClubTheme` in `App.tsx` reads the viewed club's kit colours from the save and sets `--club` / `--club-ink` / `--club-tint` on `<html>`, so opening a club page (or switching clubs from the rail) rethemes the app. Near-white and near-black kit colours are skipped; with no club the accent falls back to the system red. Dark mode is unchanged (`[data-theme=dark]`); the rail's Active club switcher lists your club plus the rest of its league. Animations respect `prefers-reduced-motion`.

## Club crests

Crests are shown in the club header, league tables, rosters, search, the player profile and the rail switcher. Sources, in order:

1. **Local pack** — `public/logos/{teamId}.png` (or `.svg`). Build it from the free packs at https://football-logos.cc/collections/:
   download the leagues you want, unzip them into one folder, then run `node scripts/import-logos.mjs ./packs`.
   Files are matched to EA team ids by club name using `public/data/teams-ref.json`; the script lists any clubs it
   couldn't match so you can pin them in `scripts/logo-overrides.json` (`"teamId": "file-slug"`). Commit `public/logos`
   and redeploy. Logo copyright belongs to the clubs; the pack site's licence notes apply.
2. **CDN fallback** — `public/data/logos.json` maps ~480 EA team ids to sofifa's crest images, used when no local file exists.
   This makes requests to `cdn.sofifa.net` from the visitor's browser; turn it off with the "Club crests" checkbox in the sidebar.
3. **Kit-colour swatch** — always available, drawn from the save.

## Rankings, classifications and trends

- **Rank** — world rank within the player's ranking group: Goalkeepers, Defenders, Midfielders, Wingers (LW/RW/LM/RM) and Strikers (ST/CF). Men and women are ranked separately (women carry a "W" suffix) and the search defaults to men. Ties break on potential, then value, so a rating-sorted list always matches the rank order. Hover for the rank at the exact position and the group rank inside their league. Icons, free agents and placeholder teams are excluded.
- **Classification** — strictly rank-based at the top, each tier with its own muted colour:
  - `#1` -> **World's Best Goalkeeper / Defender / Midfielder / Winger / Striker**, or **One of the Greats** if 32+
  - `#2-10` -> **World-Class**, or **World-Class Legend** if 32+
  - `#11-30` -> **Elite**
  - then talent/age tiers: Generational Talent, Wonderkid, Rising Star, Evergreen, In His Prime, Top Prospect, Established, Late Bloomer, Prospect, Squad Player, Veteran, Journeyman, Developing. Hover a tag for the reason.
- **Trends** — with an earlier save in the game, arrows show movement in group rank and market value; ratings stay plain. The profile lists the previous OVR/POT/rank and old club.
- **Seasons** — careers start in 2026/27, so Season 3 = 2028/29 in the rail, manager history and snapshots.
- Placeholder club names are replaced with real ones (Inter, AC Milan, Lazio, Atalanta).

## Naming unknown players

Players whose name ID isn't in the bundled pool show as *Unknown #id* with a pencil next to the name (in search, rosters, league boards and the profile header). Click it, type the name, done — it applies immediately and is remembered in this browser (`localStorage`), so it carries over to every save you open afterwards. Leave the prompt empty to reset. The profile always shows the pencil, so you can also correct a resolved name.

## Clubs that could use this player

Each player profile has a jump bar under the bio (Archetype / Clubs that could use him / Attributes / History); the clubs section sits directly below the archetype card and sits as a collapsed bar; click it to expand (nothing is computed until then). It lists clubs where he would be an upgrade: for every club of the chosen calibre, the app finds the player who holds the slot as his *primary* position and keeps the club when he is weaker. Only the player's own primary position is used unless "Also his secondary positions" is ticked, and even then the club's incumbent is always the man who plays there as his primary; if a club has nobody there, the best player who lists it as a secondary is shown as covering the slot. Icon, academy and free-agent placeholder squads are excluded — these are flagged on the club itself (`isSpecial`, `isYouth`, `isFreeAgentPool`) from the league they sit in, so they stay excluded even when their rosters are empty or change between saves. Results are ordered by club rating, since a place at a stronger club matters more than the size of the gap, and show the incumbent's rating and age plus a "younger" flag when the player is at least four years younger. Filters: minimum club stars (5, 4.5, 4 or 3 stars), all leagues or the player's own league, and whether to consider secondary positions. Clicking a row opens that club. Women's and men's clubs are matched separately.

## Time at club

The save stores each player's join date (`playerjointeamdate`), so the profile shows "At club since" with the date and how long that is as of the save's date ("1 yr 11 mo", "Just signed"). Rosters and search show the tenure under the contract year, with the exact date on hover. Loans keep the date of the loan move, which is what the game records.

## Transfers

A dedicated page combining two sources, so nothing is missed:

1. **The game's own news rows** (`persistent_events`, eventid 5) — club-to-club moves with the exact date the game recorded. In these rows `team1id` is the club left and `team2id` the club joined, verified by checking the destination against where each player actually sits in the save. This is a short rolling window, so it only covers recent transfers, and it never contains edits made outside the game. (eventid 1 in the same table is an international retirement, not a club release, so it is excluded.)
2. **Squad diffs between the saves in the game** — any player whose club changed between two imported saves. This catches everything, including transfers made in Live Editor, which the game never logs.

Rows are matched between the two: when a squad change lines up with a news row it shows the exact date; otherwise it shows the pair of saves it happened between and is marked "not in game news" — which is what a manual Live Editor move looks like. By default only the newest window is shown, i.e. the changes since the previous save, so transfers you have already reviewed do not pile up with each import; the window selector switches to the whole career or any earlier pair of saves. Club names are tinted with each club's own kit colour (nudged for contrast in light and dark mode) so the two sides of a move read apart. Sort by overall (default), most recent or value; filter by minimum overall, position or group, club (both directions), men/women, and optionally show only moves the game logged. Click a row for the player, or a club name to open it.

## Market finder

Five ready-made searches, each a button at the top of the page:

- **Expiring contracts** — deals ending this season (measured against the save's own date, contracts running to 30 June) at clubs of 4 stars or better; wage shown where the save holds it.
- **Free agents** — the game keeps these in a "Free Agents League" placeholder club rather than with no club at all, so they are detected by that league and shown as "Free agent".
- **Hidden gems** — at least +5 potential still to come, 23 or younger, at clubs of 3.5 stars or less.
- **Value drops** — worth less than in the previous save in this game, sorted by how much they lost. Needs two saves imported.
- **Blocked talent** — 24 or younger with someone at their own club more than 2 overall better at the same *primary* position, so they may want out. Primary is compared to primary throughout: a better winger who happens to list the position as a secondary is not treated as blocking anyone.

All five share filters for men/women, position or group, minimum overall and potential, maximum age, and the club-calibre threshold where it applies. Icons, 5v5 and Look Book placeholder squads are excluded everywhere (flagged on each player as `isSpecial`), and free agents as `isFreeAgent`.

## Youth academy players

Your scouted academy players are stored like normal players but sit in a club named "Youth Squad [DO NOT USE]" in a "Youth Squad League". They are flagged as `isYouth` (by that club, that league, or membership of `career_youthplayers`) and kept out of the market finder, player search, transfers and the world rankings — they aren't signable and would otherwise appear as free transfers or hidden gems. They remain visible where they belong: the Youth tab on your club page.

## Player roles (FC IQ)

The save stores each player's roles in `players.role1`-`role5`. There is no name table, so the mapping in `src/roles.ts` was reverse-engineered: the ID space is position-scoped in the order EA lists each position's roles (GK 1-2, RB 3-6, LB 7-10, CB 11-13, CDM 14-17, CM 18-22, RM 23-26, LM 27-30, CAM 31-34, RW 35-37, LW 38-40, ST 41-44), with FC 26's four new roles appended: 45 Ball-Playing Keeper, 46/47 Inverted Wingback, 48 Wide Back, 49 Box Crasher. A stored value of ID + 100 means the role is held at ++ rather than +; this was confirmed against the players EA named as ++ examples (Alisson and Maignan Ball-Playing Keeper++, Rice Box Crasher++, Tomori and Pavard Wide Back+, Lewis-Skelly Inverted Wingback+). 263 players in a test save hold a ++ role, matching EA's "reserved for the best-of-the-best".

Roles are fused with the attribute archetype: the role supplies the tactical noun and the archetype the qualifier, so Yamal reads "Wide-Creative Inside Forward" and Mbappe "Deep-Dropping Advanced Forward". When the qualifier would restate the role it is dropped (no "Playmaking Playmaker"). The fused name is what rosters, search and the profile show; the profile also lists every role the game gives him with its + / ++ familiarity, and search can filter by role and narrow to ++ only.

## Player careers

Player Career saves (`CmPlr...`) open on a **My player** hub instead of My club; everything else in the app (My club, leagues, search, market, transfers, snapshots) stays fully available, so the club side still works as a manager view, which is handy when running the club through Live Editor.

Detection uses the data, not the filename: `career_users.usertype` is 1 for a player career. That table holds your name, club and wage but not your player ID, so the app finds you by matching the name in `editedplayernames` (where a created player's name lives), confirmed against `career_playercontract` (same club, same wage); if the name lookup fails, a unique contract at your club with your wage is used.

The hub shows:
- **You**: rating, potential, growth still to come, classification, world rank in your position group, archetype/roles, value, wage, contract, squad slot, time at club, agent, and a button to the full profile.
- **Your spot in the squad**: teammates whose primary position is yours, in rank order, with where you sit and the gap to the starter, plus your place among the squad's players in your position group.
- **Road to the top**: the overall currently held by the #1, #10, #30 and #100 players in your group (World's Best, World-Class, Elite, Top 100) and how far you are from each, plus how your potential ranks among players your age.
- **Clubs that could use you**: the suitors panel, pointed at your own player.
- **Teammates**: the full squad with your row highlighted.
- **Your timeline** across the saves in this game.

A freshly created player has no FC IQ roles in the save until the game assigns them, so the archetype falls back to the attribute-based label until then.

## Squad rating (our own team overall and stars)

The game's stored team overall is only recalculated at certain moments (a new season, saving the team sheet), so a club that has signed or grown several 85–90 players can still show 74 and 3½ stars. The Companion rebuilds every club's rating from its players on each load (`src/teamrating.ts`):

1. **Strongest XI** – ten formations are tried (4-3-3, 4-2-3-1, 4-4-2, 4-1-2-1-2, 4-2-2-2, 4-1-4-1, 3-5-2, 3-4-3, 3-4-2-1, 5-3-2). Players are assigned optimally so nobody is used twice. Main position = full rating, listed secondary −1, neighbouring role −4 (LM↔LW, CM↔CDM…), anywhere else −12; keepers only keep goal; an empty slot counts as 50.
2. **Core** 75% – average of that XI.
3. **Star power** 15% – average of the best three in the XI.
4. **Depth** 10% – average of the best seven left on the bench.

Stars: 5 from 85.5, 4½ from 81.5, 4 from 77.5, 3½ from 73.5, 3 from 71, 2½ from 69, 2 from 67, 1½ from 65, 1 from 62.5. The thresholds were set so the number of clubs at each star level roughly matches the game; after that they follow the squad. The scale is ~3 points above the game's own (it is a straight average of the players), so the club page shows both figures, plus world and league rank and a "How it's rated" breakdown of the XI and the formula. League tables gain an **In-game** column. Snapshots store both numbers (`cr` = Companion rating); comparisons use it when both saves have it.

## Strongest clubs

A world ranking of every real league club by squad rating (`src/Rankings.tsx`), with a men/women switch, a league filter and Top 25/50/100/All.
- **Star tiers:** tiles at the top count how many clubs sit at each star level, and clicking one filters to that tier. The list is split under star-tier headings.
- **Podium:** the top three get cards with rating, stars, ATT/MID/DEF/GK lines and their three star players.
- **List rows:** every row shows the club's three best players as chips (click one to open the player).
- **Your club:** highlighted, with its rank in the bar.
- **Movement:** snapshots now store each club's world rank (`rk`), so later saves show ▲/▼ rank movement and the change in rating against the previous save.

## Tabs, refresh and links

- **Reopening:** the app remembers which save this browser has open (`fc26-open-save` in localStorage) and reopens it from the file already stored in IndexedDB. A duplicated tab, a new tab or a refresh skips the loading page. **New save** forgets it.
- **Links:** the current screen is kept in the address (`#/club/123`, `#/league/16`, `#/rankings`, `/p/<playerId>` when a player is open). A duplicated tab lands on the same page, links can be bookmarked or middle-clicked, and the browser's back/forward buttons move between screens.
- **Storage:** everything stays in this browser, so a different browser or device still starts at the loading page.

## Nationality

- **Player search:** an *Any nationality* dropdown lists every country A–Z with its player count. A sortable **Nation** column sorts A–Z on the first click, with the best players first within each country. Clicking a player's country filters to it.
- **Club squads:** a *Nationality* option in **Order by** groups the squad by country, largest group first (e.g. "Scotland · 10 players"). In the other orders each player's nation shows under his name.

## Performance (v34)

- **Loading a save:** about 6 s → about 2.5–3 s. The page stays responsive because decoding runs in a Web Worker (`src/loader.worker.ts`, `src/loader.ts`) with a main-thread fallback.
  - The big win: dates were formatted with `toLocaleDateString(…options)`, which builds a new Intl formatter on every call (60k+ per load, about 3 s). One shared `Intl.DateTimeFormat` fixes it.
  - Squad ratings reuse each club's fit table across the ten formations and use typed arrays.
- **Snapshots:** previously every player card, timeline, the transfer feed and the Games page re-read *all* snapshots of *all* games from IndexedDB (22k players each). Now:
  - each game's snapshots are read once per tab and shared;
  - the cache is cleared on any write, including writes from other tabs via BroadcastChannel;
  - the DB is at v4 with a `gameId` index, so only one game's saves are read.
- **Per-player history:** looked up through a cached id map instead of scanning 22k rows per snapshot.
- **Player search:**
  - squad-depth analysis only runs when a depth filter or column is in use;
  - typing is deferred (`useDeferredValue`);
  - pages hold 50 rows;
  - depth and line-up indexes are cached per save.
- **Long lists:** Market finder and Transfers render 75 rows at a time with **Show more** (`src/ShowMore.tsx`). Transfer moves and Strongest clubs' star players are cached.
- **Animations:**
  - shorter animations, and only the first 12 table rows stagger;
  - an **Animations** switch in the rail turns all motion off;
  - the rail now scrolls on short screens.
- **Storage:**
  - Games & saves shows how much browser storage the Companion uses;
  - **Free up space** removes the stored FC files (~15 MB each) of all but the latest three saves, keeping their snapshot data for comparisons;
  - the app asks the browser to keep its storage persistent.

## FC 27 saves (v35)

FC 27 career saves open alongside FC 26 ones; the rail shows which game the save is from.

- **Container:** an FC 27 save body is one zstd frame. It is preceded by its uncompressed and compressed sizes (u64 each) and decompressed in the browser with `fzstd`. A directory after the `LTLE` marker lists ~80 tagged sections (`src/parser.ts → unpackSave`). The two T3DB databases inside keep the FC 26 table layout.
- **ID fixes (`src/fc27.ts`):** several ID fields are stored against a different base. Subtracting 1 from player IDs and 2 from club and league IDs restores the real EA IDs, which keeps names, crests and links working. A manager's club is off by 1. Contract end years are stored as two digits.
  - Worked out by matching about 13,000 players, 749 clubs and about 500 managers present in both games.
- **Names:** FC 27 renumbered its name tables, so names come from `public/data/names-fc27.json`, keyed by real player ID. That file combines the FC 26 names by ID with names carried over by matching birth date, nationality, height and foot, and covers about 16,900 of 22,400 players. The pencil covers the rest.
- **Your career:** FC 27 keeps career data outside the database. Your club comes from the manager row with ID 9999, the season from the save's date, and league tables are rebuilt from wins, draws, losses and goals.
- **New data:**
  - **Wages:** every player has a weekly wage, shown in all squads and as each club's wage bill.
  - **Release clauses:** shown on the player card and in a new Market finder lens, cheapest relative to value first.
  - **Growth profile (1–6):** on the player card and as a Player search filter. Names come from CMTracker's list of EA's six profiles. The number-to-name mapping is inferred from the data and marked "likely".
  - **Last ten match ratings:** for your squad, read from the `mflp` section.
- **Not yet available for FC 27:**
  - season stats;
  - contract details beyond the end year;
  - loans and manager history;
  - player-career detection.
  These live in FC 27's new section formats and still need decoding. The league-goals field is hidden because FC 27 doesn't update it after a Live Start.
- **Games:** FC 26 and FC 27 saves don't share IDs or seasons, so importing one into a game that holds the other asks first.

### FC 27 date and season (v36)

- **The problem:** FC 27 keeps very few news events, and right after a season rollover it keeps none. The date used to fall back to *today*, so a 2031 save showed "Season 1 (2026/27)".
- **The date:** it is now read from the save itself. The `mrdp` section starts with the in-game day as a yyyymmdd number (`readCareerDate` in `src/fc27.ts`). Checked on three saves: 30 May 2027, 14 Jun 2027 and 29 Jun 2031.
- **The season:** it follows from the date. The season turns over on 1 July, and season 1 is 2026/27.
- **Fixing older saves:** Games & saves has **Re-read saved files**, which decodes every stored save again with the current version. That fixes saves that were stored with the wrong date or season.

## FC 27 season stats and live league tables (v37)

FC 27 keeps every player's season numbers per competition in the save's `mecf` section (`src/fc27stats.ts`).

**How it was worked out**
- One save was edited in the Live Editor (Esposito's UCL goals and assists), then compared with the unedited save.
- Checked against the Live Editor's Season Stats for all five of his competitions, and against in-game squad totals for five Real Madrid players.

**Player stats**
- **Storage:** a counted block of 64-byte records, one per player per competition.
- **Fields** (bit offsets, least significant bit first):
  - 8–25: club or nation ID + 1
  - 26–44: player ID + 1
  - 45–54: competition ID
  - byte 9: sum of match ratings ×10 (u16)
  - byte 12: goals
  - 105–110: yellow cards
  - 111–113: red cards
  - 117–123: appearances
  - 131–137: assists
  - 162–167: clean sheets
- **Average rating:** shown like the game, the rating sum divided by apps and truncated to one decimal.

**Competitions**
- The game's own IDs, which appear stable across careers.
- A competition whose clubs are exactly one domestic league is named after that league.
- Cups, continental and international competitions use a small name table. Unknown IDs are described from their clubs ("Spain cup", "Germany Super Cup").

**League tables**
- FC 27 only writes the database's league table at season end; mid-season it's all zeros.
- Current tables are read from the standings rows in the same section: home and away W/D/L/GF/GA and points per club.
- For each league, the app uses the run of rows that covers exactly its clubs.

**Shown in the app**
- **Player card:** a "This season" table per competition (apps, goals, assists, clean sheets, cards, average) with a club total.
- **Squads:** a Season column (apps · goals · assists in club competitions).
- **League pages:** This season's leaders (top scorers, assists, average rating, keeper clean sheets) and W/D/L/GD in the table.

**Coverage:** FC 27 tracks player stats only in its more detailed simulation leagues, plus cups, Europe and international tournaments. Other leagues say so on their page.

## Seasons, awards and club history (v38)

A game now keeps **one save per season**, keyed like the game ("2031/32"). Importing a newer save of the same season replaces the older one; existing games are tidied once the first time they're opened. Each stored save carries a compact season record (`src/season.ts`, `SeasonRec`): every player's per-competition stats, the league tables, cup finals and managers.

**When to save:** after the last league match, before the new season starts in July. That captures the final tables, the finals and full award races. Older saves can be given a record with *Games & saves → Re-read saved files*.

**Seasons & awards page** (`src/Seasons.tsx`)
- **League tables:** FC 27-style table with zone strips (Champion, Champions League, Europa League, Conference League, promotion and relegation spots) for each league, following the usual UEFA allocation (England, Spain, Italy, Germany: 4 UCL places; France 3; Netherlands 2; Portugal and Belgium 1 plus qualifying). European Performance Spots and cup-winner places aren't modelled.
- **League awards** (each tracked league): Player of the Season (best average, at least half the games), Golden Boot, Playmaker (assists), Golden Glove (keeper clean sheets), Young Player of the Season (under 21). Shown "as it stands" until the season ends.
- **Ballon d'Or & trophies:**
  - **Ballon d'Or:** KIARIKA Career Mode Overhaul (FC 27 v1.2) bonuses: league title +30, Champions League +35, league top scorer +45 (2nd +28), top assists +40 (2nd +25). On top so the whole field ranks: 2 per goal, 1.5 per assist, 20 × (avg − 6.8), 1.5 per clean sheet for keepers, +25 for winning the World Cup or Euro. All competitions, club and country; 10+ apps. Click a name for the breakdown.
  - **Kopa Trophy:** best under-21 by Ballon d'Or score.
  - **Yashin Trophy:** 3 × clean sheets + 25 × (avg − 6.5) + 15 per title.
  - **Gerd Müller Trophy:** most goals, club and country.
  - **Club of the Year:** league title +40 and points per game × 15, both weighted by league strength (big five 1, Netherlands/Portugal 0.7, Belgium/Turkey/Scotland/Americas 0.55, other top flights 0.4, second tiers 0.2–0.35); UCL +40, UEL +20, UECL +12, domestic cups +12 (weighted), super cups +4.
  - **Johan Cruyff Trophy (Coach of the Year):** the club score plus goal difference per game × 6 (weighted), for clubs with a named manager.
- **Hall of fame:** every season's winners: the trophies above, Champions League winner, and each league's champion and award winners.

**National-team stats:** FC 27 keeps the last World Cup and Euro in the save until the next edition. Each edition is credited to the season that ended that summer (Euro 2028 → 2027/28), taken from the latest save holding it; qualifiers and other national-team competitions are left out. League tables and club reviews never include national-team games. The player card shows them with the year, greyed out and outside the totals when they're from an earlier season, plus an "All competitions (club + country)" total.

**Cup finals:** read from the standings rows. Penalty shoot-outs are recorded as a win, so they resolve. A final only counts once it's been played: the two finalists stand alone at the top for games played (super cups, domestic cups), a World Cup/Euro is complete, or a continental cup has reached the end of the season (from mid-May).

**Club pages**
- **Today · date · season:** the squad as it is in the open save (was Overview).
- **Season review:** final position and zone, P W D L GF GA Pts, trophies and lost finals, awards won by the club's players and manager, and squad stats in club competitions (apps, goals, assists, clean sheets, average, goals per competition). Pick any stored season.
- **History:** one row per season: league, position, record, goal difference, points, top scorer, trophies and awards. Click a season to open its review.

**Player names in FC 27:** generated players (regens) and new real players are named from FC 27's name dictionary, rebuilt by lining up real players' name IDs with their known names, checked against the dictionary's alphabetical order (`n<id>` keys in `public/data/names-fc27.json`). About 80% of previously unnamed players now get a full or partial name (a missing part shows as "?"). The rest still show as `Unknown #id` and can be renamed with the pencil on the player card.

**Fixes:** season totals and the club total now use rating points over rated matches, like the game. Supercopa de España is named.

## Cups & Europe, European awards, themed awards (v39)

**Competition structure** (`src/fc27comps.ts`). The `mecf` section also holds the game's competition objects (FIFA's compobj model), 49 bytes each: `ff 01 <u16 row> <u16 id> <u8 level> <u16 parent> <7-byte short name> <32-byte long name>`.
- Levels: 0 world, 1 confederation, 2 nation (`ENGL`), 3 competition (`C201`, the trophy code), 4 stage (`FCE_Round_of_16`), 5 group.
- A competition object's id, cut to 10 bits, is the competition id in the player-stat records (Serie A is object 1118 → 94).
- Standings rows (23 bytes) carry their group id, so every table and tie belongs to a stage. In a knockout tie the points byte is 3 for the side that went through, so shoot-outs and away wins resolve.

**What that fixed**
- Leagues and cups are told apart by their structure. The Taça de Portugal and ÖFB-Cup were being named after their leagues because only top-flight clubs are tracked; that gave Portugal and Austria a second "league" and Pavlidis a double top-scorer bonus. Cups are now named by trophy code (Taça de Portugal, ÖFB-Cup, Championship play-offs, Bundesliga relegation play-off…).
- Ballon d'Or bonuses are given once per player per league.
- Finals come straight from each competition's Final stage, so every cup has its real winner and score. A final that's drawn but not played shows as "not played yet in this save".
- Women's clubs are left out of the Ballon d'Or, its side trophies, and Club and Coach of the Year.

**Cups & Europe page** (FC 27 saves): every cup, European and international competition of a season, grouped by Europe, international, other continents and country.
- League phases and groups as tables (Champions League-style zones: top 8 to the round of 16, 9–24 to the knockout play-offs).
- The last knockout rounds as a bracket, lined up so each winner meets the next round. Two-legged ties show both legs; ties level on aggregate are marked.
- Qualifying rounds and big early rounds are listed as results.
- The header shows the winner and final score, or the final still to play.
- World Cup and Euro are named with their year, since they stay in the save until the next edition.

**Seasons & awards**
- **European awards** (UEFA colours): Player of the Competition, top scorer, top assists, Golden Glove and Young Player for each European competition, with the final result.
- **Ballon d'Or & trophies:** always black and gold, whatever your club colours. If the Champions League final isn't in the save yet, a note says its bonus is still to come.
- **Hall of fame:** a card per season with each winner, their club and crest, plus Champions League, Europa League and Conference League winners; league honours show each winner's club.

**Saving window:** the Champions League final is played in early June and FC 27 clears club stats in late June. A save from mid-June catches the whole season. Importing a summer save that has already been cleared shows a warning.

## Stricter Ballon d'Or (v40)

League bonuses and performance are now weighted by league strength and reputation (`LEAGUE_STRENGTH` in `src/season.ts`): Premier League ×1, LaLiga ×0.85, Serie A and Bundesliga ×0.75, Ligue 1 ×0.65, Portugal and Netherlands ×0.45, Championship ×0.3, Belgium/Turkey/Saudi/Scotland/the Americas ×0.3, other top flights ×0.22, second tiers and below ×0.12.
- **Golden Boot** 45 × strength; the runner-up gets a quarter of that (was a flat 28). **Most assists** 40 × strength, runner-up a quarter. **League title** 30 × strength.
- **Champions League winner** +35. **World Cup or Euro winner** +25.
- **Performance:** goals ×2 and assists ×1.5, weighted by the competition they came in (league strength; Champions League ×1, Europa League ×0.6, Conference League ×0.4, domestic cups half the club's league, World Cup/Euro ×1). Plus 20 × (avg − 6.8) × his league's strength, and 1.5 per clean sheet for keepers.
- Club and Coach of the Year use the same strength table.
- The breakdown is under "How it's scored" on the Ballon d'Or tab.

## Key players for team trophies (v41)

League titles, the Champions League and World Cup/Euro wins now count in full only for key players. The bonus (title 25 × league strength, Champions League 35, World Cup/Euro 25) is multiplied by a **key-player factor**:
- **Share of the team's games** in that competition: 75% or more counts in full.
- **Times impact:** the best of his average rating (7.6+ = full, 6.9 = none), his share of the team's goals and assists (35% = full) or, for keepers, the rate of clean sheets (40% of games = full).

For example, in the 2026/27 Man Utd save Declan Rice (3 goals, 13 assists, 7.09) gets ×0.39 of Arsenal's title (+10 instead of +30) and drops from 3rd to 12th. Saka gets ×0.79, Gyökeres ×1. Golden Boot and assist bonuses are unchanged.

## Qualification tags (v42)

League tables tag each club with what its position earns: Champions League, Champions League qualifying, Europa League, Conference League, Promoted, Promotion play-offs, Relegation play-off or Relegated. A second-tier champion is tagged "Promoted". While the season is unfinished the tags are dashed and mean "as it stands".

## Calendar-year leagues (v43)

Norway, Sweden, the MLS, Argentina, Brazil, Ireland, Korea, China, Japan, Finland and Iceland play a calendar year rather than August to May.
- **League list:** they sit in their own "Calendar-year leagues" group, labelled with the year of the table shown ("Sweden Allsvenskan · 2027").
- **Which year:** FC 27 keeps last year's complete table until the new season overtakes it. The live table is read from the competition structure (`readLeagueLive` in `src/fc27comps.ts`), so the app knows which year it's showing and how far the new season has got.
- **Awards:** they count towards Club and Coach of the Year only once their season is complete. A save where no August–May league has started (a summer save) awards neither yet.
- **Elsewhere:** the Hall of fame lists them last, and club reviews and history show their year.
- **Qualification tags:** a champion of a league outside the top seven gets "Champions League qualifying".
- **Deeper simulation:** best kept to August–May leagues. Calendar-year leagues' player stats straddle two of the app's seasons.

## Managers (v44)

- **Club header:** every club page shows the manager and the day he took over (`manager.managerjointeamdate`).
- **Season review:** shows the season's manager. If he took over after 1 July, it says so ("took over 2 Dec 2031") and names who he replaced. The replaced manager comes from an earlier save of the same season (kept as `pastManagers` when a newer save replaces it) or, failing that, the stored season before.
- **History tab:** a Manager column, with "Old → New" for a mid-season change.

## Squad stats order (v45)

The season review's squad table opens in **squad order**:
- **Regular XI:** the most-used keeper and the ten most-used outfielders, set out keeper → defence → midfield → attack.
- **Rotation:** players with a third of the games or more.
- **Squad & fringe:** everyone else.

Within a group, players are ordered by appearances, then rating. There's now an OVR column (the rating at the save's date). Click OVR, Apps, Goals, Assists, CS or Avg to sort the whole squad by that column instead.

## Key players in league tables (v46)

Click a row in a league table to open a small strip under it: the manager, top scorer, top creator (assists), best-rated regular (a third of the games or more) and the keeper with the most appearances, each with their stat. Several rows can stay open at once to compare clubs; **Open all / Close all** sits next to the league picker. Leagues without player stats (not in deeper simulation) show the four best-rated players instead. **Club page →** in the strip opens the club.

## Tournament run cards (v47)

On **Cups & Europe**, clicking any club (in a bracket tie, an earlier-round tie or a league-phase/group table) pins a card for its run in that competition:
- **Run:** every stage with its result (league-phase position and points; each tie's score and opponent, green for through and red for out).
- **People:** the manager, plus top scorer, creator, best-rated regular and keeper, all from that competition's stats only.

Pinned clubs are outlined in gold. The cards sit in a dock at the bottom of the screen that stays put while you scroll the bracket; it can be hidden or cleared, and several cards can be pinned side by side. In league tables the same key players come from that league (`keyPicks` in `src/Seasons.tsx`).

## Honours everywhere (v48)

`src/Honours.tsx` turns every season's awards and trophies into one list of honours (`seasonHonours`) and indexes them per player (`honoursByPlayer`). A player gets his individual awards, plus team trophies when he appeared in that competition for that club. All of them use the same styled block (`AwardBadge`) or chip (`AwardChip`):
- **Black and gold:** Ballon d'Or, Kopa, Yashin, Gerd Müller, Coach and Club of the Year.
- **UEFA navy:** European awards and European trophies.
- **Club colours:** league awards (Player of the Season, Golden Boot, Playmaker, Golden Glove, Young Player).
- **Gold plate:** league titles and cup wins. **Silver:** lost finals.

**In line, not yet awarded:** while a season is unfinished, the current leader of a race shows dashed and dimmed, labelled "In line · …" with "#1, not yet awarded". When the season (or the European final) is done, it turns into the full block.

**Where they appear**
- **Club season review:** the club's trophies, lost finals and its players' and manager's awards.
- **Club history:** trophies and awards as chips.
- **Player card:** a new "Honours in this career" section, season by season.
- **Player search:** up to three chips under each name, Ballon d'Or-level awards only (Ballon d'Or, Kopa, Yashin, Gerd Müller; won ones first, at most one race he's leading).

## Compact awards, full squad table (v49)

- **Award blocks:** now one-line badges (icon, award, player, stat) in the same colours (black and gold, UEFA navy, club colour, gold plate, silver).
- **Club season review:** two labelled rows: Trophies (titles, cups, lost finals, Club of the Year), then Awards (players' and the manager's individual awards).
- **Squad stats table:** shows the whole squad without an inner scroll box.

## A real Regular XI (v53)

The season review's Regular XI is now a proper team:
- **Keeper:** the one with the most games.
- **Formation:** whichever of 4-3-3, 4-4-2, 4-5-1, 3-5-2, 3-4-3, 5-3-2, 5-4-1 or 4-2-4 holds the most-used players in their lines (defence, midfield, attack). Each line is filled by appearances, and there's always at least one forward.
- **Layout:** each line reads left to right (LB, CB, CB, RB; CDM, CM, CAM; LW, ST, RW), and the formation shows in the header, e.g. "Regular XI · 4-3-3".

## Regular XI from the club's own formation (v54)

Each club's saved team sheet (the 11 position codes in `teamplayerlinks.position`) is kept in the season record (`SeasonRec.sheets`).
- **Shape:** the Regular XI uses that formation, named the usual way by `formationName`: wide players join the attacking-midfield band when there is one ("4-2-3-1"), otherwise the forward line ("4-3-3").
- **Who plays where:** slots are filled by repeatedly taking the best (slot, player) pair. Appearances count in full at a natural position and at half at a neighbouring one, so regulars land in their own positions and a much-used player covering another spot (Dorgu at left-back) beats a bit-part specialist.
- **Older records:** seasons stored before v54 have no team sheet and fall back to the best-fitting common shape. Re-read saved files to add the sheets.

## League tables from the competition structure (v55)

League tables now come first from each league's League_Stage group in the competition structure (`readStructureTables` in `src/fc27comps.ts`). The older reader, which looks for a run of consecutive standings rows, still fills in any league the structure doesn't cover.

The old reader could miss a whole league. In a March 2028 save it missed LaLiga, Ligue 1, the Belgian Pro League and the Austrian Bundesliga, so Real Madrid's season review said "No league table". The structure tables match the game exactly.

One gap remains: a few leagues have no standings in the save mid-season (the Eredivisie in that save, the Bundesliga in a January 2032 one). The game only keeps a match count and positions in the database for those, so the app can't build their table until the save holds it.

## Ballon d'Or v2 (v56)

- **Champions League counts more.** UCL goals and assists ×1.5 in the performance score (Europa League ×0.75, Conference League ×0.45). UCL top scorer +20 and best player (best average, at least half the most games) +15.
- **Less striker bias.**
  - Goals are worth 1.5 (was 2) and assists 1.25 (was 1.5).
  - The rating bonus is 35 × (avg − 6.8) × league strength (was 20).
  - Defenders now earn 0.6 per weighted clean sheet; keepers keep 1.5.
  - Golden Boot is 35 × strength (was 45) and most assists 30 (was 40).
  - New: League Player of the Season 35 × strength, which midfielders and defenders can win.
- **Cups count, for key players.** Each cup win adds a bonus by prestige, times the key-player factor in that cup (`CUP_BONUS`, `cupBonus` in `src/season.ts`):
  - Domestic cups are also scaled by the league's strength: major cup 12 (FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal…), league cup 6 (Carabao…), EFL Trophy 2, super cups 3.
  - European: Europa League 18, Conference League 10, UEFA Super Cup 5.
  - So the FA Cup is worth twice the Carabao Cup, and a Copa del Rey (×0.85) a little less than an FA Cup.
- **Unchanged:** the Champions League (35), league title (25 × strength) and World Cup/Euro (25) bonuses still use the key-player factor.

## Sim desk (v57)

A new tab (`src/Advisor.tsx`, analysis in `src/advisor.ts`) that suggests rather than simulates.

**Season score.** Every club season of 8+ games, from stored seasons and the open save, gets a production index:
- **Average rating**, adjusted for team results (ratings run lower at struggling sides): avg − 0.25 × (pts/game − 1.5).
- **Involvement:** goals plus assists per game for attackers and midfielders, clean sheets per game for defenders and keepers.
- **League strength.**

The index is turned into a z-score against players in the same line (GK/DEF/MID/ATT) rated within ±2 (widened until there are 25 peers). Seasons combine 1 / 0.6 / 0.35 by recency, weighted by games and shrunk by apps/(apps+15).

**Rating changes.**
- The suggested change is round(2.5 × z), capped at ±6. Players 32+ rise one point less; players 23 and under drop one point less.
- The ten strongest rises are rated 80+ (at most four defenders or keepers); the five strongest drops are rated 82+.
- Each comes with bullet reasons, and the amounts can be edited.

**Transfer ideas (up to 15).**
- **Outgrown his club:** an 85+ player (83+ if 23 or under), producing, at a club that can't realistically win. He's paired with a competing club in a strong league that starts someone at least 3 worse in one of his positions, using that club's team sheet.
- **Not producing · swap:** an 84+ starter at a big club well below his rating, a producing player from a smaller club in the same position to replace him, and a club where the star could reset.

**Live Editor script.** The ticked rating changes export as a Lua script for Live Editor's Lua Engine (`luaScript`). It loops over the `players` table with `LE.db:GetTable` / `GetFirstRecord` / `GetNextValidRecord`, adds the change to every outfield (or keeper) attribute, sets `overallrating`, and raises `potential` if needed. Players are matched by ID and their overall at the time; an ID one off is accepted only on an exact overall match. It logs every change and anyone not found.

## Sim desk per season (v58)

The Sim desk now works one season at a time, with a season picker at the top.

- **Default season:** the most recent one that has finished. A season counts as finished when every tracked league has played all its games and the Champions League final is done, or when a later season is stored. During a season (a March save, say) the desk keeps showing last season. It moves on once a save from after that season's UCL final is loaded.
- **Who's suggested:** only players who played the chosen season. Earlier seasons still count as context (60%, then 35%). Later seasons are ignored.
- **Club context:** where a team finished and its points per game come from the chosen season's final tables, not the open save's table. A summer save of a new season can't make every club look 0th on 0 pts.
- **Seasons listed:** only seasons up to the one in the save you have open, because the suggestions and the Lua script apply to that save.

## Sim desk: superstars, prospects, awards, positions and a transfer script (v59)

**Transfer ideas (up to 18).** Five kinds, sorted by kind:
- **Superstar · time for a new challenge:** 86+, aged 26–31, 2½+ years at a club in a European league that hasn't won the Champions League in the stored seasons. Paired with a big club that went deep in the Champions League and has a starter at least 2 below him. Each club's furthest Champions League stage per season comes from `uclRecord` (cup stages plus the final).
- **Outgrown his club:** as before, with a small bonus for Champions League depth.
- **Prospect · ready to step up:** 22 or under, 86+ potential, producing at a smaller club. Paired with a big club where he can win a place.
- **Prospect · needs minutes:** 21 or under, 85+ potential, in under a third of a big club's games. Suggested as a loan where he'd start.
- **Not producing · swap:** as before.

**Suggested terms.** Each idea gets terms from `contractFor`:
- **Fee:** value × contract factor.
- **Weekly wage:** from rating and the buying league's strength.
- **Length:** from age. Loans are 12 months.

Tick "Add to script" to include a move and edit its fee, wage, length or loan. `transferLua` builds a Live Editor script with `TransferPlayer` / `LoanPlayer`. It resolves IDs the same way as the rating script and skips anyone no longer at the expected club (checked with `GetTeamIdFromPlayerId`).

**Rating changes.**
- **Who's eligible:** superstars (84+), young high-potential players (23 or under with 82+ potential, or 21 and under already 78+), and 78+ award winners.
- **Award bonus:** individual awards add up to +3 (`awardBoost`). Ballon d'Or-level awards count most, league awards scale by league strength, Champions League awards count more than Europa and Conference ones, and races still being decided count half.
- **Caps on rises:** +2 at 90+, +3 at 87–89, +4 at 84–86.
- **Young players' potential:** moves with their overall.
- **List sizes:** up to 20 rises, 20 drops and 12 position-only fixes.
- **Position changes:** a regular whose club XI plays him in a different job gets a preferred-position change. The rating script sets `preferredposition1` and moves the old position to second.

## Sim desk: transfers after rating changes, five-star destinations, position order kept (v60)

**Transfers come after rating changes.**
- The rating choices (ticks and edited amounts) now live in `Advisor`.
- `transferSuggestions(..., adj)` reads every player at his rating after the ticked changes. That covers starters, XI averages, upgrade gaps and wage estimates.
- A move only stands if it's still an upgrade: Kvaratskhelia → Barcelona over Gordon drops out once Gordon's +6 is ticked.
- Cards show the adjusted rating with a small +/−, and the list updates as you tick or edit ratings.
- The transfer script carries both `from` and `after`, so it matches players whether or not the rating script has run first.

**Five-star destinations.**
- Superstar and "outgrown" moves go only to elite clubs: the Companion's five-star rating, or the game's five stars with 9+ international prestige.
- No more Brighton → Dortmund.

**Position changes keep the list.**
- The rating script puts the new position first in `preferredposition1–4` and keeps the others in order below it.
- If he already had that position, it just moves up. Otherwise the rest shift down one, and only a full list of four loses its last entry.
- The log shows the old and new position lists.

## Sim desk: transfer ideas ranked on fit, with three clubs each (v61)

`transferSuggestions` now ranks up to three clubs per player (`Dest`: club, who he'd replace, score, notes, terms) with `options()`. The card lets you pick one, and the script uses that pick.

**Position fit.**
- He replaces a starter in the job he actually plays (`FAM`: RW/RM, LW/LM, ST/CF, CAM, CM, CDM, CB, RB/RWB, LB/LWB, GK), taken from the destination's team sheet.
- Prospects and resets may be offered one of their other listed positions, at −1.5.

**Form, not just overall.**
- `eff(p)` = overall plus 2.5 × season score (±5), or the new rating if a ticked rating change covers him.
- The upgrade is measured against the starter, or a bench player in that role playing as well (the real competition).
- Minimum upgrade: +2 for superstars and resets, +3 for "outgrown".

**Need.**
- A weak spot: the starter below the XI's level.
- League finish: 2nd or lower, and 5th or lower.
- Champions League exit before the semi-finals.
- A club that won the league and reached the UCL final with the starter in form gets −3.5 (no pressing need).
- A bench player already covering the role is −1.

**Compatriots.** +0.5 each, up to three, plus 0.4 if they're international teammates. Named on the card.

**Rivals.**
- `RIVALS` lists classic rivalries, which are never suggested.
- A direct top-four rival in the same league is −1.5.

**League.**
- +1.2 for a new league after four or more years at his club.
- −0.5 for staying in the same league after five.

**Ambition.**
- Superstars: Champions League depth and a league title.
- Outgrown: how much bigger the club is.
- Prospects: league strength, plus a starter aged 31+.

**Pools.**
- Superstars and outgrown stars need at least one five-star club. The list is topped up to three with 4½-star clubs of 8+ international prestige, marked.
- Prospects step up only to 4½-star clubs with 7+ prestige.
- No club is the first choice more than twice; the next option moves up.

## Sim desk: superstars only, the 90 line, underrated regulars (v62)

**Transfers: superstars only.** The prospect kinds are gone; the game handles lower-rated players.
- **Superstar:** up to 10.
- **Outgrown:** up to 6. Now 85+ at any age, and also any player 8+ above his XI at a club that isn't five-star, however well they did (Nico Paz at Como).
- **Swap:** up to 3. The star now has to be 86+.
- **Per club:** at most two players leave any one club. The first choice is always a five-star club.

**Position fit.** A neighbouring job (CAM ↔ CM, CM ↔ CDM) costs 1. Another listed position costs 1.5 and is now allowed for stars too.

**The 90 line (rating changes).**
- **Holding 90+:** needs +0.5 sd against players rated around him. Otherwise he drops to 89, to 88 below −0.5 sd, or to 90 with a Ballon d'Or-level award. A drop is at most 6 in one go.
- **Reaching 90:** needs +1 sd. 91 needs +1.5, and anything higher needs +2. Awards count half.
- **Potential:** unchanged for anyone 86+.
- **Default ticks:** these 90-line drops are ticked by default, along with the rises. On the Chelsea 2027/28 save that takes the number of 90+ players from 19 to about 15.

**Underrated.** A regular at a big club gets the "Underrated" tag if he plays 25+ games at +1 sd or better and is rated 76+. A big club here means 4½+ stars and 7+ international prestige. These players rank ×1.4 (Samuel Lino, Foden).

## Sim desk tweaks (v63)

**Superstar moves.** These go only to five-star clubs. The 4½-star top-up (AC Milan and the like) is gone, so some superstars show one or two options instead of three. "Outgrown" stars can still be topped up.

**The 90 line spares young stars.** Under-27s rated 90+ aren't dropped for a dip in form; their "Why" says so. The 90-line drop now targets players aged 27 and over who aren't playing like a 90 (Dembélé 91 → 89, Saliba 90 → 89). Yamal, Bellingham, Pedri, João Neves, Cubarsí, Diomande and Pacho keep their ratings.

## Summer tournaments in a post-season save (v64)

A save from after a summer World Cup or Euro (for example 17 July 2028, with Euro 2028 complete) is read in full. The tournament is filed under the season that ended that summer (2027/28) everywhere:

- **Cups & Europe:** World Cup and Euro cups are grouped by edition. Each season shows the edition played the summer it ended, taken from the save that holds the most of it. Euro 2028 now appears under 2027/28 with Spain as winners. Before, it appeared under 2028/29 as "Final not played yet", because the final had already been credited to 2027/28.
- **European awards:** the World Cup and Euro credited to a season get their own tab ("Euro 2028"), with player of the tournament, top scorer, assists, golden glove and young player.
- **Ballon d'Or and honours:** the winners' bonus already applied (Fermín +25, Yamal +14 on this save). Euro and World Cup awards now count like Champions League awards in the Sim desk's award bonus.
- **Player card:** the tournament row now says it counts for the season that ended that summer, instead of "earlier tournament, not in totals".
- **Summer-save notice:** it now says the tournament was read and added to last season.

## World Cup and Euro weigh heavily in the Ballon d'Or (v65)

- **Winning the tournament:** worth more than winning the Champions League (35). A World Cup is 70 and a Euro 55, × key-player factor. Other international tournaments are 35.
- **Losing the final:** 35% of the winner's bonus.
- **Top scorer and best player:** +20 each, like the Champions League races.
- **Goals and assists:** those at a World Cup or Euro count ×1.5, the same as the Champions League. Qualifiers count ×0.5.
- **On the Chelsea 2027/28 save with Euro 2028:** Fermín 100 → 132, Yamal 103 → 122. Esposito gets the Italy finalist bonus.
- **"How it's scored" panel:** lists the new values.

## Set and lock the Ballon d'Or (v66)

- **Setting the winners:** on Seasons & awards → Ballon d'Or & trophies, click **Set the winners**. Pick the winner and, optionally, 2nd and 3rd, either from the top 30 or by searching any player. Then click **Lock in**.
- **Where it's saved:** locks are stored on the game (`Game.ballonLocks`, per season key), so they survive reloads and travel with Export game. `saveGame` keeps stored locks when an older copy of the game is saved, and `exportGame` reads the stored game.
- **Where it applies:** `awardsOf` puts the locked podium at the top of the Ballon d'Or list, marked 🔒 and showing their computed points. That carries through to:
  - the Hall of fame
  - player honours and search chips
  - the Sim desk's award bonus (Ballon d'Or +3, 2nd/3rd +1.5)

  A locked winner counts as awarded even mid-season.
- **Changing it:** **Change** edits the podium and **Unlock** goes back to the computed ranking. Locks live in `src/locks.ts`, which uses a small external store so every view refreshes.

## Ballon d'Or edit, low-key (v67)

- **Edit button:** a small "✎ Edit" button next to the Ballon d'Or heading replaces the "Set the winners" button and the lock banner.
- **No lock markers:** a locked podium now looks like a normal result. There's no 🔒 in the list and no "locked in" label in the Hall of fame or honours; they show the winner's points as usual.
- **Undoing it:** the editor has "Back to the calculated result" to undo a lock.

## Ballon d'Or: the Champions League counts most (v68)

The Champions League now outweighs any domestic award, and domestic awards are smaller:

| | Before | Now |
|---|---|---|
| Champions League winner (× key player) | 35 | **60** |
| Champions League beaten finalist (× key player) | 0 | **21** |
| Champions League top scorer | 20 | **35** |
| Champions League best player | 15 | **35** |
| League title (× strength × key player) | 25 | 20 |
| League Golden Boot (× strength) | 35 | 25 |
| League Player of the Season (× strength) | 35 | 25 |
| League most assists (× strength) | 30 | **12** |

- **Example:** Bruno Fernandes (PL title, Player of the Season, most assists, FA Cup) drops from 203 to about 170. Vini Jr. (UCL winner and top scorer, 31 G 20 A) rises from 166 to about 206.
- **Order of the big prizes:** World Cup 70 > Champions League 60 > Euro 55.

## Ballon d'Or rebuilt competition by competition (v69)

`computeAwards` now scores the Ballon d'Or one stat line (competition) at a time:

- **Production:** 1.5 per goal, 1.2 per assist, plus 1 per game per rating point above 6.9 (only with 3+ rated games; averages clipped to 5–9.3). Clean sheets add 1 each for keepers and 0.4 for defenders.
- **× size of the competition** (`rowWeight`):
  - International: World Cup 1.7, Euro 1.5, qualifiers 0.4.
  - European: Champions League 1.6, Europa League 0.7, Conference League 0.4.
  - Leagues: × their strength.
  - Domestic cups: major cup 0.45, league cup 0.25, super cups 0.15, each × the league's strength.
- **× how far his team went** (`success`):
  - League: 1st ×1.3, 2nd ×1.12, 3rd–4th ×1, 5th–7th ×0.9, lower ×0.8.
  - Cups and tournaments: won ×1.35, final ×1.2, semi-finals ×1.1, quarter-finals ×1, last 16 ×0.92, earlier ×0.85. Rounds come from the cup structure (`unpackCups`) and the finals.
- **Trophies** (× key player): Champions League 40 (finalist 30%), World Cup 50, Euro 40, league title 15 × strength, domestic and European cups as before.
- **Individual awards, now small:**
  - Champions League top scorer and best player +15 each; World Cup / Euro the same.
  - League Player of the Season 12, Golden Boot 10, most assists 5, × strength.
- **League strength:** LaLiga is now ×0.95 (was 0.85).
- **Ballon breakdown:** each player's row lists his top competitions with their sums, e.g. "Champions League: 13 G, 7 A, 8.61 in 14 · won it ×1.35 · weight ×1.6 → +112".
- **Yashin Trophy:** counts only trophy lines as titles.
- **Results on the UNITEDNISTELROOY game:**
  - 2026/27: Mbappé 232 (49 goals, 3rd in LaLiga, UCL semis), ahead of Akliouche 168 and Álvarez 166.
  - 2027/28: Vini Jr. 244 (UCL winner and top scorer), ahead of Diomande 178, Gordon 165 and Bruno 159.

## Ballon d'Or: winning counts once, defenders count properly (v70)

- **Winning counts once.** The "how far" multiplier no longer includes the win itself:
  - League champions and runners-up both get ×1.12.
  - Cup and tournament winners and beaten finalists both get ×1.2.
  - The win is counted once, as the trophy bonus (× key-player factor).
- **Clean sheets and defending:**
  - Defenders get 3.5 per clean sheet (was 0.4), keepers 2.5, holding midfielders (CDM) 1.5.
  - For defenders and CDMs the rating counts ×2 per game.
- **Winners unchanged:** Mbappé still wins 2026/27, Vini Jr. 2027/28 (UNITEDNISTELROOY), and Rogers 2027/28 (UPTHECHELS).
- **Defenders in the race:** an elite defender's season now lands in the top 5–10 (Hincapié 5th, Saliba 10th in 2027/28; Johnny Cardoso 8th for Chelsea). It can't overtake a standout forward season unless his own is exceptional.

## Ballon d'Or: winning through the multiplier only (v71)

- **No trophy bonuses.** The separate bonuses (league title, Champions League, cups, World Cup / Euro) are gone.
- **Winning is in the multiplier.** The "how far his team went" multiplier includes the win again: league champions ×1.3, 2nd ×1.12; cup winners ×1.35, finalists ×1.2. Winning is counted once, in proportion to what he did in that competition.
- **Results:**
  - Winners unchanged: Mbappé 218 (2026/27), Vini Jr. 204 (2027/28), Rogers 209 (Chelsea 2027/28).
  - Squad players on winning teams drop (Dembélé 12th, Diomande 6th).
  - Defenders hold their places (Hincapié 3rd, Saliba 10th).
- **Other effects:**
  - The Yashin Trophy counts titles from the "champions / won it" lines.
  - The "How it's scored" panel no longer mentions the key-player factor.

## Ballon d'Or: success scaled per competition (v72)

- **Formula:** the "how far his team went" multiplier is scaled by the competition: `1 + scale × (base − 1)` (`BALLON.successScale`).
- **Scales:**
  - World Cup 2, Champions League 1.75, Euro 1.6, other continental tournaments 1.2, qualifiers 0.3.
  - Leagues 0.5 + 0.7 × strength (Premier League 1.2, LaLiga 1.17, Serie A / Bundesliga 1.03, Ligue 1 0.96, Portugal / Netherlands 0.82).
  - Europa League 0.8, Conference League 0.5.
  - Major domestic cups 0.6 and league cups 0.35, each × (0.5 + 0.5 × league strength). Super cups 0.15.
- **Example multipliers:** winning the World Cup ×1.7, the Champions League ×1.61, the Premier League ×1.36, the Copa del Rey ×1.2, the Carabao Cup ×1.12. A Champions League league-phase exit is ×0.74.
- **Winners unchanged:** Mbappé 222, Vini Jr. 227 (his UCL run is now +134), Rogers 228.

## Dynamic PlayStyles (v73)

A new tab (FC 27). Pick a season, then any player, and it suggests the PlayStyles and PlayStyles+ his season has earned or lost. You can set any of them yourself and get a Live Editor script.

**Data**
- **`Player.ps`:** the save's `trait1`/`trait2` (PlayStyles) and `icontrait1`/`icontrait2` (PlayStyles+), read in `model.ts`.
- **Bits:**
  - FC 27's 30 outfield PlayStyles are bits 0–29 of trait1: Finesse, Chip, Power, Dead Ball, Precision Header, Acrobatic, Low Driven, Gamechanger, Incisive, Pinged, Long Ball, Tiki Taka, Whipped, Inventive, Jockey, Block, Intercept, Anticipate, Slide Tackle, Aerial Fortress, Technical, Rapid, First Touch, Trickster, Press Proven, Quick Step, Relentless, Long Throw, Bruiser, Enforcer.
  - Keeper PlayStyles are bits 0–5 of trait2: Far Throw, Footwork, Cross Claimer, Rush Out, Far Reach, Deflector.
  - A PlayStyle+ is the same bit in the icon field.
  - The mapping is checked against known players (Van Dijk Aerial Fortress+, Mbappé Quick Step+, Yamal Technical+).
- **Hidden traits:** in trait2 (bits 6+). These are never touched.

**Engine (`dynamic.ts`)**
- **Each PlayStyle has:** the positions it suits, weighted attributes, and a PlayStyle / + threshold.
- **Score** = attribute level + season boost (−3…+5) + role hint (+1, or +2 at ++).
- **Season boost:** the stat that PlayStyle is about, judged against what his position usually produces:
  - goals per game (shooting)
  - assists per game (creative passing)
  - rating (passing and ball control)
  - clean-sheet rate and rating (defending, keepers)
  - cards (Bruiser, Enforcer)
  - games played (Relentless)
  - plus 0.6 × his season z against players rated like him
- **Earning a PlayStyle:** score at the threshold, attributes within 4, and a season boost of 1+.
- **Earning a PlayStyle+:** the + threshold, attributes within 3, a boost of 2.5+, and 80+ overall.
- **Without a season:** only a clear attribute case, and never a +.
- **Caps:**
  - PlayStyles in all: 9 at 88+, 8 at 84+, 7 at 80+, 5 at 75+, else 4.
  - PlayStyles+: 3 at 90+, 2 at 85+, 1 at 80+.
  - At most 3 gains per season.
- **Downgrades and removals:** only when a real season clearly doesn't back them. These are never ticked by default.

**UI (`Playstyles.tsx`)**
- **Season chips:** like the Sim desk.
- **Side list:** search any player, plus "Stand-out seasons" (players 75+ with 15+ games and something earned), filterable by line.
- **Player panel:**
  - his season line and roles
  - PlayStyles now and after
  - suggestions with "Why" (attributes, the stat, the role)
  - "Tick all gains"
  - a full grid with none / PS / PS+ per PlayStyle and its score
- **Script:** every player you change joins one script.

**Lua (`playstylesLua`)**
- Finds players the same way as the rating script.
- Sets or clears only the bits you changed, with plain arithmetic.
- Logs each player's changes.

## Countries (v74)

A new tab with two sections, "Strongest nations" and "National Team of the Year".

**Strongest nations**
- **The XI:** every men's nation with 14+ players gets its best possible XI from all its players (`nations.ts`).
- **Formations tried:** 4-3-3, 4-2-3-1, 4-4-2, 4-1-2-1-2, 3-5-2, 3-4-3 and 4-3-2-1.
- **Filling the slots:** players are placed greedily on the best player-slot pairs. A listed position counts at full overall, a neighbouring one at −3, the same line at −8.
- **Strength:** 85% XI average + 15% bench.
- **Bench:** 12 players, two of them keepers.
- **National team:** matched by the nationality most of its called-up squad has, so Netherlands ↔ Holland and Türkiye ↔ Turkey. That gives the manager (from the save) and the game's squad rating.
- **Table:** rank, manager, best XI, strength, bench, the game's squad rating, formation, best player.
- **Nation page:**
  - the XI on a pitch
  - the bench
  - the manager's called-up squad, marked "best XI" or "not in the best 23"
  - who's in the best 23 but left out

**National Team of the Year**
- **What counts:** competitive internationals per season (friendlies left out), read from the season's cup tables and ties.
- **World Cup / Euro:** taken from whichever save holds most of the edition that ends that season.
- **Score:** points per game × 15 + goal difference per game × 6 + 0.5 per game (up to 12), plus World Cup or Euro progress. The World Cup counts in full, a Euro / other continental tournament ¾: knockout round 3, last 16 8, quarter-finals 14, semi-finals 22, final 32, winners 45.
- **Default season:** the latest finished season.
- **Results:**
  - Chelsea game, 2027/28: Spain (Euro winners) ahead of Italy (finalists), Portugal, Croatia, Belgium.
  - Strongest nations: Spain, France, England, Germany, Brazil, Portugal.
