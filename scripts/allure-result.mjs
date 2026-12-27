import {mkdirSync,writeFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {join} from 'node:path';
export function writeResult(dir,{name,status,message,started,attachment,tag}){
  const stop=Date.now();const uuid=randomUUID();const source=uuid+'-attachment.json';mkdirSync(dir,{recursive:true});
  const attachments=[];
  if(attachment!==undefined){writeFileSync(join(dir,source),JSON.stringify(attachment,null,2));attachments.push({name:'raw evidence',source,type:'application/json'});}
  const hash=createHash('sha256').update(name).digest('hex');
  writeFileSync(join(dir,uuid+'-result.json'),JSON.stringify({uuid,historyId:hash,testCaseId:hash,fullName:name,name,status,stage:'finished',start:started,stop,statusDetails:message?{message}:undefined,labels:[{name:'suite',value:tag},{name:'tag',value:tag}],attachments,steps:[]},null,2));
}
