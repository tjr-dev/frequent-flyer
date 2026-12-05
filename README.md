# Sidequest Sniper

**Cheap flights for the weekends you're actually free.**

Tell it where you'd go, which weekends work, and what a good price looks like. Every morning it checks Google Flights for you and sends a push to your phone when a fare is worth grabbing.

- **Your hub, your places.** Set your home airports (e.g. `LAX,BUR,LGB,SNA`), then add trips. Make them flexible ("Mexico City, any free weekend, 3+ nights") or dated ("Oahu, Mar 3 → Mar 7").
- **Your calendar.** Pick your usual leave and return days, star the weekends you're eyeing, block the ones you can't do, and add days off. A Monday off means coming back Monday.
- **Smart about a small quota.** SerpApi's free plan is 250 searches a month. The sniper spreads them evenly until your plan renews and spends them where they matter: must-go trips, starred weekends, and routes whose prices swing.
- **Sensible fares.** Cheap airlines are fine; silly itineraries aren't. You choose the max stops and layover length, and overnight layovers are always skipped. Got airline status? Name your airline and it's picked when it's close to the cheapest.
- **Phone alerts** through [ntfy](https://ntfy.sh): free, no account. One alert per trip and dates, then another only if the price drops a further $15.
- **Multi-user.** One person hosts it and friends sign up with an invite code. Everyone uses their own SerpApi key, which is stored encrypted.

---

## Joining a friend's sniper

You need three things: the sniper's web address and invite code (ask whoever hosts it), a free SerpApi key, and the ntfy app.

1. **Get a SerpApi key** (2 minutes). See **[docs/serpapi.md](docs/serpapi.md)**.
2. **Install ntfy** on your phone. See **[docs/notifications.md](docs/notifications.md)**.
3. **Create your account** at the sniper's address with the invite code.
4. **Settings**
   - *Home airports*: the airports you fly out of, comma-separated.
   - *SerpApi key*: paste it and hit **Save & check**. You'll see your searches left and renewal date.
   - *Phone alerts*: subscribe to the topic shown, in the ntfy app, then hit **Send test**.
   - *Fare preferences*: stops, layovers, preferred airline.
5. **Calendar**: set when you usually leave and come back, and your free date range. Tap weekends to ★ star them (checked most) or mark them off. Add holidays.
6. **Trips**: add places. Set **How much do you want it?** (Must go, Keen, If cheap, Paused) and a **target price**. If you leave the target empty, you're alerted when Google says the price is low.

The board then fills in after the next daily check, or right away if you hit **Check now**.

## How it picks what to search

Each trip + dates gets a check interval:

| | Must go | Keen | If cheap |
|---|---|---|---|
| Days between checks | ~2 | ~4 | ~10 |

- A flexible trip shares that rate across all its weekends, so a trip with eight possible weekends isn't checked eight times as often.
- Starred weekends are checked about 2.5× as often (others a bit less, once you've starred any).
- Volatile prices are checked more often and steady ones less. "Volatile" means a swing of 15% or more over recent checks, or a wide "usual" range from Google.
- Weekends you've blocked, and weekends already taken by a dated must-go trip, are skipped for flexible trips.
- Each day's budget is `(searches left − reserve) ÷ days until your plan renews`, capped at a daily max. The most overdue checks go first, and nothing is checked twice in a day.
- If Google returns nothing for your whole group of hub airports (it happens for some routes), the sniper retries from the first one.

## Hosting it for your friends

Docker is the easy way. Any machine that stays on works: a home server, a Raspberry Pi, or a small cloud server.

```bash
git clone https://github.com/tjr-dev/sidequest-sniper.git
cd sidequest-sniper
cp .env.example .env        # set SNIPER_INVITE_CODE and TZ
docker compose up -d
```

Open `http://<that machine>:8000`. Everything lives in the `sniper-data` volume. See **[docs/hosting.md](docs/hosting.md)** for HTTPS, backups and settings.

### Without Docker

Python 3.10+:

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m sniper            # http://127.0.0.1:8000
```

Checks only run while it's running. For a laptop, `python -m sniper run-now` does one day's checks and exits, so you can put it in cron.

## Settings (environment variables)

| Variable | Default | |
|---|---|---|
| `SNIPER_INVITE_CODE` | *(empty)* | Needed to sign up. Empty means anyone who can reach the site can sign up. |
| `SNIPER_SECRET` | auto | Encrypts stored SerpApi keys. Auto-generated into the data folder if empty. |
| `SNIPER_RUN_HOUR` | `7` | Daily checks start after this hour (server time, see `TZ`). |
| `TZ` | system | e.g. `America/Los_Angeles` |
| `SNIPER_SECURE_COOKIES` | `0` | Set to `1` behind HTTPS. |
| `SNIPER_DATA` | `./data` | Where the SQLite database lives (`/data` in Docker). |
| `SNIPER_HOST` / `PORT` | `127.0.0.1` / `8000` | Listen address (`0.0.0.0` in Docker). |
| `SNIPER_SCHEDULER` | `1` | `0` turns off the built-in daily scheduler. |

## Privacy and security

- Passwords are hashed with scrypt. Sessions are random tokens in an HttpOnly cookie, and API writes need a custom header, so other sites can't make requests as you.
- SerpApi keys are encrypted at rest with `SNIPER_SECRET`. The host can still decrypt them (the app has to, to search), so only join a sniper run by someone you trust, and only host for people who trust you.
- Your ntfy topic works like a password: anyone who knows it can read your alerts. Keep it random, and use **New** in Settings to rotate it.
- Delete your account in Settings and your trips, price history and key go with it.

## Development

```bash
pip install -r requirements.txt -r requirements-dev.txt
python -m unittest discover -s tests -t .
```

The tests never touch the network. The code is laid out like this:
- `sniper/planner.py`: dates and scheduling
- `sniper/flights.py`: SerpApi and picking the fare
- `sniper/runner.py`: daily runs and the scheduler
- `sniper/app.py`: the API
- `sniper/static/`: the GUI (plain JS, no build step)

Not affiliated with Google, SerpApi or ntfy. Fares change constantly, so always confirm on the airline's site before you book.

MIT licensed.
