import assert from 'node:assert/strict';
import {parseAutoEQ, normalizeStudio, MAX_PROFILE_BANDS} from '../web/studio.js';
const profile='\uFEFF# synthetic test\r\nPreamp: -5.3 dB\r\n'+Array.from({length:10},(_,i)=>'Filter '+(i+1)+': ON PK Fc '+(80+i*730.25)+' Hz Gain '+(i%2===0?'-3.25':'+4.125')+' dB Q 1.235').join('\r\n')+'\r\nFilter 11: OFF HS Fc 9000 Hz Gain 2 dB Q 0.7';
const p=parseAutoEQ(profile);assert.equal(p.preamp,-5.3);assert.equal(p.parametric.length,10);assert.equal(p.disabled,1);assert.deepEqual(normalizeStudio(p).parametric,p.parametric);
for(const line of ['Filter 12: ON HS Fc 5000 Hz Gain 2 dB Q .7','Filter 12: ON LS Fc 80 Hz Gain 3 dB Q .7','Filter 12: ON PK Fc 25000 Hz Gain 2 dB Q 1','Filter 12: ON PK Fc 100 Hz Gain 99 dB Q 1','Filter 12: ON PK Fc 100 Hz Gain 0 dB Q 0','Channel: L','Preamp: -1 dB','Filter 1: OFF'])assert.throws(()=>parseAutoEQ(profile+'\n'+line));
assert.throws(()=>parseAutoEQ(Array.from({length:MAX_PROFILE_BANDS+1},(_,i)=>'Filter '+(i+1)+': ON PK Fc 100 Hz Gain -1 dB Q 1').join('\n')),/At most/);
console.log('AutoEQ strict parser: 10 decimal bands, preamp, explicit disabled filter, unsupported shelf rejection, bounds, duplicate and excessive-band rejection passed.');
