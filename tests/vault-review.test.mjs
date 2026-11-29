import test from 'node:test';
import assert from 'node:assert/strict';
import {decimalUnits,normalizedAmount,formatLamports} from '../public/vault-review.js';
test('exact staking decimal amounts',()=>{
 assert.equal(decimalUnits('100.25',6),100250000n);
 assert.equal(decimalUnits('0.000001',6),1n);
 assert.equal(decimalUnits('0.0000001',6),null);
 assert.equal(decimalUnits('18446744073709551615',0),18446744073709551615n);
 assert.equal(decimalUnits('18446744073709551616',0),null);
 for(const invalid of ['-1','1e4','Infinity','','NaN','1.2.3'])assert.equal(decimalUnits(invalid,9),null);
});
test('normalize real balance without inventing a value',()=>{
 assert.equal(normalizedAmount(null,6),null);
 assert.equal(normalizedAmount('12.340000',6),'12.340000');
 assert.equal(normalizedAmount(12.34,6),'12.34');
 assert.equal(normalizedAmount('123456789.123456789',9),'123456789.123456789');
});
test('native SOL fee displayed exactly',()=>{
 assert.equal(formatLamports('6666667'),'0.006666667');
 assert.equal(formatLamports('1000000001'),'1.000000001');
 assert.equal(formatLamports('0'),'0.000000000');
 assert.equal(formatLamports(null),'—');
});
