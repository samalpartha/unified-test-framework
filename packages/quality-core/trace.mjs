import {randomBytes} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
const hex=n=>randomBytes(n).toString('hex');
export function createTraceCollector(){
  const store=new AsyncLocalStorage(),finished=[];
  return {
    async span(name,operation){
      if(typeof name!=='string'||!/^[A-Za-z0-9_.-]{1,80}$/.test(name)||typeof operation!=='function')throw Error('Invalid span');
      const parent=store.getStore();
      const span={name,traceId:parent?.traceId??hex(16),spanId:hex(8),parentSpanId:parent?.spanId??null};
      const start=performance.now();
      try{
        const result=await store.run(span,()=>operation('00-'+span.traceId+'-'+span.spanId+'-01'));
        finished.push({...span,status:'ok',durationMs:performance.now()-start});return result;
      }catch(error){
        // Do not retain exception text, which may contain sensitive values.
        finished.push({...span,status:'error',durationMs:performance.now()-start});throw error;
      }
    },
    snapshot(){return structuredClone(finished);}
  };
}
