import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createSourceClient,normalizeSource} from '../web/sources.js';
const host='https://own.example.test/library', fixture={id:'quiet',title:'Silent test',artist:'Fixture',album:'Tests',suffix:'wav',duration:1};
test('source addresses cannot include passwords, query parameters, fragments or plaintext transports',()=>{
  for(const u of ['http://example.test','https://user:pw@example.test','https://example.test/?apiKey=x','file:///c:/music','https://example.test/#q'])assert.throws(()=>normalizeSource(u));
  assert.equal(normalizeSource(host+'/rest/'),host+'/');
});
test('user-selected mock library: body-only auth, metadata and user-initiated capped playback',async t=>{
  const calls=[];
  const server=createServer(async(req,res)=>{const a=[];for await(const c of req)a.push(c);const p=new URLSearchParams(Buffer.concat(a).toString());calls.push([req.url,req.method,Object.fromEntries(p)]);
    const method=req.url.split('/').pop().split('.')[0];if(method==='stream'){res.writeHead(200,{'content-type':'audio/wav'});res.end(Buffer.alloc(256));return;}
    res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({'subsonic-response':{status:'ok',searchResult3:{song:[fixture]},randomSongs:{song:[fixture]}}}));
  });await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
  const client=createSourceClient({server:host,apiKey:'sample-not-a-real-key',fetcher:async(u,i)=>{
    const dest=new URL(u);assert.equal(dest.origin,'https://own.example.test');assert.equal(dest.search,'');assert.equal(i.redirect,'error');assert.equal(i.credentials,'omit');assert.equal(i.referrerPolicy,'no-referrer');return fetch('http://127.0.0.1:'+server.address().port+dest.pathname,i);
  }});
  await client.ping();await client.search();const [song]=await client.search('quiet');assert.deepEqual(song,{id:'quiet',title:'Silent test',artist:'Fixture',album:'Tests',format:'WAV',duration:1});
  assert(!calls.some(([u])=>u.includes('stream')));await assert.rejects(client.audio('not-listed'),/Select/);
  assert.equal((await client.audio(song.id)).size,256);assert(calls.every(([,method,p])=>method==='POST'&&p.apiKey==='sample-not-a-real-key'&&!p.u));client.disconnect();await assert.rejects(client.search('quiet'),/disconnected/);
});
test('do not disclose API error payloads, accept wrong MIME types, or buffer oversized audio',async()=>{
  for(const mode of ['err','size','mime']){
    const client=createSourceClient({server:host,username:'person',password:'dummy',fetcher:async(u,{body})=>{
      assert.equal(body.get('p'),'dummy');assert.equal(body.get('apiKey'),null);
      if(u.includes('search3'))return Response.json({'subsonic-response':{status:'ok',searchResult3:{song:[fixture]}}});
      if(mode==='size')return new Response('abc',{headers:{'content-type':'audio/wav','content-length':String(100*1024*1024)}});
      if(mode==='mime')return new Response('<html>',{headers:{'content-type':'text/html'}});
      return Response.json({'subsonic-response':{status:'failed',error:{code:40,message:'Do not echo this value'}}});}});
    await client.search('quiet');await assert.rejects(client.audio('quiet'),mode==='err'?/Authentication was refused/:mode==='size'?/memory limit/:/audio file/);client.disconnect();
  }
});
