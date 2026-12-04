import {mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';

export async function openDatabase() {
  if (process.env.MONGODB_URI) {
    const {openMongoStore} = await import('./mongo-store.mjs');
    return openMongoStore(process.env.MONGODB_URI,process.env.MONGODB_DB || 'hera');
  }
  if (process.env.VERCEL) throw Error('Configure MONGODB_URI before deploying HERa.');
  const {DatabaseSync} = await import('node:sqlite');
  const {sqliteStore} = await import('./sqlite-store.mjs');
  const filename = process.env.HERA_DB || new URL('./data/diary.sqlite',import.meta.url);
  if (filename !== ':memory:') await mkdir(typeof filename==='string' ? dirname(filename) : new URL('./data/',import.meta.url),{recursive:true});
  const local = new DatabaseSync(filename);
  local.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
  return sqliteStore(local);
}
