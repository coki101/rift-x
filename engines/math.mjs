export function fee(n){if(typeof n!=="bigint"||n<=0n)throw Error("Invalid amount");return n/100n;}

export function boost(cents,cap){if(typeof cents!=="bigint"||cents<0n||!Number.isInteger(cap)||cap<1||cap>100)throw Error("Invalid boost");return Number(cents/1000n<1n?1n:cents/1000n>BigInt(cap)?BigInt(cap):cents/1000n);}

export function units(value){if(typeof value!=="string"||!/^(0|[1-9]\d{0,14})(\.\d{1,6})?$/.test(value))throw Error("Invalid token amount (max 6 decimals)");const [a,b=""]=value.split(".");return BigInt(a)*1000000n+BigInt(b.padEnd(6,"0"));}

export function fmt(n){const a=BigInt(n);return String(a/1000000n)+"."+String(a%1000000n).padStart(6,"0");}

export function accrue(p,now,end){const t=Math.min(now,end);if(!Number.isSafeInteger(t)||t<p.last)throw Error("Invalid clock");const denominator=3153600000000n;const numerator=p.principal*BigInt(p.multiplier*30)*BigInt(t-p.last)+p.remainder;return {...p,claim:p.claim+numerator/denominator,remainder:numerator%denominator,last:t};}

export function apply(p,kind,n,now,end,priceMicro){const q=accrue(p,now,end);const f=fee(n),net=n-f;if(kind==="stake"){if(now>=end||n>q.balance||n*priceMicro<20000000n*1000000n)throw Error("Deposit unavailable or below 20 USD equivalent");q.balance-=n;q.principal+=net;}else if(kind==="claim"){if(n>q.claim)throw Error("Insufficient rewards");q.claim-=n;q.balance+=net;}else if(kind==="unstake"){if(now<end||n>q.principal)throw Error("Capital locked or insufficient");q.principal-=n;q.balance+=net;}else throw Error("Unknown action");return {position:q,gross:n,fee:f,net};}
