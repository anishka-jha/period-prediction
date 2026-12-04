// Preserve existing local SQLite diaries while using the same domain operations as MongoDB.
export function sqliteStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expiry INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (key TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(key,window));
    CREATE TABLE IF NOT EXISTS diary (user_id TEXT REFERENCES users(id) ON DELETE CASCADE, date TEXT NOT NULL, entry TEXT NOT NULL, PRIMARY KEY(user_id,date));
    CREATE TABLE IF NOT EXISTS preferences (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, value TEXT NOT NULL);
  `);
  const findUser = db.prepare('SELECT * FROM users WHERE email=?');
  const createUser = db.prepare('INSERT INTO users VALUES (?,?,?,?)');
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
