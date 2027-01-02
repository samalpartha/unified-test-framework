import 'dotenv/config';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { normalizeTitle, transition } from './domain.mjs';
import { assignVariant } from './experiment.mjs';
import { DEFAULT_FLAG_SPEC, evaluateFeatureFlag } from './flags.mjs';
import { createHealthcareMock } from './healthcare.mjs';
import { verifySyntheticToken } from './auth.mjs';
const port = Number(process.env.DEMO_PORT || 4173);
const sessions = new Map();
const sessionEvents = new Map();
const sseSubscribers = new Map();
const mock=createHealthcareMock();

function emitSessionEvent(sid, eventName, payload) {
  if (!sessionEvents.has(sid)) sessionEvents.set(sid, []);
  const log = sessionEvents.get(sid);
  const id = log.length + 1;
  const record = { id, event: eventName, data: payload };
  log.push(record);
  if (log.length > 100) log.shift();
  const subs = sseSubscribers.get(sid);
  if (subs) {
    const frame = `id: ${id}\nevent: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of subs) res.write(frame);
  }
}
const security = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin' };
function json(res, status, body) {
  res.writeHead(status, { ...security, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}
async function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw Object.assign(new Error('JSON required'), {status: 415});
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw Object.assign(new Error('Request too large'), {status: 413});
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw Object.assign(new Error('Invalid JSON'), {status: 400}); }
}
const server = http.createServer(async (req,res) => {
  try {
    const url=new URL(req.url,'http://localhost');
    const path=url.pathname;
    if (path === '/health' && req.method === 'GET') return json(res, 200, {status:'ok'});
    const files = {'/':['index.html','text/html'], '/app.js':['app.js','application/javascript'], '/style.css':['style.css','text/css']};
    if (req.method === 'GET' && Object.hasOwn(files,path)) {
      const [file,type] = files[path]; res.writeHead(200,{...security,'Content-Type':type+'; charset=utf-8'});
      return res.end(await readFile(new URL(file,import.meta.url)));
    }
    if (path === '/api/admin') {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        return json(res, 401, { error: 'Authentication required' });
      }
      const verified = verifySyntheticToken(authHeader.slice(7).trim());
      if (!verified.ok) return json(res, 401, { error: 'Invalid or expired token' });
      if (verified.claims.role !== 'admin' || !verified.claims.scopes.includes('admin:read')) {
        return json(res, 403, { error: 'Insufficient role or scope' });
      }
      return json(res, 200, { status: 'ok', role: verified.claims.role, activeSessions: sessions.size });
    }
    if (req.method === 'OPTIONS') return json(res, 405, { error: 'Method not allowed' });
    if (path !== '/api/experiment' && path !== '/api/flags' && path !== '/api/events' && !path.startsWith('/api/todos') && !path.startsWith('/api/mock/v1/')) return json(res,404,{error:'Not found'});
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.length > 0) {
      if (!authHeader.startsWith('Bearer ')) return json(res, 401, { error: 'Invalid or expired token' });
      const verified = verifySyntheticToken(authHeader.slice(7).trim());
      if (!verified.ok) return json(res, 401, { error: 'Invalid or expired token' });
      if (path.startsWith('/api/todos')) {
        const requiredScope = req.method === 'GET' ? 'tasks:read' : req.method === 'DELETE' ? 'tasks:delete' : 'tasks:write';
        if (!verified.claims.scopes.includes(requiredScope)) {
          return json(res, 403, { error: 'Insufficient role or scope' });
        }
      }
    }
    const sid = req.headers['x-test-session'];
    if (typeof sid !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(sid)) return json(res,400,{error:'Session required'});
    if(path.startsWith('/api/mock/v1/')){
      const body=['POST','PATCH'].includes(req.method)?await readJson(req):undefined;
      const result=mock({method:req.method,path,query:url.searchParams,session:sid,body});
      return json(res,result.status,result.body);
    }
    if (path === '/api/experiment') return req.method === 'GET' ? json(res,200,assignVariant(sid)) : json(res,405,{error:'Method not allowed'});
    if (path === '/api/flags') {
      if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
      const killSwitch = url.searchParams.get('killSwitch') === '1';
      const spec = killSwitch ? { ...DEFAULT_FLAG_SPEC, killSwitch: true } : DEFAULT_FLAG_SPEC;
      return json(res, 200, evaluateFeatureFlag(spec, sid));
    }
    if (path === '/api/events') {
      if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
      res.writeHead(200, { ...security, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
      const lastId = Number(req.headers['last-event-id'] || url.searchParams.get('lastEventId') || 0);
      res.write(`id: 0\nevent: connected\ndata: ${JSON.stringify({ session: sid })}\n\n`);
      const history = sessionEvents.get(sid) ?? [];
      for (const ev of history) {
        if (ev.id > lastId) res.write(`id: ${ev.id}\nevent: ${ev.event}\ndata: ${JSON.stringify(ev.data)}\n\n`);
      }
      if (!sseSubscribers.has(sid)) sseSubscribers.set(sid, new Set());
      sseSubscribers.get(sid).add(res);
      req.on('close', () => {
        const subs = sseSubscribers.get(sid);
        if (subs) {
          subs.delete(res);
          if (!subs.size) sseSubscribers.delete(sid);
        }
      });
      return;
    }
    if (!sessions.has(sid)) sessions.set(sid,new Map());
    const store = sessions.get(sid);
    if (path === '/api/todos' && req.method === 'GET') return json(res,200,[...store.values()]);
    if (path === '/api/todos' && req.method === 'POST') {
      const body = await readJson(req); const title = normalizeTitle(body?.title);
      if (title === null || Object.keys(body ?? {}).some(k=>k !== 'title')) return json(res,400,{error:'Title must contain 1-80 characters; no extra fields'});
      const item = {id:randomUUID(),title,status:'active'}; store.set(item.id,item);
      emitSessionEvent(sid, 'task.created', item);
      return json(res,201,item);
    }
    const match = /^\/api\/todos\/([a-zA-Z0-9-]+)$/.exec(path);
    if (!match) return json(res,404,{error:'Not found'});
    const item = store.get(match[1]); if (!item) return json(res,404,{error:'Not found'});
    if (req.method === 'PATCH') {
      const body = await readJson(req);
      const next = transition(item.status,body?.action);
      if (!next || next === 'deleted' || Object.keys(body ?? {}).some(k=>k !== 'action')) return json(res,409,{error:'Invalid transition'});
      item.status = next;
      emitSessionEvent(sid, 'task.updated', item);
      return json(res,200,item);
    }
    if (req.method === 'DELETE') {
      store.delete(item.id);
      emitSessionEvent(sid, 'task.deleted', { id: item.id });
      return json(res,200,{status:'deleted'});
    }
    return json(res,405,{error:'Method not allowed'});
  } catch (err) { if (!res.headersSent) json(res,err.status || 500,{error:err.status ? err.message : 'Unexpected server error'}); else res.end(); }
});
server.listen(port,'127.0.0.1',()=>console.log('Practice app ready on http://127.0.0.1:'+port));

// Flush coverage and close connections when Playwright terminates the owned server.
for (const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>{
  server.close(()=>process.exit(0));
  server.closeAllConnections();
});
