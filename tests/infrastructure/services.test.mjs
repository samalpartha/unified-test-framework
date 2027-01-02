import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {Kafka,logLevel} from 'kafkajs';
import {reconcile,createEventConsumer} from '../../packages/quality-core/index.mjs';

// These endpoints are deliberately fixed to the owned, local Compose services.
test('Postgres real transaction rollback, integrity and reconciliation', {timeout:30000}, async t=>{
  const client=new pg.Client({host:'127.0.0.1',port:55432,user:'quality',password:'synthetic-local-only',database:'quality',connectionTimeoutMillis:5000});
  await client.connect();t.after(()=>client.end());
  await client.query('CREATE TEMP TABLE synthetic_claim (id TEXT PRIMARY KEY, cents INTEGER NOT NULL CHECK(cents>=0))');
  await client.query('INSERT INTO synthetic_claim VALUES ($1,$2)',['SYN-1',500]);
  await assert.rejects(client.query('INSERT INTO synthetic_claim VALUES ($1,$2)',['SYN-1',700]),/duplicate/);
  await client.query('BEGIN');await client.query('UPDATE synthetic_claim SET cents=0');await client.query('ROLLBACK');
  const {rows}=await client.query('SELECT * FROM synthetic_claim');
  assert.equal(reconcile([{id:'SYN-1',cents:500}],rows,{amount:'cents'}).ok,true);
});
test('Kafka real broker delivery and application-level duplicate suppression', {timeout:60000}, async t=>{
  const suffix=randomUUID(), topic='quality-'+suffix;
  const kafka=new Kafka({clientId:'unified-quality',brokers:['127.0.0.1:59092'],logLevel:logLevel.ERROR,connectionTimeout:5000,requestTimeout:10000});
  const admin=kafka.admin(),producer=kafka.producer(),consumer=kafka.consumer({groupId:'quality-'+suffix});
  await admin.connect();t.after(async()=>{await consumer.disconnect().catch(()=>{});await producer.disconnect().catch(()=>{});await admin.deleteTopics({topics:[topic]}).catch(()=>{});await admin.disconnect();});
  await admin.createTopics({topics:[{topic,numPartitions:1,replicationFactor:1}],waitForLeaders:true});
  await producer.connect();await consumer.connect();await consumer.subscribe({topic,fromBeginning:true});
  const applied=[],outcomes=[];
  const model=createEventConsumer({apply:async e=>applied.push(e.id)});
  let resolveDelivered,rejectDelivered;
  const delivered=new Promise((resolve,reject)=>{resolveDelivered=resolve;rejectDelivered=reject;});
  const timer=setTimeout(()=>rejectDelivered(Error('Kafka delivery timed out')),25000);t.after(()=>clearTimeout(timer));
  await consumer.run({eachMessage:async({message})=>{
    try{outcomes.push(await model.consume(JSON.parse(message.value.toString())));if(outcomes.length===3)resolveDelivered();}
    catch(e){rejectDelivered(e);}
  }});
  const event={id:'1',entity:'SYN-1',version:1};
  await producer.send({topic,messages:[event,event,{...event,id:'2',version:2}].map(value=>({key:value.entity,value:JSON.stringify(value)}))});
  await delivered;clearTimeout(timer);
  assert.deepEqual(outcomes,['applied','duplicate','applied']);assert.deepEqual(applied,['1','2']);
});

