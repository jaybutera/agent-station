# Agent station

A local 3D management game over the user's real Claude Code agents. Stations are business projects, drones are
agents, and everything on screen is read from this Mac. It can also start, message and end agents, and close git worktrees.

## Run and test

    python3 -B server.py            # http://127.0.0.1:8795, standard library only, no build step
    python3 -B test_trees.py        # closes worktrees in a throwaway home folder, checks no work is lost
    python3 -B test_aim.py          # which object a tool call is about
    python3 -B test_panes.py        # which session a herdr pane holds
    python3 -B test_waits.py        # an agent with a running task is waiting, not finished
    python3 -B test_commits.py      # new commits are noticed, counted and credited to the right agent
    python3 -B test_sort.py         # which station a new agent goes to
    python3 -B test_models.py       # which model an agent runs on, which picks its ship
    python3 -B test_usage.py        # the Claude plan's limits, from Claude Code's cache
    python3 -B test_phone.py        # only the owner's own phone gets in over Tailscale
    python3 -B test_contracts.py    # a contract pays on proof, misses its deadline, or is signed off by hand; when the watcher may look
    python3 -B test_defense.py      # credits buy defences, raids come and end, and a page's report is checked
    python3 -B test_convoy.py       # your ship is bought, mended and paid for what it brings home, within what a convoy had
    python3 -B test_trust.py        # Claude's question whether to trust a folder is answered with Yes
    sh phone.sh                     # opens it to the phone and prints the address; `sh phone.sh off` stops that
    uv run --no-project --with playwright python test_page.py [screenshot folder]   # needs the server running
    uv run --no-project --with playwright python test_mobile.py [screenshot folder] # the phone layout, by touch

Started by hand; there is no service. Restart it after changing a `.py` file. HTML and JS are read fresh on each load.
Run all tests before committing. When a change is visual, take screenshots and look at them.

## Files

- `server.py`: all endpoints. Reads transcripts in `~/.claude/projects`, `herdr`, the backtest job server on :8790,
  git, and `~/docs/yt-channel/stats.md`. A source that is down is left out, never faked.
- `trees.py`: the worktree scan, what depends on each one, and closing. Also a command: `python3 -B trees.py close <folder>`.
- `contracts.py`: the contract store, the checks on what the client writes, and the proofs (`merged`, `ran`).
- `defense.py`: what was bought for each station, when raiders come, the damage, and every credit spent. `defense.js`: guns, raiders, damage and your own gun.
- `convoy.py`: your ship, which convoys are in reach, what a raid brought. Kept in `defense.json` with the other money. `convoy.js`: the ship, its slip, the jump and its panel. `fight.js`: the freighters, the hunt and the fight.
- `engine.js`: planet, materials, block shapes, camera, sound. `live.js`: stations, drones, panels, warp. `live.html`: markup and styles.
- `projects.json`: stations and the rules that sort agents into them. An agent no rule knows joins the station of an agent in
  the same herdr workspace (`join` in `server.py`), so a branched session always gets a ship.
- `lib/`: three.js r147, vendored. `mockup/`: the first fake-data prototype, not served.
- Not in git: `contracts.json` (your goals, offers, contracts and the wallet: never delete it), `defense.json` (what those credits bought: never delete it either), `state.json` (agents moved or set aside), `trees-seen.json` and `trees-about.json` (caches),
  `kept/` (files saved from closed worktrees, which may be the only copy: never delete it).

## Waiting is not finished

- An agent that ended its turn is still waiting while a background command, a subagent or a `ScheduleWakeup` timer of its own runs
  (`waits` in `server.py`). It never goes to the Finished dock then, and does not count as idle.
- Commands come from the process list: a child of Claude that loaded a shell snapshot. Do not use the log for this, it can miss an end.
  A command where every program at the bottom only listens on a port is a dev server, which nobody waits for.

## Claude usage

