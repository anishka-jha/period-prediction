import {createHash, randomBytes, randomUUID, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const deriveKey = promisify(scrypt);

const lifetime = 7 * 86400000;
const digest = token => createHash('sha256').update(token).digest('hex');

export async function accounts(db, secure=false) {
  const tokenFor = req => req.headers.cookie?.match(/(?:^|;\s*)hera_sid=([a-f0-9]{64})(?:;|$)/)?.[1];
  const cookie = (token,age) => 'hera_sid='+token+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'');
  return {
    async identify(req) {
      const token = tokenFor(req);
      return token ? await db.findSession(digest(token),Date.now()) : null;
    },
    async authenticate(input, register, req, res) {
      const now = Date.now();
      const window = Math.floor(now/60000);
      // Counts live in the database so separate Vercel instances share the limit.
      const address = (process.env.VERCEL ? req.headers['x-forwarded-for']?.split(',')[0] : req.socket?.remoteAddress) || 'local';
      if ((await db.incrementAttempts(digest(address),window))>15) return {status:429,error:'Too many attempts. Try again in a minute.'};
      const email = typeof input?.email==='string' ? input.email.trim().toLowerCase() : '';
      const password = input?.password;
      if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password!=='string' || password.length<12 || password.length>128)
        return {status:400,error:'Use a valid email and a password of 12–128 characters.'};
      let user = await db.findUser(email);
      if (register) {
        if (user) return {status:409,error:'This account already exists. Sign in instead.'};
        const salt = randomBytes(16).toString('hex');
        const hash = (await deriveKey(password,salt,64)).toString('hex');
        user = {id:randomUUID(),email,salt,hash};
        try {await db.createUser(user);}
        catch (error) {
          if (error.code===11000 || String(error.code).includes('CONSTRAINT')) return {status:409,error:'This account already exists. Sign in instead.'};
          throw error;
        }
      } else {
        const key = await deriveKey(password,user?.salt || '0'.repeat(32),64);
        const expected = Buffer.from(user?.hash || '0'.repeat(128),'hex');
        if (!timingSafeEqual(key,expected) || !user) return {status:401,error:'Email or password is incorrect.'};
      }
      await db.recordActivity(user.id,'logins',new Date().toISOString().slice(0,10));
      const prior = tokenFor(req);
      if (prior) await db.revokeSession(digest(prior));
      const token = randomBytes(32).toString('hex');
      await db.saveSession(digest(token),user.id,now+lifetime);
      res.setHeader('Set-Cookie',cookie(token,lifetime/1000));
      return {status:200,user:{email:user.email}};
    },
    async logout(req,res) {
      const token=tokenFor(req);
      if(token) await db.revokeSession(digest(token));
      res.setHeader('Set-Cookie',cookie('',0));
    }
  };
}
