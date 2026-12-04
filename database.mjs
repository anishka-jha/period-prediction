import {mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';

// Local SQLite remains available. Hosted requests use a remote SQL database.
export async function openDatabase() {
  if (process.env.TURSO_DATABASE_URL) {
    if (!process.env.TURSO_AUTH_TOKEN) throw Error('TURSO_AUTH_TOKEN is required.');
    const {createClient} = await import('@libsql/client/web');
    const client = createClient({url:process.env.TURSO_DATABASE_URL,authToken:process.env.TURSO_AUTH_TOKEN});
    return {
      exec:sql => client.executeMultiple(sql),
      prepare(sql) {
        const execute = args => client.execute({sql,args});
        return {
          get:async (...args) => (await execute(args)).rows[0],
          all:async (...args) => (await execute(args)).rows,
          run:async (...args) => execute(args)
        };
      },
      batch:statements => statements.length ? client.batch(statements,'write') : Promise.resolve(),
      close:() => client.close()
    };
  }
  if (process.env.VERCEL) throw Error('Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN before deploying.');
  const {DatabaseSync} = await import('node:sqlite');
  const filename = process.env.HERA_DB || new URL('./data/diary.sqlite',import.meta.url);
  if (filename !== ':memory:') await mkdir(typeof filename==='string' ? dirname(filename) : new URL('./data/',import.meta.url),{recursive:true});
  const local = new DatabaseSync(filename);
  local.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
  return {
    exec:sql => local.exec(sql),
    prepare:sql => local.prepare(sql),
    batch(statements) {
      // Synchronous transactions finish before another local request can enter them.
      local.exec('BEGIN');
      try {
        for (const statement of statements) local.prepare(statement.sql).run(...statement.args);
        local.exec('COMMIT');
      } catch (error) {
        local.exec('ROLLBACK');
        throw error;
      }
    },
    close:() => local.close()
  };
}