The meter at the top, its panel and the tank farm behind the core show the limits of the user's Claude plan. The numbers are in
`cachedUsageUtilization` in `~/.claude.json`, which Claude Code only refreshes when asked, so `usage` in `server.py` runs `claude -p /usage` when they
are five minutes old and a page is open. That uses no model and costs nothing. It is not documented and may change with an update: the last
reading then fades and shows its age. Never read the login token to ask the API directly.

## Goals, contracts, the client and the watcher

The user writes their goals in the game as one free text, and changes it whenever their aims change. A client is a hauler that comes to the pad behind
the work decks with offers. An accepted offer is a contract with a deadline. The currency is credits (cr); never use EVE's own names for things.

- A client comes when the user calls one, or when the watcher sends it. `watcher` in `server.py` has Haiku look at the last six hours (what the user typed to
  agents, activity by hour, stopped agents, open contracts) and decide whether the user is drifting from the goals. `may_look` are the cheap rules in front of it:
  at most every 15 minutes, only while a page is open, never within three hours of the last visit, plus three hours for each open contract, or while offers wait. It can be switched off in the panel.
- The page never names the watcher or a model, and never says how often anything looks: it is a game. There a client came by on its own, with its reason.
- `ask_client` makes one Fable call with no tools. Contracts are outcomes the user steers over days, not chores: anything one agent could be handed in a
  single message is too small. The user found the first offers too small and specific.
- An offer stands for 30 minutes (`OFFER`), and for 10 minutes after the client last answered a message about it. Then it is withdrawn, and a client with
  nothing left flies off. The user asked for this: without a time limit they would let offers sit forever.
- Every offer and open contract has Accept, Message and Decline, or Message and Sign off. A message goes to the client (`talk`, one Fable call), which answers
  and may change an offer that is not accepted yet. The terms of an accepted contract never change.
- A contract pays only on proof the server reads itself: every commit of its branch is in master (`merged`), or a backtest that names it finished with a
  result after acceptance (`ran`). Never pay on an agent's or the client's word. Signing off by hand is allowed, is confirmed first, and stays marked: its crate is grey.
- Past the deadline a contract is missed and pays nothing. Pay comes from the size (`PAY`), never from the client, so prices stay comparable between runs.
- What a contract cost is the active minutes of the agents started from its brief (`spent_on`). The plan's usage cannot be split by contract, so it is not used.
- The ship flies in when offers arrive, stays while an offer is out or a contract is open, and flies off with its crates after that. Its 24 cradles are the
  contracts accepted on this visit: a lamp is an open one (station colour, orange in its last day, red when missed), a crate is a paid one, carried over from
  the hatch like a commit when it is paid while you watch. A client the watcher sent is announced once at the top of the page, as a client that arrived.
- New rules in `contracts.py` need a case in `test_contracts.py`. Test client, talk and watcher calls on a copy with its own `contracts.json`, not on the user's.

## Defences and raids

Raiders attack now and then, as in Factorio, and look like EVE's pirates. The user asked for a few items to start with, and more later: a new one needs
a price in `ITEMS` (`defense.py`), an entry in `GUN` and a shape in `gunGeo` (`defense.js`).

- Money comes from contracts and from your own raids. Shooting raiders down pays nothing. The wallet (`purse`) is what contracts ever paid, plus `won`, minus `spent` in `defense.json`; `contracts.json` is not touched.
- The server decides when a raid comes (two to six hours apart, only while a page is open, at the station on screen, never within five minutes of coming back)
  and how strong it is (`size`: at the user's request it follows how large the station is, counted in `parts`, not the defences, the credits or the number of raids. Buildings
  that can be added later must be counted there. A raid that went badly eases the next ones, and the first ones are eased (`ease`)). There is a minute of warning. The panel can lure one at once.
- One page claims the raid, flies it (`battle`) and reports once. A raid that no page finished in five minutes is settled in `settle` from the guns that stand
  there, so closing the page is no way out. With reduced motion the page never flies one.
