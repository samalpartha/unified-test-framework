// Deliberately restricted to owned loopback target; never direct load at public demos.
import http from 'k6/http';
import {check,sleep} from 'k6';
const base=__ENV.K6_BASE_URL||'http://127.0.0.1:4173';
if(!/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(base))throw new Error('K6_BASE_URL must be an owned IPv4 loopback HTTP endpoint');
const profile=__ENV.K6_PROFILE||'smoke';
const profiles={
  smoke:{executor:'constant-vus',vus:1,duration:'5s'},
  load:{executor:'ramping-vus',startVUs:1,stages:[{duration:'5s',target:5},{duration:'10s',target:5},{duration:'5s',target:0}]},
  spike:{executor:'ramping-vus',startVUs:1,stages:[{duration:'2s',target:10},{duration:'5s',target:10},{duration:'3s',target:0}]},
  stress:{executor:'ramping-vus',startVUs:1,stages:[{duration:'5s',target:10},{duration:'10s',target:20},{duration:'5s',target:0}]},
  soak:{executor:'constant-vus',vus:3,duration:'60s'}
};
if(!Object.prototype.hasOwnProperty.call(profiles,profile))throw new Error('Unknown k6 profile');
export const options={scenarios:{[profile]:profiles[profile]},thresholds:{
  http_req_failed:['rate<0.01'],http_req_duration:['p(95)<500'],checks:['rate>0.99'],http_reqs:['count>0']
},discardResponseBodies:false};
export default function(){
  const r=http.get(base+'/health',{redirects:0});
  check(r,{'health status is 200':v=>v.status===200,'health response is ok':v=>{try{return v.json('status')==='ok';}catch(_){return false;}}});
  const api=http.get(base+'/api/todos',{headers:{'X-Test-Session':'k6-read-only'},redirects:0});
  check(api,{'list status is 200':v=>v.status===200,'list is array':v=>{try{return Array.isArray(v.json());}catch(_){return false;}}});
  sleep(0.2);
}
export function handleSummary(data){return {'artifacts/k6-summary.json':JSON.stringify(data,null,2),stdout:JSON.stringify({metrics:data.metrics},null,2)+'\n'};}
