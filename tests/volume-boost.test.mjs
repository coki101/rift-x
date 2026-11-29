import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeBoost} from '../public/logic.mjs';
test('volume thresholds and uncapped modeled APR',()=>{
 for(const [usd,level,apr,next] of [['0',1n,30n,20n],['10',1n,30n,20n],['19.99',1n,30n,20n],['20',2n,60n,30n],['29.99',2n,60n,30n],['30',3n,90n,40n],['40',4n,120n,50n],['50',5n,150n,60n],['100',10n,300n,110n],['10000',1000n,30000n,10010n],['1000000',100000n,3000000n,1000010n]]){
 assert.deepEqual(volumeBoost(usd),{level,apr,nextUSD:next});
 }
 for(const invalid of ['','-1','abc','NaN','20.001','Infinity'])assert.equal(volumeBoost(invalid),null);
});
