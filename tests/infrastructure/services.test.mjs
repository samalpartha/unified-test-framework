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
