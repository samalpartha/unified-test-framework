import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,rmSync,readdirSync,mkdirSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {PactV3,MatchersV3,Verifier} from '@pact-foundation/pact';

// This suite only uses loopback. Proxy settings must not route synthetic data externally.
for (const name of ['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','http_proxy','https_proxy','all_proxy']) delete process.env[name];
process.env.NO_PROXY='127.0.0.1,localhost';
process.env.no_proxy=process.env.NO_PROXY;
process.env.PACT_DO_NOT_TRACK='true';

test('Pact consumer mock and independent provider verification',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'unified-pact-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const pact=new PactV3({consumer:'SyntheticMemberPortal',provider:'SyntheticEligibility',dir,logLevel:'error'});
  pact.given('synthetic member is enrolled')
    .uponReceiving('a coverage lookup')
    .withRequest({method:'GET',path:'/coverage/SYN-1'})
    .willRespondWith({status:200,headers:{'Content-Type':'application/json'},body:{id:'SYN-1',status:'active',plan:MatchersV3.string('PPO')}});
  await pact.executeTest(async mock=>{
    const response=await fetch(mock.url+'/coverage/SYN-1');
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{id:'SYN-1',status:'active',plan:'PPO'});
  });
  // Independent provider contract: implementation does not read generated expectations.
  let enrolled=false;
  const server=createServer((req,res)=>{
    if(enrolled&&req.method==='GET'&&req.url==='/coverage/SYN-1')res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({id:'SYN-1',status:'active',plan:'HMO'}));
    else res.writeHead(404).end();
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r));});
  const pactFile=join(dir,readdirSync(dir).find(f=>f.endsWith('.json')));
  const verifier=new Verifier({provider:'SyntheticEligibility',providerBaseUrl:'http://127.0.0.1:'+server.address().port,pactUrls:[pactFile],stateHandlers:{'synthetic member is enrolled':()=>{enrolled=true;}},logLevel:'error'});
  await verifier.verifyProvider();
  assert.equal(enrolled,true);
  const evidence=resolve('artifacts/enterprise/pacts');mkdirSync(evidence,{recursive:true});copyFileSync(pactFile,join(evidence,'member-eligibility.json'));
});
