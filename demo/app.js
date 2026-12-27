const session = new URL(location.href).searchParams.get('session') || sessionStorage.getItem('session') || crypto.randomUUID();
sessionStorage.setItem('session',session);
const headers = {'Content-Type':'application/json','X-Test-Session':session};
const tasks = document.querySelector('#tasks');
const msg = document.querySelector('#message');
async function api(path='', method='GET', data) {
  const response = await fetch('/api/todos'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)});
  const body = await response.json(); if (!response.ok) throw Error(body.error); return body;
}
async function render() {
  const list = await api(); tasks.replaceChildren();
  for (const item of list) {
    const li=document.createElement('li'); li.dataset.testid='task';
    const name=document.createElement('span'); name.textContent=item.title;
    const state=document.createElement('span'); state.textContent=' ('+item.status+')';
    const action=document.createElement('button'); action.textContent=item.status==='active'?'Complete':'Reopen';
    action.setAttribute('aria-label',action.textContent+' '+item.title);
    action.onclick=async()=>{await api('/'+item.id,'PATCH',{action:item.status==='active'?'complete':'reopen'});await render();};
    const del=document.createElement('button'); del.textContent='Delete'; del.setAttribute('aria-label','Delete '+item.title);
    del.onclick=async()=>{await api('/'+item.id,'DELETE');await render();};
    li.append(name,state,action,del); tasks.append(li);
  }
  document.querySelector('#count').textContent=list.length+' tasks';
}
document.querySelector('form').addEventListener('submit',async event=>{
  event.preventDefault(); const input=document.querySelector('#title');
  try{await api('','POST',{title:input.value});input.value='';msg.textContent='Task added';await render();}
  catch(error){msg.textContent=error.message;}
});
await render();
