import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {reconcile,syntheticMembers,retry} from '../../packages/quality-core/index.mjs';

test('actual SQLite constraints, ETL reconciliation, rollback and backup restoration',t=>{
  const dir=mkdtempSync(join(tmpdir(),'unified-quality-'));
  let db,restored;
  t.after(()=>{
    restored?.close();
    db?.close();
    rmSync(dir,{recursive:true,force:true});
  });
  db=new DatabaseSync(join(dir,'source.db'));
  db.exec('CREATE TABLE claims(id TEXT PRIMARY KEY NOT NULL, allowedCents INTEGER NOT NULL CHECK(allowedCents>=0), version INTEGER NOT NULL); CREATE TABLE warehouse AS SELECT * FROM claims WHERE 0');
  const input=syntheticMembers(20,42);
  const insert=db.prepare('INSERT INTO claims VALUES(?,?,1)');
  db.exec('BEGIN');for(const r of input)insert.run(r.id,r.allowedCents);db.exec('COMMIT');
  assert.throws(()=>insert.run(input[0].id,1));assert.throws(()=>insert.run('invalid',-1));
  db.exec('BEGIN; UPDATE claims SET allowedCents=0; ROLLBACK');
  db.exec('INSERT INTO warehouse SELECT * FROM claims');
  const rows=table=>db.prepare('SELECT * FROM '+table+' ORDER BY id').all();
  assert.equal(reconcile(rows('claims'),rows('warehouse'),{amount:'allowedCents'}).ok,true);
  db.prepare('UPDATE claims SET allowedCents=allowedCents+100,version=2 WHERE id=?').run(input[0].id);
  assert.equal(reconcile(rows('claims'),rows('warehouse'),{amount:'allowedCents'}).ok,false);
  db.exec('UPDATE warehouse SET allowedCents=(SELECT allowedCents FROM claims WHERE claims.id=warehouse.id),version=(SELECT version FROM claims WHERE claims.id=warehouse.id) WHERE id IN (SELECT id FROM claims WHERE version>1)');
  assert.equal(reconcile(rows('claims'),rows('warehouse'),{amount:'allowedCents'}).ok,true);
  db.prepare('VACUUM INTO ?').run(join(dir,'backup.db'));
  restored=new DatabaseSync(join(dir,'backup.db'),{readOnly:true});
  assert.equal(reconcile(rows('claims'),restored.prepare('SELECT * FROM claims ORDER BY id').all(),{amount:'allowedCents'}).ok,true);
});
test('loopback service virtualization, fault recovery, idempotency and authorization',async t=>{
  const ledger=new Map();let attempts=0;
  const server=createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json');
    if(req.headers.authorization!=='Bearer synthetic-test'){res.writeHead(401).end('{}');return;}
    if(req.method!=='POST'||req.url!=='/claims'){res.writeHead(404).end('{}');return;}
    if(++attempts===1){res.writeHead(503).end('{}');return;}
    let body='';for await(const c of req)body+=c;
    let data;try{data=JSON.parse(body);}catch{res.writeHead(400).end('{}');return;}
    const key=req.headers['idempotency-key'];
    if(typeof key!=='string'||!Number.isSafeInteger(data.allowedCents)||data.allowedCents<0){res.writeHead(400).end('{}');return;}
    if(ledger.has(key)&&ledger.get(key).allowedCents!==data.allowedCents){res.writeHead(409).end('{}');return;}
    if(!ledger.has(key))ledger.set(key,{id:'synthetic-claim-'+ledger.size,allowedCents:data.allowedCents});
    res.writeHead(200).end(JSON.stringify(ledger.get(key)));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));
  const url='http://127.0.0.1:'+server.address().port+'/claims';
  const post=(cents,auth='Bearer synthetic-test')=>fetch(url,{method:'POST',headers:{authorization:auth,'idempotency-key':'synthetic-key'},body:JSON.stringify({allowedCents:cents}),signal:AbortSignal.timeout(3000)});
  assert.equal((await post(5,'invalid')).status,401);
  const response=await retry(async()=>{const r=await post(5);if(r.status===503)throw Object.assign(Error('transient'),{retryable:true});return r;});
  assert.equal(response.status,200);const first=await response.json();
  assert.deepEqual(await (await post(5)).json(),first);
  assert.equal((await post(6)).status,409);assert.equal((await post(-1)).status,400);
  assert.equal(ledger.size,1);
});
