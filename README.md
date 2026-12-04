# HERa

For Vercel deployment, see [VERCEL.md](VERCEL.md). The repository now supports remote SQL storage and a serverless API alongside the local SQLite workflow.

For the current account-based release and public hosting steps, see [DEPLOY.md](DEPLOY.md). That guide supersedes the earlier demo notes below.

HERa turns daily period and symptom logs into patterns you can review and a summary you can bring to an appointment.

## Run in VS Code

1. Extract the ZIP. Open the extracted **HERa-Fresh** folder in VS Code. It contains `package.json` and `server.mjs`.
2. Open **Terminal → New Terminal**. Run `node server.mjs` using Node.js 22.13 or newer. On the original Windows laptop you can run ` .\Start-HERa.cmd` if Node is missing from PATH.
3. Keep the terminal open. When it says **HERa is ready**, open **http://127.0.0.1:8090** in Chrome or Edge.

If the old HERa server is already using port 8090, stop it with Ctrl+C in its terminal. Alternatively, run `$env:PORT=8091` followed by `node server.mjs`, and open **http://127.0.0.1:8091**.

## Demo flow

Open Today and select **Low energy**. The palette and card layout change. Click **Log today**, enter pain and flow, then open **Sleep, daily impact and notes** and check **Missed school/work**. Save the day and open **Visit Prep**. Review the summary and select **Print / Save as PDF**. Use **Why this range?** on Today to see which intervals drive the estimate. **Focused** brings the pain chart onto Today.

The sample diary starts with four period starts and is editable for the current page session. Choose **Open my diary** for an empty single-user diary with persistent SQLite storage. Settings includes symptom-only mode, a saved check-in time, JSON export and deletion. The check-in time does not send notifications.

## Code and scope

- `web/index.html`, `web/style.css` and `web/app.js` are the responsive web frontend.
- `server.mjs` serves the frontend and JSON API. Node's built-in SQLite stores personal entries and preferences in `data/diary.sqlite`. Node creates the file at first launch.
- `cycle.mjs` calculates an approximate range. It withholds the range for insufficient history, outlying intervals or a range that has passed. This is an educational estimate, not a diagnosis or fertility tool.
- `node --test` checks estimator behavior.

This first demo uses vanilla JavaScript, Node and SQLite instead of the proposed Next.js/Prisma stack, so it needs no dependency installation. Personal data is stored locally without multi-user login. The server binds to loopback. Use sample data for presentations.

The broader roadmap includes accounts, notifications, cycle exclusions, pregnancy and perimenopause diaries, native and wearable integrations, partner sharing, clinician access and educational Q&A.
