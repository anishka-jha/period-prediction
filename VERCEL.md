# GitHub and Vercel deployment

The frontend builds to `public/`. Vercel routes `/api/*` to `api/index.mjs`, which reuses the same authenticated request handler as local development. Serverless requests use remote SQL storage. Local diary files are excluded from Git and are not uploaded.

1. Push this folder to a dedicated GitHub repository.
2. Create a remote libSQL/Turso database and configure `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` directly in Vercel's server-only environment settings. Do not put the token in source files or send it through chat.
3. Import the repository in Vercel as an Other project. Node 24 and the build command are configured in `package.json` and `vercel.json`.
4. Set `APP_ORIGIN` to the exact production HTTPS origin, for example `https://hera-yourname.vercel.app`, and redeploy. The default Vercel production hostname is also supported through Vercel's system environment variables.
5. Verify signup, diary save/read, import, logout, account isolation and deletion on the actual deployed site before sharing the URL.

Existing tests and the static build pass locally. The remote database connection and actual Vercel deployment still need verification. `npm install` installs the remote database client for hosted use. `node server.mjs` continues to use built-in SQLite locally when the Turso variables are absent.

Login limits are stored in the database and apply across function instances. Passwords use asynchronous scrypt. Imports and account deletion use transactions. Browser sessions use HttpOnly, SameSite cookies, with Secure enabled in Vercel.
