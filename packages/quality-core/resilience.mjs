import { setTimeout as sleep } from 'node:timers/promises';

export async function retry(operation,{attempts=3,delayMs=0,transient=e=>e?.retryable===true}={}){
  if(!Number.isInteger(attempts)||attempts<1||attempts>10||!Number.isFinite(delayMs)||delayMs<0)throw Error('Invalid retry policy');
  for(let n=1;n<=attempts;n++){
    try{return await operation(n);}
    catch(e){if(n===attempts||!transient(e))throw e;await sleep(delayMs*n);}
  }
}
export function createEventConsumer({apply,maxAttempts=3}){
  if(!Number.isInteger(maxAttempts)||maxAttempts<1||typeof apply!=='function')throw Error('Invalid consumer options');
  const processed=new Set(),versions=new Map(),deadLetters=[],pending=new Map();
  let tail=Promise.resolve();
  return {
    get deadLetters(){return structuredClone(deadLetters);},
    consume(event){
      const run=tail.then(async()=>{
        if(!event||typeof event.id!=='string'||!event.id||typeof event.entity!=='string'||!event.entity||!Number.isSafeInteger(event.version)||event.version<1)throw Error('Invalid event');
        if(processed.has(event.id))return 'duplicate';
        if(event.version<=(versions.get(event.entity)??0))return 'stale';
        if(event.version!==(versions.get(event.entity)??0)+1)return 'out-of-order';
        try{await apply(event);processed.add(event.id);versions.set(event.entity,event.version);pending.delete(event.id);return 'applied';}
        catch(e){const attempts=(pending.get(event.id)??0)+1;pending.set(event.id,attempts);
          if(attempts>=maxAttempts){deadLetters.push({id:event.id,entity:event.entity,version:event.version});processed.add(event.id);pending.delete(event.id);return 'dead-letter';}
          return 'retry';
        }
      });
      tail=run.catch(()=>{});return run;
    }
  };
}
export function redact(value) {
  if(Array.isArray(value))return value.map(redact);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,/(?:authorization|password|token|secret|ssn|member.?id|patient.?id|email|phone|birth.?date|dob)/i.test(k)?'[REDACTED]':redact(v)]));
  return value;
}
export function evaluateAnswer({answer,citations}, {required=[],forbidden=[],allowedSources=[]}){
  if(typeof answer!=='string'||!Array.isArray(citations))throw Error('Invalid answer');
  const text=answer.toLowerCase();
  const missing=required.filter(x=>!text.includes(x.toLowerCase()));
  const forbiddenMatches=forbidden.filter(x=>text.includes(x.toLowerCase()));
  const invalidCitations=citations.filter(x=>!allowedSources.includes(x));
  return {ok:!missing.length&&!forbiddenMatches.length&&!invalidCitations.length&&citations.length>0,missing,forbiddenMatches,invalidCitations};
}
