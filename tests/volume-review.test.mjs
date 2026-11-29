import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeCents,calloutLink,modeledBoost} from '../engines/volume-review.mjs';
const mint='5Xh7zwR5KgKMXwaN74DpCCnuUrKD9jvU7RGxe9fkpump',id='af430f26-1df3-41fd-9d37-3db193a71ae7',link='https://pump.fun/callouts/'+mint+'/'+id;
test('exact volume thresholds including $46',()=>{
 for(const [usd,level,apr,next] of [['0','1','30','20'],['19.99','1','30','20'],['20','2','60','30'],['46','4','120','50'],['50','5','150','60'],['10000','1000','30000','10010']]){
 const r=modeledBoost(volumeCents(usd));assert.equal(r.multiplier,level);assert.equal(r.potentialAPR,apr);assert.equal(r.nextUSD,next);}
 for(const n of ['-1','1e3','1.001','NaN','',null])assert.throws(()=>volumeCents(n));
});
test('only canonical official mint callout links accepted',()=>{
 assert.equal(calloutLink(link+'?foo=bar',mint).url,link);
 for(const u of [link.replace('pump.fun','evil.com'),link.replace('https:','http:'),link.replace(mint,'So11111111111111111111111111111111111111112'),link+'/extra',link.replace(id,'invalid'),link.replace('pump.fun','evil.com@pump.fun')])assert.throws(()=>calloutLink(u,mint));
});
