import { getStore } from '@netlify/blobs';

const galleryOrigin = 'https://frantisekdron.github.io';
const keyPattern = /^\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const pageSize = 12;
const maxBody = 5600;
const headers = {
  'Access-Control-Allow-Origin': galleryOrigin,
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
};
const answer = (body, status = 200) => Response.json(body, { status, headers });

async function readEntry(req) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return null;
  let length = 0;
  const chunks = [];
  for await (const chunk of req.body || []) {
    length += chunk.byteLength;
    if (length > maxBody) return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

export default async function entries(request, context) {
  if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
  const store = getStore({name: 'kniha-hostu', consistency: 'strong'});
  if (request.method === 'GET') {
    const before = new URL(request.url).searchParams.get('before');
    if (before && !keyPattern.test(before)) return answer({error: 'Neplatná stránka.'},400);
    const {blobs} = await store.list({prefix:'entries/'});
    const keys = blobs.map(item => item.key.slice(8)).filter(key=>!before || key<before).sort().reverse();
    const page = keys.slice(0,pageSize);
    const rows = await Promise.all(page.map(key=>store.get('entries/'+key,{type:'json'})));
    return answer({entries: rows.filter(Boolean), next: keys.length > pageSize ? page.at(-1) : null});
  }
  if (request.method !== 'POST') return answer({error:'Nepodporovaná metoda.'},405);
  if (request.headers.get('origin') !== galleryOrigin) return answer({error:'Vzkaz lze přidat z knihy v dílně.'},403);
  const input = await readEntry(request);
  if (!input || typeof input.key!=='string' || !keyPattern.test(input.key) ||
      typeof input.text!=='string' || typeof input.name!=='string' || input.website)
    return answer({error:'Zkontrolujte prosím údaje.'},400);
  const name = input.name.replace(/\s+/gu,' ').trim();
  const text = input.text.replace(/\r\n?/g,'\n').trim();
  if (name.length>60 || !text || text.length>600 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(name+text))
    return answer({error:'Vzkaz může mít 1 až 600 znaků a podpis nejvýše 60 znaků.'},400);
  const key = 'entries/'+input.key;
  const existing = await store.get(key,{type:'json'});
  if (existing) return answer({entry:existing});
  const now=Date.now();
  if (Math.abs(Number(input.key.slice(0,13))-now)>30*60*1000)
    return answer({error:'Obnovte prosím zápis a ověřte čas na zařízení.'},400);
  const entry={name:name||'Host',text,date:new Date(now).toISOString()};
  // @netlify/blobs 10.7.0 forwards conditional headers through set().
  const saved=await store.set(key,JSON.stringify(entry),{onlyIfNew:true});
  const persisted=await store.get(key,{type:'json'});
  if (!persisted) return answer({error:'Vzkaz se nepodařilo uložit. Zkuste to prosím znovu.'},503);
  return answer({entry:persisted},saved.modified?201:200);
}
export const config = {path:'/kniha', rateLimit:{windowSize:60,windowLimit:32,aggregateBy:['ip','domain']}};