- What is at stake: parts look shot up until they are repaired, a gun can be knocked out, and one raider robs the core of a fifth of the wallet, 200 cr at most.
  Shot down before it is gone, the money is kept. Damage never touches agents, worktrees or anything real.
- Repairs cost 50 cr for one level, and every commit to a station's repos repairs one level there for free, so real work mends it when there is no money.
- Your own gun on the tower is free and always there. Alone it should manage the first small raids and lose against big ones: keep that when changing numbers,
  by flying raids fast in the page as `test_page.py` does.
- No buttons at the top for defences or your ship: the user finds they pollute the bar. Clicking any gun opens the defences, clicking the slip opens the ship, and tabs in the panel switch between them. Only the phone has a Defences tab.
- An empty platform is never on screen. Buying is two steps, what and then where: only then are the free places marked, on the station and as buttons in the panel, and nothing is
  paid until one is chosen. The shuttle brings the platform with the gun, and takes both away. The user asked for this.
- Damage shows at fixed places on each part (`HURT`). A new building needs an entry there and its name in `PARTS`. The shield is seen only where it stops a shot, never as a dome.
- Test raids on a copy with its own `defense.json` and `contracts.json`. `test_page.py` flies its raids in the page only and reports nothing.

## Your ship and the convoys it raids

The user asked for this as a minigame and a second way to earn: buy a ship, raid cargo ships, fight their turrets and escorts, steal loot. They found the first
version gimmicky, too fast and too easy: a ship shot down is now lost, ships have weight, and the convoy has to be found first.

- One ship for the whole game (`PRICE`). It stands on its own slip at the station where it was bought. The slip is there only once it is bought, is flown in, and counts as a building in `parts`, so raiders hit it too.
- Shot down means the ship and its loot are gone. The slip stays (`slip` in `defense.json`) and the next ship goes there. The page reports the hull during the raid (`hull`) and it only goes down, so
  reloading or quitting saves nothing: the ship comes home with 30 less than it last had, or is lost if that leaves nothing. A raid no page ended is settled the same way after `LIMIT`.
- Three kinds of convoy (`CONVOYS` in `convoy.py`: crates, pay, guns, patrol, hours until the next). Those hours keep contracts the main income and raids from taking over the day. A new kind also needs an entry in `FR` in `fight.js`.
- Crates count only when they are aboard at the jump home. The hull is mended with credits, or by `MEND` with every commit. Under `FIT` it cannot fly. While the ship is out no raiders come, and it cannot leave while they are on their way.
- A convoy is reported once at the top of the page (`tip`). Launching does not lead to the fight: `startHunt` drops you among a few signals, of which one is the convoy. Turning the nose to one reads it, the drive takes you there, and a
  wreck gives flares, an empty hauler nothing, a patrol trouble. Then you come up unseen (`creep`): speed and the drive give you away, and behind their engines you are hard to see. `startRaid` skips all that, for tests.
- The fight is flown around the freighter, which stands at the origin with the station hidden; the planet runs past instead. `raidStep` needs no screen. The nose turns towards where you aim with a limited, built-up
  turn, thrust changes the flight slowly, and guns reach only `cone` from the nose. Keep it heavy: the user found fast moves unreal. Hull hits can break engine, guns or thrusters. The jump home does not work within `CLEAR` of the freighter.
- How hard it is stands in `RULE`: a pilot of middling skill should bring home several crates from the lone hauler and seldom lose the ship, and one that stays too long at the larger two should come home badly damaged or not at all. Check that by flying
  raids fast, as `test_page.py` does. At most `hunters` escorts attack at once. Turrets cannot aim below their own deck, so every freighter has sides that are safer.
- Keep explanations off the screen: the user does not want helper text there forever. How something works is said once (`teach`), and the controls show while paused.
- Sound is made in the page (`snd`) and plays only in raids. M mutes it, and that is remembered.
- On the phone a finger steers, the guns fire by themselves, and Boost is also the drive. Your ship shares the Defences tab there. With reduced motion raids cannot be flown.
- All scripts share one global scope, and a second function of the same name silently replaces the first: check new names against the other files.

