import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {openDatabase} from './database.mjs';
import {accounts} from './accounts.mjs';
import {timingSafeEqual} from 'node:crypto';

const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const configuredOrigin = process.env.APP_ORIGIN || (vercelHost ? 'https://'+vercelHost : null);
const origin = configuredOrigin ? new URL(configuredOrigin) : null;
const allowedOrigins = new Set([configuredOrigin,...(process.env.APP_ORIGINS || '').split(',')].map(value=>value?.trim()).filter(Boolean).map(value=>new URL(value).origin));
if (origin && origin.protocol !== 'https:') throw Error('APP_ORIGIN must use HTTPS.');
const db = await openDatabase();
const auth = await accounts(db,!!origin || !!process.env.VERCEL);
const selectFields = ({date,flow,start,pain,mood,energy,sleep,impact,notes,exclude=false,tags=[]}) =>
  ({date,flow,start,pain,mood,energy,sleep,impact,notes,exclude,tags});

export function validDay(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01') return false;
  const parsed = new Date(date);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0,10) === date;
}

function validEntry(entry) {
  if (!entry || !validDay(entry.date)) return false;
  const latest = new Date(Date.now()+86400000).toISOString().slice(0,10);
  const score = (value,max) => value === null || Number.isInteger(value) && value >= 0 && value <= max;
  return entry.date <= latest && ['None','Spotting','Light','Medium','Heavy'].includes(entry.flow)
    && typeof entry.start === 'boolean' && (!entry.start || ['Light','Medium','Heavy'].includes(entry.flow))
    && score(entry.pain,10) && score(entry.mood,5) && entry.mood !== 0 && score(entry.energy,5) && entry.energy !== 0
    && (entry.sleep === null || typeof entry.sleep === 'number' && entry.sleep >= 0 && entry.sleep <= 24)
    && Array.isArray(entry.impact) && entry.impact.length <= 3
    && entry.impact.every(value => ['Missed school/work','Sleep affected','Skipped activities'].includes(value))
    && typeof entry.notes === 'string' && entry.notes.length <= 1000
    && (entry.exclude === undefined || typeof entry.exclude === 'boolean')
    && (entry.tags === undefined || Array.isArray(entry.tags) && entry.tags.length <= 8
      && entry.tags.every(tag => typeof tag==='string' && tag.length>0 && tag.length<=30));
}

async function body(req, limit=16000) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw Error('Send JSON.');
  // Vercel may have parsed the JSON before handing the request to this handler.
  if (req.body !== undefined) {
    const value = typeof req.body==='string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(value)>limit) throw Error('Request too large.');
    return JSON.parse(value);
  }
  let value = '';
  for await (const part of req) {
    value += part;
    if (Buffer.byteLength(value) > limit) throw Error('Request too large.');
  }
  return JSON.parse(value);
}