test('Postgres transactional outbox guarantees atomic writes, rollback isolation, and idempotent dispatch', {timeout:30000}, async t=>{
  const client=new pg.Client({host:'127.0.0.1',port:55432,user:'quality',password:'synthetic-local-only',database:'quality',connectionTimeoutMillis:5000});
  await client.connect();t.after(()=>client.end());
  await client.query('CREATE TEMP TABLE claims_tx (id TEXT PRIMARY KEY, cents INTEGER NOT NULL CHECK(cents>=0))');
  await client.query('CREATE TEMP TABLE outbox_tx (event_id TEXT PRIMARY KEY, aggregate_id TEXT NOT NULL, dispatched BOOLEAN NOT NULL DEFAULT FALSE)');

  // Atomic rollback must leave zero orphan outbox events
  await client.query('BEGIN');
  await client.query('INSERT INTO claims_tx VALUES ($1,$2)',['CLM-ROLLBACK',2500]);
  await client.query('INSERT INTO outbox_tx(event_id,aggregate_id) VALUES ($1,$2)',['EVT-ROLLBACK','CLM-ROLLBACK']);
  await client.query('ROLLBACK');
  assert.equal((await client.query('SELECT count(*)::int AS c FROM outbox_tx')).rows[0].c,0);

  // Atomic commit + idempotent dispatch marker
  await client.query('BEGIN');
  await client.query('INSERT INTO claims_tx VALUES ($1,$2)',['CLM-1',4200]);
  await client.query('INSERT INTO outbox_tx(event_id,aggregate_id) VALUES ($1,$2)',['EVT-1','CLM-1']);
  await client.query('COMMIT');
  const first=await client.query('UPDATE outbox_tx SET dispatched=TRUE WHERE event_id=$1 AND dispatched=FALSE RETURNING event_id',['EVT-1']);
  const second=await client.query('UPDATE outbox_tx SET dispatched=TRUE WHERE event_id=$1 AND dispatched=FALSE RETURNING event_id',['EVT-1']);
  assert.equal(first.rowCount,1);
  assert.equal(second.rowCount,0);
});

test('Kafka poison-pill message routes cleanly to Dead-Letter Topic after bounded retries', {timeout:60000}, async t=>{
  const suffix=randomUUID(), mainTopic='quality-main-'+suffix, dlqTopic='quality-dlq-'+suffix;
  const kafka=new Kafka({clientId:'unified-quality-dlq',brokers:['127.0.0.1:59092'],logLevel:logLevel.ERROR,connectionTimeout:5000,requestTimeout:10000});
  const admin=kafka.admin(), producer=kafka.producer(), mainConsumer=kafka.consumer({groupId:'main-'+suffix}), dlqConsumer=kafka.consumer({groupId:'dlq-'+suffix});
  await admin.connect();
  t.after(async()=>{
    await dlqConsumer.disconnect().catch(()=>{});
    await mainConsumer.disconnect().catch(()=>{});
    await producer.disconnect().catch(()=>{});
    await admin.deleteTopics({topics:[mainTopic,dlqTopic]}).catch(()=>{});
    await admin.disconnect();
  });
  await admin.createTopics({topics:[{topic:mainTopic,numPartitions:1,replicationFactor:1},{topic:dlqTopic,numPartitions:1,replicationFactor:1}],waitForLeaders:true});
  await producer.connect();await mainConsumer.connect();await dlqConsumer.connect();
  await mainConsumer.subscribe({topic:mainTopic,fromBeginning:true});
  await dlqConsumer.subscribe({topic:dlqTopic,fromBeginning:true});

  const model=createEventConsumer({maxAttempts:2,apply:async e=>{if(e.poison)throw Error('unparseable domain payload');}});
  const dlqReceived=[];
  let resolveDlq, rejectDlq;
  const dlqDone=new Promise((res,rej)=>{resolveDlq=res;rejectDlq=rej;});
  const timer=setTimeout(()=>rejectDlq(Error('DLQ delivery timed out')),25000);t.after(()=>clearTimeout(timer));

  await dlqConsumer.run({eachMessage:async({message})=>{
    dlqReceived.push(JSON.parse(message.value.toString()));
    if(dlqReceived.length===1)resolveDlq();
  }});
  await mainConsumer.run({eachMessage:async({message})=>{
    const ev=JSON.parse(message.value.toString());
    let status=await model.consume(ev);
    if(status==='retry')status=await model.consume(ev);
    if(status==='dead-letter'){
      await producer.send({topic:dlqTopic,messages:[{key:ev.entity,value:JSON.stringify({originalId:ev.id,reason:'dead-letter'})}]});
    }
  }});
  await producer.send({topic:mainTopic,messages:[{key:'SYN-POISON',value:JSON.stringify({id:'poison-1',entity:'SYN-POISON',version:1,poison:true})}]});
  await dlqDone;clearTimeout(timer);
  assert.deepEqual(dlqReceived,[{originalId:'poison-1',reason:'dead-letter'}]);
});
