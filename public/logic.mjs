export function multiplier(earnings,step=10,cap=null){const n=Math.max(1,Math.floor(Math.max(0,Number(earnings)||0)/step));return cap===null?n:Math.min(n,cap);}
export function countdown(target, now=Date.now()){let s=Math.max(0,Math.floor((new Date(target).getTime()-now)/1000));if(!Number.isFinite(s))s=0;return {days:Math.floor(s/86400),hours:Math.floor(s/3600)%24,minutes:Math.floor(s/60)%60,seconds:s%60,ended:s===0};}
export function quote(amount,price,apr,feeBps=100,min=20){const a=Number(amount),p=Number(price);if(!Number.isFinite(a)||a<=0||!Number.isFinite(p)||p<=0)return null;const fee=a*feeBps/10000,net=a-fee;return {amount:a,fee,net,value:a*p,annual:net*apr/100,valid:a*p>=min};}
export function isAddress(s){return typeof s==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);}