const assets = {'/':['index.html','text/html'], '/founder':['founder.html','text/html'], '/founder.js':['founder.js','text/javascript'], '/app.js':['app.js','text/javascript'], '/style.css':['style.css','text/css'], '/cycle.mjs':['cycle.mjs','text/javascript']};
const port = Number(process.env.PORT || 8090);
export async function handler(req,res) {
  const json = (value,status=200) => {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(value));
  };
  const host = req.headers.host;
  const url = (req.url || '').split('?')[0];
  const method = req.method;
  if (url==='/health' && method==='GET') return json({ok:true});
  // Hosted requests use a configured HTTPS origin; forwarded headers are not trusted.
  const allowedHost = process.env.VERCEL ? allowedOrigins.has('https://'+host) || host===process.env.VERCEL_URL : origin ? allowedOrigins.has('http://'+host) || allowedOrigins.has('https://'+host) : ['localhost','127.0.0.1'].some(name => host === name+':'+server.address().port);
  if (!allowedHost) return json({error:'Use the configured HERa address.'},403);
  if (url==='/api/founder-stats' && method==='GET') {
    const expected=process.env.HERA_FOUNDER_KEY || '', provided=req.headers['x-founder-key'] || '';
    if (expected.length<24 || provided.length!==expected.length || !timingSafeEqual(Buffer.from(provided),Buffer.from(expected))) return json({error:'Founder access is not configured or the key is incorrect.'},401);
    const days=Math.min(90,Math.max(1,Number(new URL(req.url,'http://local').searchParams.get('days'))||7));
    const since=new Date(Date.now()-days*86400000).toISOString().slice(0,10);
    return json(await db.founderStats(since));
  }
  if (['POST','PUT','DELETE'].includes(method) && !(process.env.VERCEL ? allowedOrigins.has(req.headers.origin) || req.headers.origin==='https://'+process.env.VERCEL_URL : allowedOrigins.has(req.headers.origin) || req.headers.origin===origin?.origin || req.headers.origin==='http://'+host)) return json({error:'Open HERa directly in your browser.'},403);
  try {
    if (method === 'GET' && Object.hasOwn(assets,url)) {
      const [file,type] = assets[url];
      const content = await readFile(new URL(file==='cycle.mjs' ? './cycle.mjs' : './web/'+file,import.meta.url));
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
        'X-Content-Type-Options':'nosniff'});
      return res.end(content);
    }
    if (method==='POST' && ['/api/login','/api/register'].includes(url)) {
      const {status,...data} = await auth.authenticate(await body(req),url==='/api/register',req,res);
      return json(data,status);
    }
    if (url==='/api/logout' && method==='POST') {
      await auth.logout(req,res);
      return json({ok:true});
    }
    const user = await auth.identify(req);
    if (url === '/api/state' && method === 'GET') {
      if (user) await db.recordActivity(user.id,'opens',new Date().toISOString().slice(0,10));
      return json(user ? {user:{email:user.email},entries:await db.listEntries(user.id),settings:await db.getSettings(user.id)} : {user:null,entries:[],settings:{}});
    }
    if (url.startsWith('/api/') && !user) return json({error:'Sign in to access your diary.'},401);
    if (url==='/api/account' && method==='DELETE') {
      await db.deleteAccount(user.id);
      await auth.logout(req,res);
      return json({ok:true});
    }
    if (url==='/api/import' && method==='POST') {
      const {entries}=(await body(req,2000000)) || {};
      if (!Array.isArray(entries) || entries.length>2000 || !entries.every(validEntry)) return json({error:'Choose a HERa JSON export with up to 2,000 valid entries.'},400);
      await db.importEntries(user.id,entries.map(selectFields));
      return json({count:entries.length});
    }
    if (url === '/api/entry' && method === 'PUT') {
      const entry = await body(req);
      if (!validEntry(entry)) return json({error:'Check the date, scores and flow. A period start requires light, medium or heavy flow.'},400);
      await db.saveEntry(user.id,selectFields(entry));
      await db.recordActivity(user.id,'entries',new Date().toISOString().slice(0,10));
      return json({ok:true});
    }
    if (url==='/api/report-opened' && method==='POST') {
      await db.recordActivity(user.id,'reports',new Date().toISOString().slice(0,10));
      return json({ok:true});
    }
    if (url.startsWith('/api/entry/') && method === 'DELETE') {
      const date = url.slice('/api/entry/'.length);
      if (!validDay(date)) return json({error:'Invalid date.'},400);
      await db.deleteEntry(user.id,date);
      return json({ok:true});
    }
    if (url === '/api/entries' && method === 'DELETE') {
      await db.clearEntries(user.id);
      return json({ok:true});
    }
    if (url === '/api/settings' && method === 'PUT') {
      const {view,mode,reminder} = (await body(req)) || {};
      if (!['steady','low','focused'].includes(view) || !['cycle','symptoms','conceive','pregnancy','postpartum','pcos','perimenopause'].includes(mode)
        || typeof reminder !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$|^$/.test(reminder)) return json({error:'Invalid preferences.'},400);
      await db.saveSettings(user.id,{view,mode,reminder});
      return json({ok:true});
    }
    return json({error:'Page not found.'},404);
  } catch (error) {
    if (error instanceof SyntaxError || error.message === 'Send JSON.' || error.message === 'Request too large.') return json({error:'Invalid request.'},400);
    console.error(error.code || error.name);
    return json({error:'HERa could not complete that request.'},500);
  }
}
export const server = createServer(handler);
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? 'Port is busy. Close the old HERa terminal, or set PORT to another port.' : error.message);
  process.exitCode = 1;
});
if (!process.env.VERCEL) server.listen(port,origin ? '0.0.0.0' : '127.0.0.1',() => console.log('HERa is ready at '+(origin?.origin || 'http://127.0.0.1:'+server.address().port)));
