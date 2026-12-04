import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';

test('hosted account, diary isolation, import, preferences and account deletion', async()=>{
  process.env.PORT='0';
  process.env.HERA_DB=':memory:';
  process.env.APP_ORIGIN='https://hera.example.test';
  const {server}=await import('./server.mjs');
  if(!server.listening) await once(server,'listening');
  const handler=server.listeners('request')[0];
  async function request(url,method='GET',payload,cookie='',origin=process.env.APP_ORIGIN,parsedBody=false) {
    const result={headers:{}};
    await handler({
      url,method,headers:{host:'hera.example.test',origin,cookie,'content-type':'application/json'},
      ...(parsedBody?{body:payload}:{}),
      async *[Symbol.asyncIterator](){if(payload!==undefined) yield JSON.stringify(payload);}
    },{
      setHeader(key,value){result.headers[key]=value;},
      writeHead(status){result.status=status;},
      end(value){result.raw=value;result.json=()=>JSON.parse(value);}
    });
    return result;
  }
  try {
    for(const path of ['/','/app.js','/style.css','/cycle.mjs','/health']) assert.equal((await request(path)).status,200);
    const a={email:'one@example.test',password:'test-password-one'};
    const b={email:'two@example.test',password:'test-password-two'};
    const first=await request('/api/register','POST',a);
    assert.equal(first.status,200);
    assert.match(first.headers['Set-Cookie'],/HttpOnly; SameSite=Strict.*; Secure/);
    const one=first.headers['Set-Cookie'].split(';')[0];
    const two=(await request('/api/register','POST',b)).headers['Set-Cookie'].split(';')[0];
    const entry={date:'2026-01-01',flow:'Medium',start:true,pain:3,mood:4,energy:2,sleep:7,impact:['Missed school/work'],notes:'Synthetic',tags:['headache'],exclude:true};
    assert.equal((await request('/api/entry','PUT',entry)).status,401);
    assert.equal((await request('/api/entry','PUT',entry,one,'https://other.example.test')).status,403);
    assert.equal((await request('/api/entry','PUT',entry,one,process.env.APP_ORIGIN,true)).status,200);
    assert.deepEqual((await request('/api/state','GET',undefined,two)).json().entries,[]);
    assert.deepEqual((await request('/api/state','GET',undefined,one)).json().entries,[entry]);
    assert.equal((await request('/api/import','POST',{entries:[{...entry,date:'2026-01-02'},null]},one)).status,400);
    assert.equal((await request('/api/state','GET',undefined,one)).json().entries.length,1);
    assert.equal((await request('/api/import','POST',{entries:[{...entry,date:'2026-01-02'}]},one)).json().count,1);
    const prefs={view:'low',mode:'pregnancy',reminder:'10:20'};
    assert.equal((await request('/api/settings','PUT',prefs,one)).status,200);
    assert.deepEqual((await request('/api/state','GET',undefined,one)).json().settings,prefs);
    assert.equal((await request('/api/logout','POST',undefined,one)).status,200);
    assert.equal((await request('/api/state','GET',undefined,one)).json().user,null);
    const session=(await request('/api/login','POST',a)).headers['Set-Cookie'].split(';')[0];
    assert.equal((await request('/api/account','DELETE',undefined,session)).status,200);
    assert.equal((await request('/api/login','POST',a)).status,401);
    assert.equal((await request('/api/state','GET',undefined,two)).json().user.email,b.email);
  } finally {
    await new Promise(resolve=>server.close(resolve));
  }
});
