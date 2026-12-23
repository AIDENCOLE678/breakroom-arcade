# How levels, XP and coins work

Every number here lives in `games/corner-pocket/shared/economy.js`. Change it there and the game, the server and the in-game help all follow. Tables below are for reference.

## Levels 1 to 100
XP needed to go from level *n* to *n+1*: `100 + 40 x (n-1) + 2.2 x (n-1)^2`, rounded to 5.

| Level | XP for the next level | Total XP to get here | Title |
|---|---|---|---|
| 1 | 100 | 0 | Rookie |
| 2 | 140 | 100 | Rookie |
| 3 | 190 | 240 | Rookie |
| 5 | 295 | 670 | Rookie |
| 10 | 640 | 2,790 | Trainee |
| 15 | 1,090 | 6,840 | Regular |
| 20 | 1,655 | 13.3K | Chalk Hand |
| 30 | 3,110 | 36.1K | Angle Finder |
| 40 | 5,005 | 75.3K | Breaker |
| 50 | 7,340 | 135K | Shot Caller |
| 60 | 10.1K | 221K | Closer |
| 70 | 13.3K | 336K | Hall Champion |
| 80 | 16.9K | 485K | Felt Baron |
| 90 | 21K | 673K | Icon |
| 99 | 25.1K | 879K | Living Legend |
| 100 | top level | 904K | Corner Office |

In simulation level 100 takes roughly 2,200 matches at a 60% win rate and 3,500 at 40%.

Each level pays coins (`100 x level + one seat at your best unlocked table`) and gems (2, or 10 every 5th level, or 25 every 10th). Every 5th level adds a Brass crate, every 10th an Onyx crate.

## XP goes up and down
Each table has a base XP value. Everything else is a share of it.

| What happened | XP |
|---|---|
| Win | +100% of the table's base |
| First win of the day | another +100% |
| Win streak | +10% per win in a row after the first, up to +50% |
| Beating a higher-rated player | up to +25% |
| Lose, below level 5 | +30% (learner's bonus) |
| Lose, level 5 and up | -20% |
| Leave or forfeit | -50%, and no skill bonuses |
| Each ball potted | +3, up to 45 |
| Bank shot or combo | +10 each, up to 60 |
| Run of 3 or more | +5 per ball, up to 60 |
| Ball potted on the break | +5 each, up to 25 |

If the other player leaves before four shots have been played, you take the pot but earn no XP, crate, rating or league points.

**You can lose XP but never a level.** XP stops falling at the start of the level you are on.

## Rating
Everyone starts at 1,000. It is an Elo rating: beating a stronger player gains more, losing to a weaker one costs more. Matchmaking pairs similar ratings. New players move faster for their first 30 matches. It has nothing to do with coins.

## Coin tables
The stake is per person and the winner takes both.

| Table | Seat | Prize | Opens at level | Base XP | Shot clock |
|---|---|---|---|---|---|
| The Break Room | 25 | 50 | 1 | 50 | 40s |
| Vending Alley | 50 | 100 | 1 | 65 | 40s |
| The Mail Room | 100 | 200 | 2 | 80 | 40s |
| Loading Bay | 150 | 300 | 3 | 100 | 40s |
| Night Canteen | 500 | 1,000 | 5 | 120 | 40s |
| The Print Works | 1,000 | 2,000 | 7 | 145 | 40s |
| Rooftop Garden | 5,000 | 10,000 | 10 | 165 | 35s |
| Server Vault | 10,000 | 20,000 | 14 | 190 | 35s |
| Sky Lobby | 25,000 | 50,000 | 18 | 220 | 35s |
| Harbour Office | 50,000 | 100,000 | 22 | 250 | 35s |
| The Glasshouse | 100,000 | 200,000 | 27 | 280 | 35s |
| The Old Exchange | 250,000 | 500,000 | 32 | 315 | 35s |
| Velvet Lounge | 500,000 | 1,000,000 | 37 | 350 | 35s |
| Marble Atrium | 1,000,000 | 2,000,000 | 42 | 385 | 35s |
| The Clocktower | 5,000,000 | 10,000,000 | 48 | 420 | 30s |
| Alpine Retreat | 10,000,000 | 20,000,000 | 54 | 465 | 30s |
| Desert Observatory | 50,000,000 | 100,000,000 | 60 | 505 | 30s |
| Undersea Suite | 100,000,000 | 200,000,000 | 67 | 550 | 30s |
| Cloud Boardroom | 500,000,000 | 1,000,000,000 | 74 | 595 | 30s |
| Aurora Station | 1,000,000,000 | 2,000,000,000 | 82 | 640 | 30s |
| Lunar Headquarters | 2,500,000,000 | 5,000,000,000 | 88 | 690 | 30s |
| The Corner Office | 5,000,000,000 | 10,000,000,000 | 94 | 740 | 30s |

## Coins and gems for free
* **Daily punch card**: seven days, bigger each day, resets if you miss one.
* **Wheel**: one free spin a day, then 5 gems. Chances: Coins 26%, Coins 22%, 2 gems 14%, Coins 14%, Wood crate 10%, Coins 7%, 10 gems 5%, Jackpot 2%.
* **Tip jar**: every 4 hours. If you drop below 25 coins the house gives you 100 every 30 minutes, so nobody is ever stuck.
* **Three missions a day**, **achievements**, a **monthly season track** of 30 tiers (300 XP each) and **crates** won in matches (Wood 28%, Brass 10%, Onyx 2% per win, slightly better at higher tables).

Coins and gems are only ever earned. There is no real money in the game.

## Weekly league
Wins earn league points (10 at the first table, up to 52 at the top); a loss earns 2, leaving earns none. Every Monday:

| League | Move up at | Drop below | Weekly pay |
|---|---|---|---|
| Chalk | 60 points | - | 1 gems and coins |
| Maple | 140 points | 20 | 3 gems and coins |
| Brass | 260 points | 50 | 5 gems and coins |
| Slate | 420 points | 100 | 8 gems and coins |
| Onyx | 700 points | 180 | 12 gems and coins |
| Diamond | top league | 300 | 20 gems and coins |

## Cues
Four stats from 0 to 10. A cue can be upgraded four times with coins.

* **Power**: top shot speed, from 88% to 112% of standard.
* **Aim**: how long the guide lines are.
* **Spin**: how much spin the cue puts on the ball.
* **Time**: extra seconds on the shot clock.
