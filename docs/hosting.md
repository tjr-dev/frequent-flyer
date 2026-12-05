# Hosting a sniper for your friends

Most people should just [download the app](../README.md#get-started) and run it on their own computer. Host a server only if you want one shared, always-on sniper for a group.

One small always-on process serves the web app and runs everyone's daily checks. It needs about 100 MB of RAM and a few MB of disk.

## Where to run it

Anything that stays on and keeps its files:
- a home server, NAS or Raspberry Pi (64-bit);
- a small cloud server (any provider; the cheapest size is plenty);
- a container platform with a **persistent volume** that keeps the process running.

Free tiers that put the app to sleep when nobody visits won't work: the daily checks happen in the background.

## With Docker (recommended)

```bash
git clone https://github.com/tjr-dev/sidequest-sniper.git
cd sidequest-sniper
cp .env.example .env
```

Edit `.env`:
- `SNIPER_INVITE_CODE`: something only your friends know. They need it to sign up.
- `TZ`: your timezone, e.g. `America/Los_Angeles`. Daily checks start after `SNIPER_RUN_HOUR` (default 7) in that zone.

```bash
docker compose up -d
docker compose logs -f      # "Sidequest Sniper on http://0.0.0.0:8000"
```

Visit `http://<server>:8000`, create your own account, and send friends the address and invite code. Point them at the [setup steps](../README.md#2-set-it-up) for the rest.

Update later with `git pull && docker compose up -d --build`.

## HTTPS

Put it behind HTTPS before friends type passwords into it over the internet. With [Caddy](https://caddyserver.com), point a domain at the server, then use this `Caddyfile`:

```
sniper.example.com {
    reverse_proxy localhost:8000
}
```

Then set `SNIPER_SECURE_COOKIES=1` in `.env` and run `docker compose up -d`. A tunnel such as Cloudflare Tunnel or Tailscale Funnel also works if you'd rather not open ports.

Private alternative: run it on your Tailscale network only. Friends join your tailnet, and nothing is exposed publicly.

## Backups

Everything lives in the `sniper-data` volume (`/data` in the container):
- `sniper.db`: accounts, trips, prices.
- `secret.key`: encrypts everyone's SerpApi keys (unless you set `SNIPER_SECRET`).

Back up both. If you lose `secret.key`, everyone has to paste their SerpApi key again; nothing else is affected.

```bash
docker compose cp sniper:/data ./backup-$(date +%F)
```

## Without Docker

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
SNIPER_HOST=0.0.0.0 SNIPER_INVITE_CODE=... python -m sniper
```

Keep it running with systemd, launchd, pm2 or similar. `python -m sniper run-now` runs today's checks for everyone once and exits. Use it with `SNIPER_SCHEDULER=0` if you'd rather trigger checks from cron.

## What the host can see

The host owns the database, so they could read trips and, with the secret, decrypt SerpApi keys. That's inherent to running searches on someone's behalf. Host only for people who trust you, and tell them so.
