// Shared premium RIFT Vault review. All financial values are supplied by the
// application or an exact backend quote; this module never signs or sends funds.
const actions=Object.freeze({
 stake:{title:'STAKE RIFTX',eyebrow:'01 / DEPOSIT',description:'Allocate RIFTX to your staking position.',balance:'Wallet balance',destination:'Principal Vault',verb:'Stake amount',icon:'M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5'},
 unstake:{title:'UNSTAKE RIFTX',eyebrow:'02 / WITHDRAWAL',description:'Return unlocked principal to your connected wallet.',balance:'Staked principal',destination:'Your wallet',verb:'Withdraw amount',icon:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'},
 claim:{title:'CLAIM REWARDS',eyebrow:'03 / REWARDS',description:'Collect your available RIFTX rewards.',balance:'Claimable rewards',destination:'Your wallet',verb:'Claim amount',icon:'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C3 9 4 0 9 4l3 5c9 0 8-9 3-5Z'},
 compound:{title:'COMPOUND REWARDS',eyebrow:'04 / REINVEST',description:'Add available rewards to your staking principal.',balance:'Claimable rewards',destination:'Principal Vault',verb:'Reinvest amount',icon:'M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 2M19 16a8 8 0 0 1-13 3l-2-2'}
});
export function decimalUnits(value,decimals=9){
 const match=/^(0|[1-9]\d{0,19})(?:\.(\d{1,9}))?$/.exec(String(value));
 if(!match||!Number.isInteger(decimals)||decimals<0||decimals>9||(match[2]||'').length>decimals)return null;
 const n=BigInt(match[1])*10n**BigInt(decimals)+BigInt((match[2]||'').padEnd(decimals,'0')||'0');
 return n<=18446744073709551615n?n:null;
}
export function normalizedAmount(value,decimals=9){
 if(value==null||!Number.isFinite(Number(value))||Number(value)<0)return null;
 if(decimalUnits(String(value),decimals)!==null)return String(value);
 if(typeof value!=='number'||!Number.isSafeInteger(Math.floor(value*10**decimals)))return null;
 const n=Math.floor(value*10**decimals);
 return (n/10**decimals).toFixed(decimals).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
}
export function formatLamports(value){
 if(!/^\d+$/.test(String(value)))return '—';
 const n=BigInt(value);return (n/1000000000n).toString()+'.'+(n%1000000000n).toString().padStart(9,'0');
}
function element(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
export function createVaultReview(kind,options={}){
 const spec=actions[kind];if(!spec)throw Error('Unknown vault action');
 const root=element('div','vault-review vault-review--'+kind);
 // Only static, locally authored markup is used here. Wallet/quote values use textContent.
 root.innerHTML=`<div class="vr-hero"><div class="vr-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${spec.icon}"/></svg></div><div><span class="vr-eyebrow">RIFT VAULT / ${spec.eyebrow}</span><h3>${spec.title}</h3><p>${spec.description}</p></div><img class="vr-crystal" src="/assets/staking-crystal.webp" alt=""></div>
 <div class="vr-status"><span class="vr-dot"></span><b data-vr="state">Checking vault</b><span class="vr-network"><i class="sol-icon"></i> SOLANA</span></div>
 <div class="vr-field"><div class="vr-field-top"><label for="vault-review-amount">${spec.verb}</label><span>${spec.balance}: <b data-vr="balance">—</b></span></div>
 <div class="vr-amount"><img src="/assets/logo.svg" alt=""><input id="vault-review-amount" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00"><b>RIFTX</b><button type="button" class="vr-max">MAX</button></div><div class="vr-field-bottom"><span data-vr="usd">USD value unavailable</span><span data-vr="minimum"></span></div></div>
 <div class="vr-metrics"><div><small>BASE APR</small><strong data-vr="apr">30%</strong></div><div><small>ACTIVE BOOST</small><strong data-vr="boost">×1</strong></div><div><small>UNLOCK DATE (UTC)</small><strong data-vr="unlock">—</strong></div></div>
 <div class="vr-summary"><div class="vr-summary-title"><h4>Transaction breakdown</h4><span data-vr="quote-tag">ESTIMATE</span></div><dl>
 <div><dt>RIFTX amount</dt><dd data-vr="gross">—</dd></div><div><dt>Destination</dt><dd>${spec.destination}</dd></div>
 <div><dt>Platform fee · 1%</dt><dd data-vr="fee">Quoted in SOL</dd></div><div><dt>Network fee</dt><dd data-vr="network">At quote</dd></div>
 <div class="vr-total"><dt>Total SOL required</dt><dd data-vr="total">At quote</dd></div></dl><div class="vr-treasury" hidden><span>Fee recipient · Treasury</span><code data-vr="treasury"></code></div></div>
 <div class="vr-notice"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3 4 7v5c0 5 8 9 8 9s8-4 8-9V7l-8-4Z"/><path d="m9 12 2 2 4-4"/></svg><p data-vr="notice"></p></div>
 <p class="vr-feedback" role="status" aria-live="polite" hidden></p><button class="btn vr-action" type="button"><span class="vr-action-label">GET EXACT SOL FEE</span><span aria-hidden="true">→</span></button>
 <div class="vr-foot"><span>PHANTOM SIGNATURE REQUIRED</span><span>NO PRIVATE KEYS</span></div>`;
 const find=k=>root.querySelector('[data-vr="'+k+'"]'),input=root.querySelector('input'),max=root.querySelector('.vr-max'),button=root.querySelector('.vr-action'),feedback=root.querySelector('.vr-feedback');
 let balance=null,decimals=9,price=null,enabled=false,locked=false,initial=options.amount||'';
 const set=(key,v)=>{find(key).textContent=v;};
 function refresh(){
  const raw=input.value.trim(),n=decimalUnits(raw,decimals),available=balance===null?null:decimalUnits(balance,decimals);
  const number=Number(raw),usd=raw&&n!==null&&price>0&&Number.isFinite(number*price)?number*price:null;
  set('usd',usd===null?'USD value unavailable':'≈ $'+usd.toLocaleString('en-US',{maximumFractionDigits:2}));
  set('gross',n===null||n===0n?'—':raw+' RIFTX');
  set('minimum',kind==='stake'?'Min. $'+(options.minimum||20)+' equivalent':'');
  const invalid=raw&&(n===null?'Enter a valid amount with at most '+decimals+' decimal places.':n===0n?'Amount must be greater than zero.':available!==null&&n>available?'Amount exceeds available balance.':kind==='stake'&&usd!==null&&usd<(options.minimum||20)?'Minimum stake is 
  max.disabled=locked||!enabled||balance===null;
  input.disabled=locked||!enabled;
 }
 function status(label,tone='neutral'){set('state',label);root.dataset.status=tone;}
 function notice(v){set('notice',v);}
 function message(v,tone='neutral'){feedback.textContent=v||'';feedback.hidden=!v;feedback.dataset.tone=tone;}
 function label(v){root.querySelector('.vr-action-label').textContent=v;}
 function update(data){
  if(data.decimals!==undefined)decimals=data.decimals;
  balance=normalizedAmount(data.balance,decimals);price=Number.isFinite(data.price)&&data.price>0?data.price:null;
  set('balance',balance===null?'—':balance+' RIFTX');set('apr',data.apr===undefined?'30%':String(data.apr)+'%');
  set('boost',data.multiplier===undefined?'×1':'×'+data.multiplier);
  set('unlock',data.unlock||'—');enabled=Boolean(data.enabled);
  if(!input.value&&data.fillBalance&&balance!==null)input.value=balance;
  status(data.status||'Ready for review',data.tone||'neutral');notice(data.notice||'Review your amount and the exact SOL fees before signing.');
  refresh();
 }
 input.value=initial;
 input.addEventListener('input',()=>{message('');refresh();if(input.getAttribute('aria-invalid')==='true')message('Check the amount, available balance and minimum stake.','error');});
 max.addEventListener('click',()=>{if(balance!==null){input.value=balance;message('');refresh();}});
 function quote(order){
  input.value=order.gross;locked=true;input.disabled=true;max.disabled=true;
  set('quote-tag','EXACT QUOTE');set('gross',order.gross+' RIFTX');
  set('fee',formatLamports(order.feeLamports)+' SOL');set('network',formatLamports(order.networkFeeLamports)+' SOL');
  set('total',formatLamports(BigInt(order.feeLamports)+BigInt(order.networkFeeLamports))+' SOL');
  set('treasury',order.solFee.destination);root.querySelector('.vr-treasury').hidden=false;
  status('Quote ready','ready');notice(kind==='stake'?'The full RIFTX amount is credited only after finality. SOL fees are paid separately.':'The platform fee and payout execute together. Both your signature and operator approval are required before the quote expires.');
  label(kind==='stake'?'CONFIRM IN PHANTOM':'AUTHORIZE IN PHANTOM');
  message('Quote expires at '+new Date(order.expires).toLocaleTimeString('en-GB',{timeZone:'UTC'})+' UTC. Review before signing.');
 }
 return {root,button,input,update,quote,status,notice,message,label,refresh,amount:()=>input.value.trim(),lock(){locked=true;input.disabled=true;max.disabled=true;},setEnabled(value){enabled=Boolean(value);refresh();}};
}
+(options.minimum||20)+' equivalent.':'');
  input.setAttribute('aria-invalid',String(Boolean(invalid)));if(!locked)button.disabled=!enabled||n===null||n===0n||Boolean(invalid);
  max.disabled=locked||!enabled||balance===null;
  input.disabled=locked||!enabled;
 }
 function status(label,tone='neutral'){set('state',label);root.dataset.status=tone;}
 function notice(v){set('notice',v);}
 function message(v,tone='neutral'){feedback.textContent=v||'';feedback.hidden=!v;feedback.dataset.tone=tone;}
 function label(v){root.querySelector('.vr-action-label').textContent=v;}
 function update(data){
  if(data.decimals!==undefined)decimals=data.decimals;
  balance=normalizedAmount(data.balance,decimals);price=Number.isFinite(data.price)&&data.price>0?data.price:null;
  set('balance',balance===null?'—':balance+' RIFTX');set('apr',data.apr===undefined?'30%':String(data.apr)+'%');
  set('boost',data.multiplier===undefined?'×1':'×'+data.multiplier);
  set('unlock',data.unlock||'—');enabled=Boolean(data.enabled);
  if(!input.value&&data.fillBalance&&balance!==null)input.value=balance;
  status(data.status||'Ready for review',data.tone||'neutral');notice(data.notice||'Review your amount and the exact SOL fees before signing.');
  refresh();
 }
 input.value=initial;
 input.addEventListener('input',()=>{message('');refresh();});
 max.addEventListener('click',()=>{if(balance!==null){input.value=balance;message('');refresh();}});
 function quote(order){
  locked=true;input.disabled=true;max.disabled=true;
  set('quote-tag','EXACT QUOTE');set('gross',order.gross+' RIFTX');
  set('fee',formatLamports(order.feeLamports)+' SOL');set('network',formatLamports(order.networkFeeLamports)+' SOL');
  set('total',formatLamports(BigInt(order.feeLamports)+BigInt(order.networkFeeLamports))+' SOL');
  set('treasury',order.solFee.destination);root.querySelector('.vr-treasury').hidden=false;
  status('Quote ready','ready');notice(kind==='stake'?'The full RIFTX amount is credited only after finality. SOL fees are paid separately.':'The platform fee and payout execute together. Both your signature and operator approval are required before the quote expires.');
  label(kind==='stake'?'CONFIRM IN PHANTOM':'AUTHORIZE IN PHANTOM');
  message('Quote expires at '+new Date(order.expires).toLocaleTimeString('en-GB',{timeZone:'UTC'})+' UTC. Review before signing.');
 }
 return {root,button,input,update,quote,status,notice,message,label,refresh,amount:()=>input.value.trim(),lock(){locked=true;input.disabled=true;max.disabled=true;},setEnabled(value){enabled=Boolean(value);refresh();}};
}