## On the phone

- `tailscale serve` passes the tailnet address on port 8795 to 127.0.0.1:8795. The server itself still binds to 127.0.0.1 only. Never use Funnel.
- Only phones and tablets on the same Tailscale account get in (`refusal` in `server.py`). `hub`, `box` and other servers are refused,
  because the page can start agents without permission prompts. New rules need a case in `test_phone.py`.
- It is plain http inside the encrypted tailnet, so browser features that need https (such as the clipboard) are missing there.
- The user wants it easy there, even if it looks less cool than on desktop. Nothing may need panning or precise aiming: the home screen is the
  station with a list of agents or ships under it, a row flies the camera there, Previous and Next step on, tabs sit at the bottom.
  All of it applies up to 860px wide (`wide()` and one `@media` block). Anything new needs a row or button at least 44px high.
- `remote` in `live.js` is true on the phone: it polls less often, and the server compresses its replies, to spare mobile data.

## Finished dock

Where agents recharge. A boom, lamp and deck conduit light up only for an agent that is plugged in there, and the reactor's gauge
shows one tick for each, up to 24.

## Look

EVE Online, not a cartoon: dark plated metal (`G` in `engine.js`, panels at real scale), uneven silhouettes with masts and fins, and
light only as thin lines, small windows and navigation lights. Large glowing shapes and
mirrored pairs of props look like toys: a gauge is a slit in a real machine, and machines stand together where they would be built. No icons, signs, neon rims or bright toy colours.

Colour carries meaning, so it must read from the overview. Agents have pale hulls and a status plate in the list's colours (green
working, blue waiting for a task, orange asking you, red stopped, grey finished). The hull is the model that wrote the last reply
(`agentGeo`): Fable a twin-boom cruiser, Opus the four-rotor drone, Sonnet and Haiku a tiny courier. A subagent is a small copy. A new hull must
fit a charging cradle: under 2.4 long and wide, with a place for the boom to plug in (`charge`). Each dock has its own deck tone. A worktree's berth
is painted orange if work exists only on this Mac, the station's colour if it is unmerged but pushed, grey if nothing is left to merge.

## Planet and sky

All in one block of `engine.js`, with no image files. Noise comes from a 32-cell 3D texture made at load (`NOISE`), one lookup per layer of detail.
The station hangs over the planet's equator (`SPIN`), so the ground streams past below. Clouds are a layer of their own 7 above the ground (`cloudDeck`), lit on the side that faces the sun, with their shadow on the terrain: drawn on the
surface they looked painted. They drift a little faster than the ground and are wound around storms (`adv`); their shapes change only slowly, because the user found
cloud patterns that visibly blend into each other unreal. `turnPlanet` moves all of it and stands still with reduced motion. Relief is lit from the slope of the
small features only, because large ones read from the texture come in steps. The sky is a dim band of gas in the station's haze colour, with stars
crowding towards it. There is no sun disc, lightning or night side: the camera never looks up to the sun or down past the day side, so they would
never be seen. Measure the frame rate before and after a change here; the planet covers most of the screen all day.

## Worktree ships and commits

- A box on a ship is one commit that is not in master: orange exists only on this Mac, the station's colour is on GitHub too.
  Loose red pieces in front and a red beacon are uncommitted files. A lit window means something uses the worktree. Length is disk size.
- Labels lead with a title of a few words on what the work is about. Haiku writes them twelve at a time (`name_trees`, kept in
  `trees-titles.json`), again only when the branch changes or its commit count doubles. The branch name shows until then.
- On a push the cargo ship at the dock itself flies out (`freight` in `live.js`), never a copy of it. The dock is empty for a while, then the next ship
  brings what is still not pushed. A drone with a crate for it waits above the hatch until it has landed.
- A real new commit makes its agent fetch a crate and load it: on the worktree's ship, or on the cargo ship for a main folder.
  `trees.pulse` finds commits from the size of each worktree's `logs/HEAD`, one stat each per poll. `made_by` names the agent; with no
  match after six seconds the tug parked at the workshop carries it. The slow scan (disk size, what uses a folder) still runs at most every ten minutes.

