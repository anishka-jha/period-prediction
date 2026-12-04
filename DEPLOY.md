# HERa launch setup

## Local

Extract the ZIP, open HERa-Fresh in VS Code, and run `node server.mjs` with Node.js 22.13 or newer. Open http://127.0.0.1:8090 and keep the terminal open. No package installation is needed. On the original Windows laptop, `.\Start-HERa.cmd` also works if the bundled Node runtime is still installed.

Use **Open my diary** to create an account. Sample entries stay separate. To move diary entries from the earlier release, export JSON from that release and import it after signing in. Import replaces matching dates after validating the entire file.

## Public website

Use a server with Docker Compose, a domain pointing to it, and inbound ports 80 and 443. Copy `.env.example` to `.env` and set `HERA_DOMAIN` to your actual hostname, without a scheme.

```sh
docker compose up -d --build
docker compose ps
```

Open the HTTPS domain. Caddy handles TLS and the app stores data in the named `diary` volume. Preserve the volume across upgrades and back it up using a consistent SQLite backup. Do not run `docker compose down -v` on a live installation because it removes the database volume.

Before sharing the URL, use synthetic entries to check registration, saving after restart, account isolation, report printing and deletion on the deployed site. Docker, DNS and live HTTPS were not verified in the authoring environment.

## Release scope

This build has accounts, private diaries, mood-responsive views, calendar, cycle estimates with exclusions, tags, charts, visit reports, JSON import/export, five diary modes and reminders while the site is open. Pregnancy and conception modes are diaries. Earlier demo data is not automatically moved into an account.

Wearable and native integrations, background push, partner and clinician sharing, AI Q&A, email verification and password recovery are pending. Review privacy and operations before collecting real health data. The hosted configuration is single-server Node and SQLite.
