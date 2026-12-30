import { randomUUID } from 'node:crypto';

const id = x => typeof x === 'string' && /^TEST-[A-Za-z0-9.-]{1,59}$/.test(x);
const digest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const integer = (x,min,max) => Number.isSafeInteger(x) && x>=min && x<=max;
const check = (c,code) => { if(!c) throw new Error(code); };
const checkTime = now => check(integer(now,0,8_000_000_000_000_000),'OUTBOX_TIME');

// Local reference adapter. Stores synthetic IDs and digests only, never raw healthcare payloads.
// Delivery is at least once; the downstream consumer must be idempotent.
export function openDurableOutbox(filename,{maxAttempts=3,leaseMs=30000,baseDelayMs=1000}={}) {
  check(typeof filename==='string' && filename.length>0,'OUTBOX_PATH');
  check(integer(maxAttempts,1,10)&&integer(leaseMs,1,3600000)&&integer(baseDelayMs,1,3600000),'OUTBOX_CONFIG');
  // Load SQLite only when the optional outbox is opened; Node 22.12 needs the experimental flag.
  const DatabaseSync=process.getBuiltinModule('node:sqlite')?.DatabaseSync;
  check(typeof DatabaseSync==='function','OUTBOX_SQLITE_UNAVAILABLE: enable --experimental-sqlite or use Node 22.13+');
  const db=new DatabaseSync(filename);
  const txn=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  };
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
    txn(()=>{
      db.exec(
        'CREATE TABLE IF NOT EXISTS uq_outbox_config (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, max_attempts INTEGER NOT NULL, lease_ms INTEGER NOT NULL, base_delay_ms INTEGER NOT NULL);'+
        'CREATE TABLE IF NOT EXISTS uq_outbox (tenant TEXT NOT NULL, event_id TEXT NOT NULL, digest TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN (\'pending\',\'leased\',\'delivered\',\'dead\')), attempts INTEGER NOT NULL CHECK(attempts>=0), due INTEGER NOT NULL, token TEXT, lease_until INTEGER, PRIMARY KEY(tenant,event_id), CHECK((state=\'leased\' AND token IS NOT NULL AND lease_until IS NOT NULL) OR (state<>\'leased\' AND token IS NULL AND lease_until IS NULL)));'+
        'CREATE INDEX IF NOT EXISTS uq_outbox_due ON uq_outbox(state,due,lease_until,tenant,event_id);'
      );
      db.prepare('INSERT OR IGNORE INTO uq_outbox_config VALUES (1,1,?,?,?)').run(maxAttempts,leaseMs,baseDelayMs);
      const c=db.prepare('SELECT * FROM uq_outbox_config WHERE id=1').get();
      check(c.version===1&&c.max_attempts===maxAttempts&&c.lease_ms===leaseMs&&c.base_delay_ms===baseDelayMs,'OUTBOX_CONFIG_MISMATCH');
    });
  }catch(e){db.close();throw e;}
  const get=db.prepare('SELECT digest,state FROM uq_outbox WHERE tenant=? AND event_id=?');
  const insert=db.prepare("INSERT INTO uq_outbox(tenant,event_id,digest,state,attempts,due) VALUES (?,?,?,'pending',0,?)");
  const expire=db.prepare("UPDATE uq_outbox SET state='dead',token=NULL,lease_until=NULL WHERE state='leased' AND lease_until<=? AND attempts>=?");
  const next=db.prepare("SELECT tenant,event_id,digest,attempts FROM uq_outbox WHERE attempts<? AND ((state='pending' AND due<=?) OR (state='leased' AND lease_until<=?)) ORDER BY CASE WHEN state='leased' THEN lease_until ELSE due END,tenant,event_id LIMIT 1");
  const lease=db.prepare("UPDATE uq_outbox SET state='leased',attempts=attempts+1,token=?,lease_until=? WHERE tenant=? AND event_id=?");
  const findLease=db.prepare("SELECT attempts FROM uq_outbox WHERE tenant=? AND event_id=? AND state='leased' AND token=? AND lease_until>?");
  const finish=db.prepare("UPDATE uq_outbox SET state=?,due=?,token=NULL,lease_until=NULL WHERE tenant=? AND event_id=?");
  const assertEvent=(tenant,eventId)=>check(id(tenant)&&id(eventId),'OUTBOX_ID');
  const settle=(entry,now,successful)=>{
    check(entry&&typeof entry.token==='string','OUTBOX_LEASE');assertEvent(entry.tenant,entry.eventId);checkTime(now);
    return txn(()=>{
      const row=findLease.get(entry.tenant,entry.eventId,entry.token,now);
      if(!row)return {status:'stale'};
      const state=successful?'delivered':row.attempts>=maxAttempts?'dead':'pending';
      const due=state==='pending'?now+baseDelayMs*2**(row.attempts-1):now;
      finish.run(state,due,entry.tenant,entry.eventId);
      return {status:state,...(state==='pending'?{due}: {})};
    });
  };
  return {
    submit({tenant,eventId,sha256},now){
      assertEvent(tenant,eventId);check(digest(sha256),'OUTBOX_DIGEST');checkTime(now);
      return txn(()=>{
        const row=get.get(tenant,eventId);
        if(row)return {status:row.digest===sha256?'replay':'conflict',state:row.state};
        insert.run(tenant,eventId,sha256,now);return {status:'accepted',state:'pending'};
      });
    },
    claim(now){
      checkTime(now);return txn(()=>{
        expire.run(now,maxAttempts);
        const row=next.get(maxAttempts,now,now);
        if(!row)return null;
        const token=randomUUID(),leaseUntil=now+leaseMs;
        lease.run(token,leaseUntil,row.tenant,row.event_id);
        return {tenant:row.tenant,eventId:row.event_id,sha256:row.digest,attempt:row.attempts+1,token,leaseUntil};
      });
    },
    complete(entry,now){return settle(entry,now,true);},
    fail(entry,now){return settle(entry,now,false);},
    counts(){
      const counts={pending:0,leased:0,delivered:0,dead:0};
      for(const r of db.prepare('SELECT state,count(*) AS n FROM uq_outbox GROUP BY state').all())counts[r.state]=r.n;
      return counts;
    },
    close(){db.close();}
  };
}