## Flight

- Ships have weight (`glide` in `live.js`): they pick up speed, carry it through a turn and ease in. A ship with engines at the back turns
  to face its way before it pushes. The rotor drone goes any way and tips the way it speeds up; winged ships bank into a turn (`sail`).
- Each engine has a thin blue-white flame as long as the thrust at that moment (`jets`, `throttle`): none when parked, a short one while
  working. The rotor drone's four fans blow down. One mesh per ship, so a new hull needs its nozzles in `NOZ`, all at the same depth.
- A ship that has stopped floats around its place (`drift`), further out at an object than on a deck. Only what is drawn moves: `d.pos` is the place it holds.
  Ships that are plugged in or handling a crate, and all ships with reduced motion, keep still.
- A ship is level again before it plugs in or sets a crate down (`upright`). The system's reduced motion setting keeps ships level.

## Dock crew

The one thing on screen that stands for nothing, at the user's request. A closed worktree leaves its berth empty, and the user likes that: ships
must never snap into order by themselves. After a while the crew comes out of the shed and moves ships up from the far end into the gaps, unsafe work
first. They are rust-coloured with a blinking amber lamp and no label or status plate, so nobody takes them for agents. They leave alone any
ship whose panel is open, that an agent is working on, or that is waiting for a crate. Berths are kept in the browser, so gaps survive a reload.

## Visits

A working drone flies to the object its latest tool call names (`aim_at` in `server.py`, `place` and `visit` in `live.js`):
a worktree, another agent, the backtest towers or results, the cargo ship, or a finished video. The blue cone is reading,
the orange spark is writing, the thin white line with pulses going down it is running something, also while the agent only waits for it. It is plain text matching on data already loaded:
keep it that way, with no extra file reads and no model calls. If nothing is named, the drone goes to its work deck.

## Design rules from the user

- The look is IXION, Factorio and EVE Online. Believable scale, never cartoonish. One station per planet, with warps between them.
- Everything visible stands for something real, such as a container for a backtest or a cargo ship for a code push. No decoration.
- Nothing cheats: objects keep their real size (never grow to stay visible), and do not pop in, vanish or swap places in view.
  A crate is one size everywhere, is set down in the exact slot it stays in, and something always carries it.
- Stations are business projects, not repos. ict-scanner, ict-strategies and backtest-engine are one. hl-frontend is a
  personal tool and is not in the game; only the market-watching agents started there are.
- Its main job is to show what is idle or unfinished and make it easy to act on.
- Talk to agents in free text. No buttons that send canned messages. A brief may be prefilled if it can be edited first.
- Agents the game starts always get `--dangerously-skip-permissions`. Do not ask or add a checkbox.
- Clicking an object zooms in and opens its panel. Closing the panel zooms back out.
- Things leave with an animation instead of vanishing. Ending an agent is called Deorbit.
- An agent gets its own role only for a fresh opinion, parallel work, or to keep clutter from the lead.

## Safety rules

- Bind to 127.0.0.1 only. Every request checks the Host and, over Tailscale, the device. Every POST also checks the Origin and the `X-Station` header. Keep the strict CSP.
- Look an agent up in herdr again right before acting on it, so a reused pane never gets another agent's message.
- A pane's session comes from the Claude process running in it (`in_pane`), not from herdr's `agent_session`: an agent that runs
  `claude --resume <another session> -p` overwrites that, which once showed one agent as two and got the real one deorbited.
- A message to an agent that is closed in herdr reopens it there with `--resume`. Never do that while another process has the session open.
- Closing a worktree keeps its branch, moves files git does not have to `kept/`, and refuses if anything uses the folder.
  Check again on the server at the moment of closing. New rules in `trees.py` need a case in `test_trees.py`.
- Test on throwaway agents and repos that you create and remove. Never message, end or close the user's own.
