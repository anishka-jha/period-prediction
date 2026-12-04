import {createHash, randomBytes, randomUUID, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const deriveKey = promisify(scrypt);

const lifetime = 7 * 86400000;
const digest = token => createHash('sha256').update(token).digest('hex');

export async function accounts(db, secure=false) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expiry INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_attempts (key TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(key,window));
  `);
  const find = db.prepare('SELECT * FROM users WHERE email=?');
  const insert = db.prepare('INSERT INTO users VALUES (?,?,?,?)');
  const session = db.prepare('INSERT INTO sessions VALUES (?,?,?)');
  const lookup = db.prepare('SELECT users.id,users.email FROM sessions JOIN users ON users.id=sessions.user_id WHERE digest=? AND expiry>?');
  const revoke = db.prepare('DELETE FROM sessions WHERE digest=?');
  const clean = db.prepare('DELETE FROM sessions WHERE expiry<=?');
  const tokenFor = req => req.headers.cookie?.match(/(?:^|;\s*)hera_sid=([a-f0-9]{64})(?:;|$)/)?.[1];
  const cookie = (token,age) => 'hera_sid='+token+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
  const throttle = db.prepare('INSERT INTO login_attempts VALUES (?,?,1) ON CONFLICT(key,window) DO UPDATE SET count=count+1 RETURNING count');
  const cleanAttempts = db.prepare('DELETE FROM login_attempts WHERE window<?');
  return {
    async identify(req) {
      const token = tokenFor(req);
      return token ? await lookup.get(digest(token),Date.now()) : null;
    },
    async authenticate(input, register, req, res) {
      const now = Date.now();
      const window = Math.floor(now/60000);
      // Counts live in the database so separate Vercel instances share the limit.
      const address = (process.env.VERCEL ? req.headers['x-forwarded-for']?.split(',')[0] : req.socket?.remoteAddress) || 'local';
      await cleanAttempts.run(window-1);
      if ((await throttle.get(digest(address),window)).count>15) return {status:429,error:'Too many attempts. Try again in a minute.'};
      const email = typeof input?.email==='string' ? input.email.trim().toLowerCase() : '';
      const password = input?.password;
      if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password!=='string' || password.length<12 || password.length>128)
        return {status:400,error:'Use a valid email and a password of 12–128 characters.'};
      let user = await find.get(email);
      if (register) {
        if (user) return {status:409,error:'This account already exists. Sign in instead.'};
        const salt = randomBytes(16).toString('hex');
        const hash = (await deriveKey(password,salt,64)).toString('hex');
        user = {id:randomUUID(),email};
        try {await insert.run(user.id,email,salt,hash);}
        catch (error) {
          if (error.code?.includes('CONSTRAINT')) return {status:409,error:'This account already exists. Sign in instead.'};
          throw error;
        }
      } else {
        const key = await deriveKey(password,user?.salt || '0'.repeat(32),64);
        const expected = Buffer.from(user?.hash || '0'.repeat(128),'hex');
        if (!timingSafeEqual(key,expected) || !user) return {status:401,error:'Email or password is incorrect.'};
      }
      const prior = tokenFor(req);
      if (prior) await revoke.run(digest(prior));
      await clean.run(now);
      const token = randomBytes(32).toString('hex');
      await session.run(digest(token),user.id,now+lifetime);
      res.setHeader('Set-Cookie',cookie(token,lifetime/1000));
      return {status:200,user:{email:user.email}};
    },
    async logout(req,res) {
      const token=tokenFor(req);
      if(token) await revoke.run(digest(token));
      res.setHeader('Set-Cookie',cookie('',0));
    }
  };
}
