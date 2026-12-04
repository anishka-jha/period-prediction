# Deploy HERa with MongoDB Atlas

The frontend builds to `public/`. Requests to `/api/*` run through `api/index.mjs`. The shared backend uses MongoDB Atlas when `MONGODB_URI` is configured. The local SQLite workflow remains available when that variable is absent outside Vercel.

## Vercel configuration

Import the `anishka-jha/period-prediction` GitHub repository as an Other project. The Node version, build command and output folder are in `package.json` and `vercel.json`.

Configure these server-only environment variables directly in Vercel. Keep the Atlas URI out of Git, screenshots and chat.

| Variable | Value |
|---|---|
| `MONGODB_URI` | Your actual Atlas application connection string, with the database user's credentials |
| `MONGODB_DB` | `hera` or a dedicated database name you choose |
| `APP_ORIGIN` | The exact HTTPS production origin, e.g. `https://hera-period-prediction.vercel.app` |

Use a database user with read/write and index-creation access to the dedicated database. Atlas Network Access must permit connections from the deployment. Use the Atlas connection guidance for your chosen Vercel egress configuration. Existing local data is not uploaded automatically. You can export and import your own diary through the app after signing in.

After setting the variables, redeploy the main branch. Test registration, login, saving after refresh, import/export, report printing, logout and deletion at the actual public URL.

## Database behavior

MongoDB has `users`, `sessions`, `diary`, `preferences` and `login_attempts` collections. Unique indexes enforce email uniqueness and one entry per account/date. Expiry checks and TTL indexes clean up session and login-limit records. The application reuses a small connection pool in each warm Vercel process.

Diary mutations lock the account document within a transaction. Imports commit atomically. Account deletion removes diary, preferences and sessions in the same transaction. The Atlas deployment must support multi-document transactions. Standard Atlas replica-set clusters support that workflow.

The local test suite uses a real temporary SQLite database. MongoDB syntax and driver import are checked locally. Atlas queries and transaction behavior still require a live check after the URI and network access are configured.
