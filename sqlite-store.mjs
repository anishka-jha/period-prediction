// Preserve existing local SQLite diaries while using the same domain operations as MongoDB.
export function sqliteStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expiry INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (key TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(key,window));
    CREATE TABLE IF NOT EXISTS activity (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, day TEXT NOT NULL, opens INTEGER NOT NULL DEFAULT 0, logins INTEGER NOT NULL DEFAULT 0, entries INTEGER NOT NULL DEFAULT 0, reports INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id,day));
    CREATE TABLE IF NOT EXISTS diary (user_id TEXT REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, entry TEXT NOT NULL, PRIMARY KEY(user_id,date));
    CREATE TABLE IF NOT EXISTS preferences (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, value TEXT NOT NULL);
  `);
  try { db.exec("ALTER TABLE users ADD COLUMN created_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z'"); } catch (error) { if (!String(error.message).includes('duplicate column')) throw error; }
  const findUser = db.prepare('SELECT * FROM users WHERE email=?');
  const createUser = db.prepare('INSERT INTO users (id,email,salt,hash) VALUES (?,?,?,?)');
  const findSession = db.prepare('SELECT users.id,users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE digest=? AND expiry>?');
  const saveSession = db.prepare('INSERT INTO sessions VALUES (?,?,?)');
  const revokeSession = db.prepare('DELETE FROM sessions WHERE digest=?');
  const cleanSessions = db.prepare('DELETE FROM sessions WHERE expiry<=?');
  const throttle = db.prepare('INSERT INTO login_attempts VALUES (?,?,1) ON CONFLICT(key,window) DO UPDATE SET count=count+1 RETURNING count');
  const cleanAttempts = db.prepare('DELETE FROM login_attempts WHERE window<?');
  const list = db.prepare('SELECT entry FROM diary WHERE user_id=? ORDER BY date');
  const save = db.prepare('INSERT INTO diary VALUES (?,?,?) ON CONFLICT(user_id,date) DO UPDATE SET entry=excluded.entry');
  const remove = db.prepare('DELETE FROM diary WHERE user_id=? AND date=?');
  const clear = db.prepare('DELETE FROM diary WHERE user_id=?');
  const preferences = db.prepare('SELECT value FROM preferences WHERE user_id=?');
  const savePreferences = db.prepare('INSERT INTO preferences VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET value=excluded.value');
  const record = db.prepare('INSERT INTO activity (user_id,day,opens,logins,entries,reports) VALUES (?,?,?, ?,?,?) ON CONFLICT(user_id,day) DO UPDATE SET opens=opens+excluded.opens,logins=logins+excluded.logins,entries=entries+excluded.entries,reports=reports+excluded.reports');
  const importEntries = (userId,entries) => {
    // No await inside this transaction, so concurrent local requests cannot interleave writes.
    db.exec('BEGIN');
    try {
      for (const entry of entries) save.run(userId,entry.date,JSON.stringify(entry));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  return {
    findUser:email => findUser.get(email),
    createUser:user => createUser.run(user.id,user.email,user.salt,user.hash),
    recordActivity:(userId,kind,day) => record.run(userId,day,kind==='opens'?1:0,kind==='logins'?1:0,kind==='entries'?1:0,kind==='reports'?1:0),
    founderStats:since => {
      const totals=db.prepare('SELECT COUNT(DISTINCT user_id) activeUsers,COALESCE(SUM(opens),0) opens,COALESCE(SUM(logins),0) logins,COALESCE(SUM(entries),0) entries,COALESCE(SUM(reports),0) reports FROM activity WHERE day>=?').get(since);
      return {...totals,signups:db.prepare('SELECT COUNT(*) count FROM users WHERE created_at>=?').get(since+'T00:00:00.000Z').count};
    },
    findSession:(tokenHash,now) => findSession.get(tokenHash,now),
    saveSession:(tokenHash,userId,expiry) => {
      cleanSessions.run(Date.now());
      saveSession.run(tokenHash,userId,expiry);
    },
    revokeSession:tokenHash => revokeSession.run(tokenHash),
    incrementAttempts:(key,window) => {
      cleanAttempts.run(window-1);
      return throttle.get(key,window).count;
    },
    listEntries:userId => list.all(userId).map(row=>JSON.parse(row.entry)),
    saveEntry:(userId,entry) => save.run(userId,entry.date,JSON.stringify(entry)),
    importEntries,
    deleteEntry:(userId,date) => remove.run(userId,date),
    clearEntries:userId => clear.run(userId),
    getSettings:userId => JSON.parse(preferences.get(userId)?.value || '{}'),
    saveSettings:(userId,value) => savePreferences.run(userId,JSON.stringify(value)),
    deleteAccount:userId => db.prepare('DELETE FROM users WHERE id=?').run(userId),
    close:() => db.close()
  };
}
