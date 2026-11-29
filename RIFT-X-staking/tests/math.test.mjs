import {test} from 'node:test';
import assert from 'node:assert/strict';
// Independent BigInt reference model; these tests do not execute the Rust binary.
const DEN=31536000n*10000n,END=1796497200n;
const fee=a=>a/100n;
const boost=(c,cap)=>{const x=c/1000n;return x<1n?1n:x>cap?cap:x};
const ceil=(a,b)=>(a+b-1n)/b;
const res=(n,m,t)=>ceil(n*3000n*m*t,DEN);
const min=(a,p,d)=>a*p>=20n*10n**12n*10n**d;
function settle(q,t){const until=t<END?t:END; if(until<=q.last)return;const n=q.principal*3000n*q.mult*(until-q.last)+q.rem;q.accrued+=n/DEN;q.rem=n%DEN;q.last=until;assert(q.accrued<=q.reserved);}
test('thresholds and hard multiplier cap',()=>{for(const [c,m] of [[0n,1n],[1000n,1n],[1999n,1n],[2000n,2n],[3000n,3n],[4000n,4n],[1000000n,10n]])assert.equal(boost(c,10n),m)});
test('20 USDT gross, base units and fee',()=>{const p=200000000n;assert(min(100000000000n,p,6n));assert(!min(99999999999n,p,6n));assert.equal(fee(100000000000n),1000000000n);assert.equal(fee(99n),0n)});
test('30% annualized and no earnings beyond end',()=>{const q={principal:1000000000n,mult:1n,last:END-86400n,rem:0n,accrued:0n,reserved:1000000000n};settle(q,END+10000n);assert.equal(q.accrued,1000000000n*3000n*86400n/DEN);const old=q.accrued;settle(q,END+500000n);assert.equal(q.accrued,old)});
test('boost is prospective and repeated settles preserve fractions',()=>{const q={principal:1000000000n,mult:1n,last:END-200n,rem:0n,accrued:0n,reserved:1000000000n};settle(q,END-100n);q.mult=3n;for(let i=99n;i>=0n;i--)settle(q,END-i);assert.equal(q.accrued,1000000000n*3000n*400n/DEN)});
test('reserve worst-case under multiple deposits, boosts and claims',()=>{let seed=12345678n;const rand=n=>{seed=(1103515245n*seed+12345n)%2147483648n;return seed%n};for(let k=0;k<500;k++){let q={principal:0n,mult:1n,last:END-600000n,rem:0n,accrued:0n,reserved:0n};let claims=0n,allocated=0n,t=q.last;for(let j=0;j<20;j++){t+=rand(30000n);settle(q,t);if(t>=END)break;const n=rand(100000000000n)+1n;const r=res(n,10n,END-t);q.principal+=n;q.reserved+=r;allocated+=r;q.mult=boost(rand(200000n),10n);const c=q.accrued/2n;q.accrued-=c;q.reserved-=c;claims+=c;}settle(q,END+10000n);assert(claims+q.accrued<=allocated);assert(q.reserved>=q.accrued);assert.equal(q.reserved-q.accrued,allocated-claims-q.accrued)}});
test('reserve covers rounding even for tiny positions',()=>{assert.equal(res(1n,1n,1n),1n);assert.equal(res(1000000n,10n,31536000n),3000000n)});
