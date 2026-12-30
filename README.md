# HERa Bloom

HERa Bloom is an educational women’s health journal. It gives people a personal space for period, symptom, PCOS-support, pregnancy, postpartum and perimenopause notes, and prepares a summary they can choose to review at an appointment.

## Open in VS Code and run locally

Open this folder, then use Terminal → New Terminal and run:

```powershell
node server.mjs
```

Use Node.js 24. Keep the terminal open and visit http://127.0.0.1:8090 after the ready message. On the original Windows laptop, `Start-HERa.cmd` also attempts to use Codex's bundled Node. The local SQLite workflow needs no package download.

Choose **Open my diary** to create an account. Sample entries stay separate. Personal entries and sessions persist in `data/diary.sqlite`. Keep the data folder private. If port 8090 is busy, stop the older HERa terminal first.

## GitHub and Vercel

Source repository: https://github.com/anishka-jha/period-prediction

The hosted backend now supports MongoDB Atlas. Follow [VERCEL.md](VERCEL.md) to configure the Atlas URI and deploy. Install hosted dependencies with `npm ci`. The connection string belongs in Vercel's secret settings, outside source code.

Founder usage totals are available at `/founder`. Configure a private `HERA_FOUNDER_KEY` of at least 24 characters in Vercel before using it. The dashboard counts accounts, opens, sign-ins, diary saves, and report preparation; it never displays diary contents.

## Included features

- Account creation, login, logout and account deletion.
- Calendar with daily flow, period starts, pain, mood, energy, sleep, tags and notes.
- Low energy, Steady and Focused interfaces.
- Approximate next-period range with explanation and interval exclusions.
- Symptom charts and a Visit Prep report with date/field selection and print-to-PDF.
- JSON import/export, daily check-in preferences and reminders while the site is open.
- Period, symptom-only, conception, pregnancy and perimenopause diary modes.
- Source-linked education.

Wearables, background push, native widgets, clinician/partner sharing, AI Q&A and password recovery remain pending. The app does not produce a diagnosis or fertility certainty.

## Code

`web/` contains the frontend. `server.mjs` handles validation and authenticated routes. `accounts.mjs` manages hashed passwords and sessions. `mongo-store.mjs` implements Atlas operations. `sqlite-store.mjs` preserves existing local diaries. `cycle.mjs` implements the planning heuristic. `api/index.mjs` is the Vercel entry point.

Run `node --test` for local regression checks and `node scripts/build.mjs` to build the static frontend. Live Atlas and Vercel behavior must be checked after deployment.
