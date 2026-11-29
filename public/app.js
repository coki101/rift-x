import {custodyLogin,hasCustody,custodyPosition,custodyOrder,custodyReceipt,signDeposit,signPayout,custodyPayoutSignature,custodyStakeSignature,recoverCustodyPayout,clearCustody} from './custody-client.js';
import {loginOffchain,hasOffchainSession,offchainPosition,offchainOperation,calloutVolume,clearOffchainSession} from './offchain-client.js';
import {verifyCallouts} from '/callout-client.js';
import {createVaultReview,decimalUnits} from './vault-review.js';
import {CONFIG as C} from './config.js';
import {multiplier,countdown,quote,isAddress,volumeBoost} from './logic.mjs';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const fmt=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
let vaultHealth={custodyReady:C.custodyReady,custodyDiagnostic:C.custodyDiagnostic};
async function refreshVaultHealth(){try{const h=await fetchJSON('/api/health');vaultHealth={custodyReady:h.custodyReady,custodyDiagnostic:h.custodyDiagnostic};}catch{vaultHealth={custodyReady:false,custodyDiagnostic:{code:'HEALTH_UNAVAILABLE'}};}return vaultHealth;}
const state={wallet:'',price:null,balance:null,earnings:null,volumeReview:null,preview:new URLSearchParams(location.search).get('preview')==='1',history:[]};
const sample={price:.0248,balance:12500,earnings:20,total:42768930,staked:25000,claim:936};
const characters=[['nova','NOVA','Rebel Commander','The strategist who unites the Rift Resistance.'],['axel','AXEL','Dimensional Explorer','A fearless explorer across collapsing realities.'],['nexus','NEXUS','The Collapse Entity','The cosmic force behind the end of reality.']];
const timeline=[['signal','THE SIGNAL','A transmission is received from beyond reality.'],['fracture','THE FRACTURE','The Dimensional Core begins to collapse.'],['resistance','THE RESISTANCE','The Rift Resistance is formed.'],['awakening','THE AWAKENING','A new reality awakens. DEC 05, 2026']];
const files=[['transmission','TRANSMISSION 01','CONFIRMED','The first message from beyond the Rift.','The Resistance received a signal containing the date of the awakening. This is an original fictional story, not a verified game leak.'],['portal','PORTAL SURGE','SIGNAL','Massive energy spikes detected across multiple realities.','The Rift portal is unstable. Nova has recorded unusual readings in the fictional Rift universe.'],['planet','REALITY FRACTURE','CONFIRMED','Structural collapse of the current reality is accelerating.','Axel is mapping fragmented realities and searching for a safe route.'],['protocol','AWAKENING PROTOCOL','RUMOR','A final protocol that will trigger the new reality.','Nexus may know how to control the dimensional core. No official Fortnite sequel is implied.']];
function charCard(c,mini=false){return `<article class="character ${c[0]}"><img src="assets/${mini?'dashboard-':'awakening-'}${c[0]}.webp" alt="${c[1]}" loading="lazy"><div><h3>${c[1]}</h3><small>${mini?({nova:'Support',axel:'Explorer',nexus:'Threat'}[c[0]]):c[2]}</small><p>${c[3]}</p></div></article>`;}
$('#characters').innerHTML=characters.map(c=>charCard(c)).join('');$('#dashboard-characters').innerHTML=characters.map(c=>charCard(c,true)).join('');
$('#timeline').innerHTML=timeline.map((t,i)=>`<article class="panel timeline-card"><img src="assets/${t[0]}.webp" alt="" loading="lazy"><div><h3>${t[1]}</h3><p>${t[2]}</p></div></article>`).join('');
$('#files-list').innerHTML=files.map((f,i)=>`<button class="panel file-card" data-file="${i}"><img src="assets/${f[0]}.webp" alt="" loading="lazy"><div><h3>${f[1]}</h3><span class="tag ${i===1?'blue':i===3?'gold':''}">${f[2]}</span><p>${f[3]}</p></div></button>`).join('');
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),3500);}
function modal(title,content){$('#modal').classList.toggle('premium-vault',typeof content!=='string'&&content.classList?.contains('vault-review'));$('#modal-title').textContent=title;$('#modal-body').replaceChildren();if(typeof content==='string'){const p=document.createElement('p');p.textContent=content;$('#modal-body').append(p);}else $('#modal-body').append(content);if(!$('#modal').open)$('#modal').showModal();}
$('#close-modal').onclick=$('#modal-ok').onclick=()=>$('#modal').close();$('#modal').addEventListener('click',e=>{if(e.target===$('#modal'))$('#modal').close()});
$$('[data-file]').forEach(b=>b.onclick=()=>{const f=files[+b.dataset.file];modal(f[1],f[4]);});
function updateCountdown(){const t=countdown(C.unlockAt);$$('[data-countdown]').forEach(el=>{const values=[t.days,t.hours,t.minutes,t.seconds];if(!el.children.length)el.innerHTML=['DAYS','HOURS','MINUTES','SECONDS'].map(l=>`<div><b>00</b><small>${l}</small></div>`).join('');[...el.querySelectorAll('b')].forEach((b,i)=>b.textContent=String(values[i]).padStart(2,'0'));});$('[data-count-title]').textContent=t.ended?'THE NEW REALITY':'REALITY RESET INCOMING';$('#unstake').textContent=t.ended?'UNSTAKE':'🔒 UNSTAKE';$('#unstake').setAttribute('aria-disabled',String(!t.ended));}
updateCountdown();setInterval(updateCountdown,1000);
const showStat=(k,v)=>$$(`[data-stat="${k}"]`).forEach(el=>el.textContent=v);
const tokenPending=()=>!isAddress(C.mint)||C.tokenConfigured===false;
const offchainActive=()=>C.offchainTest||C.offchainMonitor;
const practiceMode=()=>!C.custodyEnabled&&new URLSearchParams(location.search).get('practice')==='1'&&!offchainActive()&&!C.stakingConfigured&&!state.preview;
const practiceKey=()=>'rift-practice-v1:'+C.mint+':'+(state.wallet||'guest');
function practiceAccount(){
  const now=Math.min(Date.now(),Date.parse(C.unlockAt));
  const raw=sessionStorage.getItem(practiceKey());
  const account=raw?JSON.parse(raw):{balance:12500,staked:0,claim:0,volume:0,time:now};
  const years=Math.max(0,now-account.time)/31536000000;
  account.claim+=account.staked*years*C.baseAPR/100*multiplier(account.volume);
  account.time=now;
  return account;
}
function savePractice(account){sessionStorage.setItem(practiceKey(),JSON.stringify(account));}
function practiceTrade(kind){
  const a=practiceAccount(),price=state.price||sample.price;
  const gross=kind==='stake'?Number($('#amount').value):kind==='claim'?a.claim:a.staked;
  if(kind==='unstake'&&!countdown(C.unlockAt).ended)return modal('CAPITAL LOCKED','Principal unlocks December 5, 2026 at 19:00 UTC.');
  if(kind==='stake'&&countdown(C.unlockAt).ended)return modal('STAKING CLOSED','The deposit period has ended.');
  if(!Number.isFinite(gross)||gross<=0)return modal('AMOUNT REQUIRED','Enter an amount or check your available position.');
  if(kind==='stake'&&(gross>a.balance||gross*price<C.minimumUSDT))return modal('CHECK AMOUNT','The amount must fit your practice balance and meet the $20 minimum.');
  const net=gross*(1-C.feeBps/10000);
  const box=document.createElement('div'),text=document.createElement('p'),button=document.createElement('button');
  text.textContent='Practice balance only · No wallet transfer. Gross '+fmt(gross,8)+' · Fee '+fmt(gross-net,8)+' · Net '+fmt(net,8)+' RIFTX.';
  button.className='btn gold';button.textContent='Confirm '+kind;box.append(text,button);
  const key=practiceKey();
  button.onclick=()=>{
    if(key!==practiceKey()||!practiceMode())return modal('ACCOUNT CHANGED','Review this operation again.');
    const current=practiceAccount();
    if(kind==='stake'){if(current.balance<gross||countdown(C.unlockAt).ended)return;current.balance-=gross;current.staked+=net;}
    else if(kind==='claim'){current.claim-=gross;current.balance+=net;}
    else {current.staked-=gross;current.balance+=net;}
    savePractice(current);$('#modal').close();render();toast('Practice position updated');
  };
  modal(kind.toUpperCase()+' REVIEW',box);
}
function render(){const practice=practiceAccount(),local=practiceMode();const p=state.preview?sample.price:C.offchainTest?0.025:(state.price||(local?sample.price:null)),b=state.preview?sample.balance:C.offchainTest?(state.position?Number(state.position.balance):null):(local?practice.balance:state.balance),e=state.preview?sample.earnings:(state.earnings??state.position?.publishedEarnings??null),m=state.preview?multiplier(e,C.boostStepUSD,C.maxMultiplier):(local?multiplier(practice.volume):state.position?.multiplier??1),apr=m*C.baseAPR;
showStat('price',p!==null?(C.offchainTest&&!state.preview?'TEST $':'$')+fmt(p,10):'—');showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier',C.offchainMonitor&&!C.custodyEnabled&&!state.preview?('—'):'x'+m);showStat('apr',C.offchainMonitor&&!C.custodyEnabled&&!state.preview?('—'):apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
// Manual volume reviews are separate from Pump.fun payout receipts and actual APR.
const volumeReview=state.preview?null:state.volumeReview,reviewed=volumeReview?.reviewed;
$('#boost-progress').textContent=tokenPending()?'Awaiting token launch':!state.wallet?'Connect your wallet':reviewed?'$'+reviewed.volumeUSD+' · Operator-reviewed':volumeReview?.status==='PENDING'?'$'+volumeReview.reportedUSD+' · Pending review':volumeReview?.status==='REJECTED'?'Review rejected':'Trading volume not yet verified';
$('#next-boost').textContent=reviewed?'Model: ×'+reviewed.multiplier+' · '+reviewed.potentialAPR+'% potential APR':'Live boosts not enabled';
$('#progress-fill').style.width='0%';
const q=quote($('#amount').value,p,apr,C.custodyEnabled&&!state.preview&&!local?0:C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=tokenPending()&&!state.preview&&!local?'AWAITING TOKEN LAUNCH · Staking opens after the official RIFTX mint and custody checks.':state.preview?'Illustrative preview — transactions disabled.':C.custodyEnabled?(vaultHealth.custodyReady?(state.position?.paused===false?'CENTRALIZED CUSTODY · 1% fee in SOL. Payouts require operator approval. Base APR only.':'CUSTODY VAULT · Sign in to check status. No deposits while paused.'):'CUSTODY NOT CONFIGURED · Do not send funds.'):C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.offchainMonitor?(C.offchainReady?'LIVE CALLOUT MONITOR · Staking deposits and withdrawals are not available.':'Monitoring temporarily unavailable · Staking closed.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':local?'Practice balance · Local operations only.':'Staking unavailable · No deposits accepted.';
$('#chart-value').textContent=p?'$'+fmt(p,10):'—';drawChart();}
function drawChart(){
  const points=state.preview?[.012,.0127,.0124,.0133,.0131,.0148,.0141,.0139,.0152,.016,.0157,.0173,.0164,.0182,.0186,.018,.0203,.021,.0204,.0221,.023,.0248]:state.history.map(item=>item.price);
  const ready=points.length>=2, first=points[0];
  const series=ready?points.map(price=>(price/first-1)*100):[];
  const high=Math.max(1,...series),low=Math.min(0,...series);
  const labels=document.querySelectorAll('.growth-axis span');
  labels.forEach((label,i)=>label.textContent=ready?fmt(high-(high-low)*i/2,1)+'%':'—');
  $('#chart-value').textContent=ready?(series.at(-1)>=0?'+':'')+fmt(series.at(-1))+'%':'—';
  $('#chart-note').textContent=state.preview?'Illustrative series':ready?'Since first observation':'Waiting for price observations';
  if(!ready){$('#chart-line').removeAttribute('d');$('#chart-area').removeAttribute('d');return;}
  const line=series.map((v,i)=>(i?'L':'M')+(640*i/(series.length-1))+' '+(150-140*(v-low)/(high-low))).join(' ');
  $('#chart-line').setAttribute('d',line);
  $('#chart-area').setAttribute('d',line+' L640 160 L0 160 Z');
}
$('#amount').addEventListener('input',render);$('#max').onclick=()=>{const b=state.preview?sample.balance:C.offchainTest?(state.position?Number(state.position.balance):null):practiceMode()?practiceAccount().balance:state.balance;if(b===null)return toast('Connect a wallet and configure the token first.');$('#amount').value=b;render();};
async function stakingData(wallet, fields={}){
  const response=await fetch('/api/staking?'+new URLSearchParams({owner:wallet,...fields}));
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Pool unavailable');
  return data;
}
async function refreshPosition(){
  const wallet=state.wallet,revision=++positionRevision;
  if(!wallet||state.preview)return;
  if(C.custodyEnabled){if(!hasCustody(wallet))return;try{const p=await custodyPosition(wallet);if(revision===positionRevision&&wallet===state.wallet)state.position=p;}catch{if(revision===positionRevision&&wallet===state.wallet)state.position=null;}render();return;}
  if(offchainActive()){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+(C.offchainMonitor?' · Monitoring only':' · Test APR only');}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if((tokenPending()&&!practiceMode())||state.preview||C.custodyEnabled)return custodyTrade(kind);
  if(C.offchainMonitor&&!state.preview)return modal('RIFT VAULT NOT ACTIVE','Callout monitoring is available. Real staking, rewards and withdrawals remain disabled until custody and reserves have been verified. Do not send funds.');
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingConfigured||!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT OFFLINE','The custody engine is disabled or not configured on the server. No deposits are accepted. Contact the operator.');
  const wallet=state.wallet;
  if(!wallet)return modal('CONNECT WALLET','Connect Phantom to manage your position.');
  if(kind==='unstake'&&!countdown(C.unlockAt).ended)return modal('CAPITAL LOCKED','Principal unlocks on December 5, 2026 at 19:00 UTC.');
  const amount=kind==='stake'?$('#amount').value:state.position?.[kind==='claim'?'claim':'staked'];
  if(!amount||Number(amount)<=0)return modal('AMOUNT REQUIRED','No positive amount is available for this operation.');
  try{
    const review=await stakingData(wallet,{action:kind,amount});
    if(wallet!==state.wallet||state.preview)return;
    const box=document.createElement('div'),button=document.createElement('button');
    for(const [label,value] of [['Gross',review.gross],['Fee',review.fee],['Net',review.net]]){
      const row=document.createElement('p');row.textContent=label+' · '+value+' $RIFTX';box.append(row);
    }
    button.className='btn gold';button.textContent='Confirm in Phantom';box.append(button);
    button.onclick=async()=>{
      if(sending||wallet!==provider()?.publicKey?.toString()||state.preview)return;
      sending=true;button.disabled=true;
      try{
        if(!window.solanaWeb3)await new Promise((resolve,reject)=>{
          const script=document.createElement('script');script.src='/wallet-sdk.js';script.onload=resolve;script.onerror=()=>reject(Error('Wallet SDK unavailable'));document.head.append(script);
        });
        if(wallet!==provider()?.publicKey?.toString()||state.preview)throw Error('Wallet changed');
        const tx=solanaWeb3.Transaction.from(Uint8Array.from(atob(review.wire),c=>c.charCodeAt(0)));
        const receipt=await provider().signAndSendTransaction(tx);
        modal('TRANSACTION SUBMITTED','Signature: '+receipt.signature);
        refreshPosition();refreshBalance();
      }catch(e){modal('TRANSACTION STATUS',e.message);}finally{sending=false;}
    };
    modal(kind.toUpperCase()+' REVIEW',box);
  }catch(e){modal('POOL UNAVAILABLE',e.message);}
}
async function ensureCustody(){
 if(tokenPending())throw Error('RIFTX token has not launched. No deposits are accepted.');
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 await refreshVaultHealth();
 if(wallet!==state.wallet||state.preview)throw Error('Wallet changed');
 if(!vaultHealth.custodyReady){
  const code=vaultHealth.custodyDiagnostic?.code||'UNKNOWN';
  const hints={DB_REQUIRED:'PostgreSQL connection is not configured.',DB_CONNECTION_FAILED:'PostgreSQL connection failed.',DB_SCHEMA_FAILED:'PostgreSQL schema initialization failed.',DB_WALLET_MISMATCH:'The stored custody configuration differs from the current wallet configuration.',WALLET_CONFIG_INVALID:'Wallet addresses are missing, invalid or conflict with environment variables.',RPC_UNAVAILABLE:'Solana RPC is unavailable.',RPC_CONFIG_INVALID:'Solana RPC configuration is invalid.',RPC_WRONG_NETWORK:'Solana RPC is not connected to mainnet.',MINT_NOT_FOUND:'The configured token mint was not found on Solana.',MINT_EXTENSIONS_UNSUPPORTED:'The configured token has unsupported extensions or authorities.',PRINCIPAL_ATA_MISSING:'Principal wallet has no associated RIFTX token account.',REWARDS_ATA_MISSING:'Rewards wallet has no associated RIFTX token account.',TREASURY_ATA_MISSING:'Treasury wallet has no associated RIFTX token account.',MODE_CONFLICT:'Test and custody settings conflict.'};
  throw Error('Vault unavailable ['+code+']. '+(hints[code]||'The operator must review the server logs.')+' Do not send funds.');
 }
 if(!hasCustody(wallet)){const p=await custodyLogin(provider());if(wallet!==state.wallet)throw Error('Wallet changed');state.position=p;render();}
 return wallet;
}
// Every action opens its dedicated review even before launch. The controls
// only become actionable after the existing server-side safety gates pass.
async function custodyTrade(kind){
 if(sending)return toast('A transaction is already being reviewed.');
 const wallet=state.wallet,initial=kind==='stake'?$('#amount').value:'';
 const view=createVaultReview(kind,{amount:initial,minimum:C.minimumUSDT});
 const {root,button}=view,alive=()=>root.isConnected&&$('#modal').open;
 const unlock=new Date(C.unlockAt).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
 const setView=(patch={})=>view.update({balance:kind==='stake'?state.balance:state.position?.[kind==='unstake'?'staked':'claim'],price:state.price,decimals:state.position?.decimals??9,apr:30,multiplier:1,unlock,fillBalance:kind!=='stake',...patch});
 modal('RIFT VAULT',root);
 const blocked=(status,notice)=>{setView({enabled:false,status,tone:'blocked',notice});view.label(status.toUpperCase());};
 if(state.preview){setView({balance:null,price:null,fillBalance:false,enabled:false,status:'Design preview',tone:'blocked',notice:'Illustrative interface only. No transactions or financial balances are available in preview.'});view.label('DESIGN PREVIEW');return;}
 if(tokenPending()){blocked('Awaiting token launch','The official RIFTX mint is not configured. This review is available before launch, but no deposits, rewards or withdrawals can be executed.');return;}
 await refreshVaultHealth();if(!alive()||wallet!==state.wallet||state.preview)return;
 if(!C.custodyEnabled||!vaultHealth.custodyReady){const code=vaultHealth.custodyDiagnostic?.code||'UNKNOWN';blocked('Vault unavailable','The custody engine is not ready. No funds are accepted. '+code+(vaultHealth.custodyDiagnostic?.retryScheduled?' · Automatic recovery scheduled.':'') );view.label('RETRY CONNECTION');button.disabled=false;button.onclick=()=>custodyTrade(kind);return;}
 if(kind==='unstake'&&!countdown(C.unlockAt).ended){blocked('Capital locked','Principal unlocks '+new Date(C.unlockAt).toUTCString()+'.');return;}
 if(['stake','compound'].includes(kind)&&countdown(C.unlockAt).ended){blocked('Staking period closed','The configured staking period has ended.');return;}
 // First action authenticates the wallet; opening the modal itself does not request a signature.
 let authenticated=false,order=null,submitted=null,signedWire=null,attempted=false,id=null,amount=null;
 async function checkAccess(){
  const current=await ensureCustody();
  if(!alive()||current!==state.wallet||state.preview)return false;
  if(!state.position){const p=await custodyPosition(current);if(!alive()||current!==state.wallet||state.preview)return false;state.position=p;}
  if(state.position.paused){blocked('Vault paused',state.position.reason||'No new orders accepted while the vault is paused.');return false;}
  authenticated=true;
  setView({enabled:true,status:'Ready for review',tone:'ready',notice:kind==='stake'?'Deposit your full RIFTX amount. The 1% platform fee and network fee are paid separately in SOL.':'Your full RIFTX amount is retained. The SOL fee and token transfer execute together after both signatures.'});
  view.label('GET EXACT SOL FEE');return true;
 }
 function feedback(error){view.message(error?.message||String(error),'error');view.status('Review required','blocked');}
 function pending(){view.status('Awaiting finality','neutral');view.label('CHECK FINALITY');view.button.disabled=false;}
 async function checkFinality(){
  const result=await custodyReceipt(wallet,id,submitted);
  if(!alive())return;
  if(result.status==='FINALIZED'){view.status('Transaction finalized','ready');view.message('Confirmed on Solana: '+submitted,'success');view.label('COMPLETED');view.button.disabled=true;await refreshPosition();refreshBalance();}
  else{view.message('Transaction '+submitted+' · '+result.status);pending();}
 }
 // A wallet must be connected using the normal Phantom flow.
 if(!wallet){
  setView({enabled:false,status:'Wallet not connected',notice:'Connect Phantom to load your balance and prepare a transaction.'});
  view.label('CONNECT PHANTOM');button.disabled=false;
  button.onclick=()=>{$('#modal').close();$('#wallet').click();};
  return;
 }
 if(hasCustody(wallet)&&state.position?.paused===true){blocked('Vault paused',state.position.reason||'No new orders accepted while paused.');return;}
 if(hasCustody(wallet)&&state.position&&!state.position.paused){
  authenticated=true;
  setView({enabled:true,status:'Ready for review',tone:'ready'});
 }else{
  setView({enabled:false,status:'Authentication required',notice:'Sign a one-time authentication message to load your real vault position. This does not transfer funds.'});
  view.label('AUTHENTICATE WALLET');button.disabled=false;
 }
 button.onclick=async()=>{
  if(sending||!alive()||wallet!==state.wallet||state.preview)return;
  sending=true;button.disabled=true;
  try{
   if(!authenticated){await checkAccess();return;}
   if(submitted){await checkFinality();return;}
   if(!order){
    if(!id){amount=view.amount();const n=decimalUnits(amount,state.position?.decimals??9);if(n===null||n<=0n)throw Error('Enter a valid positive RIFTX amount.');id=crypto.randomUUID();view.lock();}
    const n=decimalUnits(amount,state.position?.decimals??9);
    view.status('Fetching live quote','neutral');view.label('GETTING EXACT FEE');
    const result=await custodyOrder(wallet,id,kind,amount);
    if(!alive()||wallet!==state.wallet||state.preview)return;
    if(result.id!==id||result.mint!==C.mint||!result.wire||result.feeCurrency!=='SOL'||decimalUnits(result.gross,result.decimals)!==n||!/^\d+$/.test(String(result.feeLamports))||!/^\d+$/.test(String(result.networkFeeLamports))||!isAddress(result.solFee?.destination)||!Number.isFinite(result.expires))throw Error('Invalid quote. Review vault history before retrying.');
    order=result;view.quote(order);button.disabled=false;return;
   }
   if(Date.now()>order.expires){view.status('Quote expired','blocked');view.label('QUOTE EXPIRED');view.message('Close this review and check Vault History before requesting again.','error');return;}
   view.status('Waiting for Phantom','neutral');view.label('CHECK YOUR WALLET');
   if(kind!=='stake'){
    if(!signedWire)signedWire=await signPayout(provider(),wallet,order);
    if(wallet!==state.wallet||state.preview)throw Error('Wallet changed; check the order before retrying.');
    const r=await custodyPayoutSignature(wallet,id,signedWire);
    if(alive()){view.status('Awaiting operator approval','ready');view.label('REQUEST AUTHORIZED');view.message('Order '+id+' · '+r.status+'. No platform fee has been transferred yet. The operator must co-sign before expiry.');button.disabled=true;}
    await refreshPosition();return;
   }
   if(attempted&&!signedWire)throw Error('Deposit already attempted. Check wallet history; never send twice.');
   attempted=true;if(!signedWire)signedWire=await signDeposit(provider(),wallet,order);
   if(wallet!==state.wallet||state.preview)throw Error('Wallet changed; check the order before retrying.');
   const result=await custodyStakeSignature(wallet,id,signedWire);submitted=result.signature;
   if(alive())await checkFinality();
  }catch(e){
   if(alive()){feedback(e);if(!authenticated){view.label('AUTHENTICATE WALLET');button.disabled=false;}
    else if(submitted){view.label('CHECK FINALITY');button.disabled=false;}
    else if(!order){view.label(id?'RETRY SAME QUOTE':'GET EXACT SOL FEE');if(id)button.disabled=false;else view.refresh();}
    else if(Date.now()<=order.expires&&(!attempted||signedWire)){view.label(kind==='stake'?'CONFIRM IN PHANTOM':'AUTHORIZE IN PHANTOM');button.disabled=false;}}
  }finally{sending=false;}
 };
}
async function custodyHistory(){try{await ensureCustody();await refreshPosition();const box=document.createElement('div');for(const o of state.position?.orders||[]){const p=document.createElement('p');p.textContent=o.kind.toUpperCase()+' · '+o.gross+' RIFTX'+(o.feeSOL?' · Fee '+o.feeSOL+' SOL':'')+' · '+o.status+' · '+o.id+(o.signature?' · Finalized '+o.signature:o.submitted_signature?' · Signature '+o.submitted_signature:'');box.append(p);if((o.kind!=='stake'&&['REQUESTED','PREPARED','REVIEW'].includes(o.status))||(o.kind==='stake'&&o.status==='QUOTED'&&o.submitted_signature)){const b=document.createElement('button');b.className='btn muted';b.textContent='CHECK EXPIRED ORDER';b.onclick=async()=>{b.disabled=true;try{const r=await recoverCustodyPayout(state.wallet,o.id);if(r.status==='CANCELLED'){await refreshPosition();modal('ORDER RECOVERED',o.kind==='stake'?'The expired deposit was cancelled; no principal was credited. Check Phantom history for network fees.':'The expired payout was cancelled and the RIFTX ledger balance was restored.');}else modal('PAYOUT STATUS',r.status+' · '+(r.recovery||'Check vault history.'));}catch(e){modal('PAYOUT STATUS',e.message);}finally{b.disabled=false;}};box.append(b);}}if(!box.children.length)box.textContent='No orders yet.';modal('VAULT HISTORY',box);}catch(e){modal('VAULT HISTORY',e.message);}}
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Off-chain database unavailable');
 if(!hasOffchainSession(wallet)){const p=await loginOffchain(provider());if(wallet!==state.wallet)throw Error('Wallet changed');state.position=p;state.earnings=p.publishedEarnings;render();}
 return wallet;
}
async function offchainTrade(kind){
 try{
 const wallet=await ensureOffchain();
 if(kind==='unstake'&&!countdown(C.unlockAt).ended)return modal('CAPITAL LOCKED','Principal unlocks December 5 at 19:00 UTC.');
 const amount=kind==='stake'?$('#amount').value:state.position?.[kind==='claim'?'claim':'staked'];
 if(!amount||!Number.isFinite(Number(amount))||Number(amount)<=0)return modal('AMOUNT REQUIRED','Enter a positive test token amount.');
 const box=document.createElement('div'),p=document.createElement('p'),button=document.createElement('button');
 const gross=Number(amount);p.textContent='OFF-CHAIN TEST ONLY · Gross '+fmt(gross,6)+' · Fee '+fmt(gross*.01,6)+' · Estimated net '+fmt(gross*.99,6)+' RIFTX. No real transfer.';
 button.className='btn gold';button.textContent='Confirm test operation';box.append(p,button);
 const requestId=crypto.randomUUID();
 button.onclick=async()=>{if(sending||wallet!==state.wallet||state.preview)return;sending=true;button.disabled=true;try{const r=await offchainOperation(wallet,kind,amount,requestId);if(wallet===state.wallet){state.position=r.position;state.earnings=r.position.publishedEarnings;render();modal('TEST OPERATION COMPLETE','No real tokens were transferred.');}}catch(e){if(wallet===state.wallet){p.textContent=e.message+' · Retry uses the same operation ID.';button.disabled=false;}}finally{sending=false;}};
 modal(kind.toUpperCase()+' TEST REVIEW',box);
 }catch(e){modal('OFF-CHAIN TEST',e.message);}
}
function volumeReviewModal(wallet,current){
 const box=document.createElement('div');box.className='callout-review-form';
 const intro=document.createElement('p');intro.textContent='Submit the Pump.fun link for your own RIFTX callout and its cumulative attributed trading volume. The operator must independently check ownership, token and amount. A reported value is not a verified reward.';
 const form=document.createElement('form');
 const linkLabel=document.createElement('label');linkLabel.textContent='Your RIFTX callout link';
 const link=document.createElement('input');link.type='url';link.required=true;link.placeholder='https://pump.fun/callouts/…';link.maxLength=300;link.value=current?.link||'';
 linkLabel.append(link);
 const amountLabel=document.createElement('label');amountLabel.textContent='Cumulative callout volume (USD)';
 const amount=document.createElement('input');amount.type='text';amount.inputMode='decimal';amount.required=true;amount.placeholder='46.00';amount.maxLength=23;amount.value=current?.reportedUSD||'';
 amountLabel.append(amount);
 const info=document.createElement('p');info.setAttribute('role','status');
 const button=document.createElement('button');button.type='submit';button.className='btn purple full';button.textContent='SUBMIT FOR REVIEW';
 const status=current?.status||'NOT_SUBMITTED';
 info.textContent=status==='REVIEWED'?'Operator-reviewed: $'+current.reviewed.volumeUSD+' · ×'+current.reviewed.multiplier+' · '+current.reviewed.potentialAPR+'% modeled APR. Financial APR unchanged.':status==='PENDING'?'Pending operator review. Do not resubmit unless your volume changes.':status==='REJECTED'?'Review rejected: '+(current.note||'Check the evidence.'):'No volume review submitted.';
 form.append(linkLabel,amountLabel,button);box.append(intro,info,form);
 form.onsubmit=async e=>{e.preventDefault();if(wallet!==state.wallet||state.preview)return;button.disabled=true;
 try{const raw=amount.value.trim().replace(',','.');if(!/^\d{1,20}(?:\.\d{1,2})?$/.test(raw))throw Error('Enter USD volume with up to two decimals.');
 const r=await calloutVolume(wallet,{link:link.value.trim(),volumeUSD:raw});
 if(wallet!==state.wallet||state.preview)return;state.volumeReview=r;render();
 info.textContent='Submitted: $'+r.reportedUSD+' · Pending operator review. No financial boost has been activated.';button.textContent='SUBMITTED';
 }catch(e){if(wallet===state.wallet){info.textContent=e.message;button.disabled=false;}}};
 modal('RIFT POWER · VOLUME REVIEW',box);
}
$('#verify-callouts').onclick=async()=>{
 if(tokenPending())return modal('RIFT POWER','Awaiting official token launch.');
 const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
 if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to review your callout volume.');
 button.disabled=true;output.textContent='Checking read-only volume service…';
 try{
 if(!C.offchainMonitor)throw Error('Volume review service is disabled. Contact the operator.');
 if(!hasOffchainSession(wallet))await loginOffchain(provider());
 const r=await calloutVolume(wallet);
 if(wallet!==state.wallet||state.preview)return;
 state.volumeReview=r;render();
 output.textContent=r.status==='REVIEWED'?'Operator-reviewed volume · Financial boosts not active':r.status==='PENDING'?'Volume submitted · Awaiting review':'Submit your callout for manual verification.';
 volumeReviewModal(wallet,r);
 }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
if(C.custodyEnabled||tokenPending()){const b=document.createElement('button');b.className='btn purple full';b.textContent='COMPOUND REWARDS';b.onclick=()=>custodyTrade('compound');$('#stake-status').before(b);const h=document.createElement('button');h.className='btn muted full';h.textContent='VAULT HISTORY';h.onclick=custodyHistory;$('#stake-status').before(h);}
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){if(state.wallet!==(address||'')&&$('#modal').classList.contains('premium-vault')&&$('#modal').open)$('#modal').close();clearCustody();clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;state.volumeReview=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>tokenPending()?toast('Contract address will be available after launch.'):copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
function renderVolumeExample(){
 const v=volumeBoost($('#volume-example').value);
 const format=n=>n.toLocaleString('en-US');
 $('#volume-example-level').textContent=v?'×'+format(v.level):'—';
 $('#volume-example-apr').textContent=v?format(v.apr)+'%':'—';
 $('#volume-example-next').textContent=v?'$'+format(v.nextUSD):'—';
}
$('#volume-example').addEventListener('input',renderVolumeExample);renderVolumeExample();
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition();void refreshVaultHealth().then(()=>render());},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
