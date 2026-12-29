import test from 'node:test';
import assert from 'node:assert/strict';
import {collection,localMix} from '../web/experience.js';
const tracks=[
{id:'a',title:'Calibration A',artist:'Test É',album:'Collection',genre:'Lab'},
{id:'b',title:'Calibration Bravo',artist:'Test E',album:'Collection',genre:'Lab'},
{id:'c',title:'Calibration C',artist:'Alternate',album:'Collection'},
{id:'d',title:'Calibration D',artist:'Alternate',album:'Second'},
{id:'e',title:'Calibration E',artist:'Third',album:'Last'},
{id:'f',title:'Silence',artist:'Final',album:'Quiet'}];
test('discovery groups accents, separate same-title albums by artist; query token matching',()=>{
assert.equal(collection(tracks,'artist').length,4);
assert.equal(collection(tracks,'album').filter(g=>g.label==='Collection').length,2);
assert.deepEqual(collection(tracks,'artist','test e bravo').flatMap(g=>g.tracks.map(t=>t.id)),['b']);
assert.equal(collection([{id:1,title:'No tags'}])[0].label,'Unknown artist')});
test('local radio is seed-first, bounded, and contains only unique supplied IDs',()=>{
const ids=localMix([...tracks,tracks[0]],'a',['b'],4,()=>.4);
assert.equal(ids.length,4);assert.equal(ids[0],'a');assert.equal(new Set(ids).size,4);
assert(ids.every(id=>tracks.some(t=>t.id===id)));
assert.deepEqual(localMix([],null),[]);assert.deepEqual(localMix(tracks,null,[],0),[]);
assert.equal(localMix(tracks,'removed',[],30,()=>.2).length,tracks.length)});