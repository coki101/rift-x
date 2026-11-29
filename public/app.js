import {loginOffchain,hasOffchainSession,offchainPosition,offchainOperation,clearOffchainSession} from './offchain-client.js';
import {verifyCallouts} from '/callout-client.js';
import {CONFIG as C} from './config.js';
import {multiplier,countdown,quote,isAddress} from './logic.mjs';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const fmt=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
const state={wallet:'',price:null,balance:null,earnings:null,preview:new URLSearchParams(location.search).get('preview')==='1',history:[]};
const sample={price:.0248,balance:12500,earnings:20,total:42768930,staked:25000,claim:936};
const characters=[['nova','NOVA','Rebel Commander','The strategist who unites the Rift Resistance.'],['axel','AXEL','Dimensional Explorer','A fearless explorer across collapsing realities.'],['nexus','NEXUS','The Collapse Entity','The cosmic force behind the end of reality.']];
const timeline=[['signal','THE SIGNAL','A transmission is received from beyond reality.'],['fracture','THE FRACTURE','The Dimensional Core begins to collapse.'],['resistance','THE RESISTANCE','The Rift Resistance is formed.'],['awakening','THE AWAKENING','A new reality awakens. DEC 05, 2026']];
const files=[['transmission','TRANSMISSION 01','CONFIRMED','The first message from beyond the Rift.','The Resistance received a signal containing the date of the awakening. This is an original fictional story, not a verified game leak.'],['portal','PORTAL SURGE','SIGNAL','Massive energy spikes detected across multiple realities.','The Rift portal is unstable. Nova has recorded unusual readings in the fictional Rift universe.'],['planet','REALITY FRACTURE','CONFIRMED','Structural collapse of the current reality is accelerating.','Axel is mapping fragmented realities and searching for a safe route.'],['protocol','AWAKENING PROTOCOL','RUMOR','A final protocol that will trigger the new reality.','Nexus may know how to control the dimensional core. No official Fortnite sequel is implied.']];
function charCard(c,mini=false){return `<article class="character ${c[0]}"><img src="assets/${mini?'dashboard-':'awakening-'}${c[0]}.webp" alt="${c[1]}" loading="lazy"><div><h3>${c[1]}</h3><small>${mini?({nova:'Support',axel:'Explorer',nexus:'Threat'}[c[0]]):c[2]}</small><p>${c[3]}</p></div></article>`;}
$('#characters').innerHTML=characters.map(c=>charCard(c)).join('');$('#dashboard-characters').innerHTML=characters.map(c=>charCard(c,true)).join('');
$('#timeline').innerHTML=timeline.map((t,i)=>`<article class="panel timeline-card"><img src="assets/${t[0]}.webp" alt="" loading="lazy"><div><h3>${t[1]}</h3><p>${t[2]}</p></div></article>`).join('');
$('#files-list').innerHTML=files.map((f,i)=>`<button class="panel file-card" data-file="${i}"><img src="assets/${f[0]}.webp" alt="" loading="lazy"><div><h3>${f[1]}</h3><span class="tag ${i===1?'blue':i===3?'gold':''}">${f[2]}</span><p>${f[3]}</p></div></button>`).join('');
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),3500);}
function modal(title,content){$('#modal-title').textContent=title;$('#modal-body').replaceChildren();if(typeof content==='string'){const p=document.createElement('p');p.textContent=content;$('#modal-body').append(p);}else $('#modal-body').append(content);if(!$('#modal').open)$('#modal').showModal();}
$('#close-modal').onclick=$('#modal-ok').onclick=()=>$('#modal').close();$('#modal').addEventListener('click',e=>{if(e.target===$('#modal'))$('#modal').close()});
$$('[data-file]').forEach(b=>b.onclick=()=>{const f=files[+b.dataset.file];modal(f[1],f[4]);});
function updateCountdown(){const t=countdown(C.unlockAt);$$('[data-countdown]').forEach(el=>{const values=[t.days,t.hours,t.minutes,t.seconds];if(!el.children.length)el.innerHTML=['DAYS','HOURS','MINUTES','SECONDS'].map(l=>`<div><b>00</b><small>${l}</small></div>`).join('');[...el.querySelectorAll('b')].forEach((b,i)=>b.textContent=String(values[i]).padStart(2,'0'));});$('[data-count-title]').textContent=t.ended?'THE NEW REALITY':'REALITY RESET INCOMING';$('#unstake').textContent=t.ended?'UNSTAKE':'🔒 UNSTAKE';$('#unstake').setAttribute('aria-disabled',String(!t.ended));}
updateCountdown();setInterval(updateCountdown,1000);
const showStat=(k,v)=>$$(`[data-stat="${k}"]`).forEach(el=>el.textContent=v);
const practiceMode=()=>!C.offchainTest&&!C.stakingConfigured&&!state.preview;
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
showStat('price',p!==null?(C.offchainTest&&!state.preview?'TEST ;showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier','x'+m);showStat('apr',apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
const volume=state.preview?sample.earnings:local?practice.volume:e??0,model=m,target=(model+1)*C.boostStepUSD;
$('#boost-progress').textContent=!state.preview&&!local&&e===null?'Attribution pending':'
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
:';showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier','x'+m);showStat('apr',apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
const volume=state.preview?sample.earnings:local?practice.volume:e??0,model=m,target=(model+1)*C.boostStepUSD;
$('#boost-progress').textContent='$'+fmt(volume)+' / $'+fmt(target);
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
)+fmt(p,10):'—');showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier','x'+m);showStat('apr',apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
const volume=state.preview?sample.earnings:local?practice.volume:e??0,model=m,target=(model+1)*C.boostStepUSD;
$('#boost-progress').textContent='$'+fmt(volume)+' / $'+fmt(target);
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
+fmt(volume)+' / 
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
:';showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier','x'+m);showStat('apr',apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
const volume=state.preview?sample.earnings:local?practice.volume:e??0,model=m,target=(model+1)*C.boostStepUSD;
$('#boost-progress').textContent='$'+fmt(volume)+' / $'+fmt(target);
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
)+fmt(p,10):'—');showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier','x'+m);showStat('apr',apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
const volume=state.preview?sample.earnings:local?practice.volume:e??0,model=m,target=(model+1)*C.boostStepUSD;
$('#boost-progress').textContent='$'+fmt(volume)+' / $'+fmt(target);
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
+fmt(target);
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
:';showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier','x'+m);showStat('apr',apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
const volume=state.preview?sample.earnings:local?practice.volume:e??0,model=m,target=(model+1)*C.boostStepUSD;
$('#boost-progress').textContent='$'+fmt(volume)+' / $'+fmt(target);
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
)+fmt(p,10):'—');showStat('balance',b!==null?fmt(b)+' $RIFTX':'—');showStat('earnings',e!==null?'$'+fmt(e):'—');showStat('multiplier','x'+m);showStat('apr',apr+'%');for(const k of ['total','staked','claim'])showStat(k,state.preview?fmt(sample[k])+' $RIFTX':local?fmt(k==='total'?practice.staked:practice[k],8)+' $RIFTX':state.position?.[k]!=null?state.position[k]+' $RIFTX':'—');
const volume=state.preview?sample.earnings:local?practice.volume:e??0,model=m,target=(model+1)*C.boostStepUSD;
$('#boost-progress').textContent='$'+fmt(volume)+' / $'+fmt(target);
$('#next-boost').textContent='Next: ×'+fmt(model+1)+' ('+fmt((model+1)*C.baseAPR)+'%)';
$('#progress-fill').style.width=Math.min(100,volume/target*100)+'%';
const q=quote($('#amount').value,p,apr,C.feeBps,C.minimumUSDT);$('#equivalent').textContent=q?'≈ $'+fmt(q.value):'—';$('#estimate').textContent=q?'≈ '+fmt(q.annual)+' $RIFTX':'—';$('#minimum').textContent=p?fmt(C.minimumUSDT/p,8)+' $RIFTX':'—';
for(const id of ['stake','claim','unstake'])$('#'+id).disabled=false;
$('#stake-status').textContent=state.preview?'Illustrative preview — transactions disabled.':C.offchainTest?(C.offchainReady?'OFF-CHAIN TEST · Fictitious RIFTX only · No real funds or transfers.':'OFF-CHAIN TEST · Database unavailable.'):C.stakingConfigured?'Review amounts and fees before signing in Phantom.':'Practice balance · Local operations only.';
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
  if(C.offchainTest){if(!hasOffchainSession(wallet))return;try{const p=await offchainPosition(wallet);if(revision===positionRevision&&wallet===state.wallet){state.position=p;state.earnings=p.publishedEarnings;$('#verification-result').textContent=(p.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · Test APR only';}}catch{if(revision===positionRevision&&wallet===state.wallet){state.position=null;state.earnings=null;}}render();return;}
  if(!C.stakingProgram||!C.stakingAdmin)return;
  try{
    const position=await stakingData(wallet);
    if(revision===positionRevision&&wallet===state.wallet)state.position=position;
  }catch{if(revision===positionRevision)state.position=null;}
  render();
}
let positionRevision=0, sending=false;
async function transaction(kind){
  if(C.offchainTest&&!state.preview)return offchainTrade(kind);
  if(practiceMode())return practiceTrade(kind);
  if(state.preview)return modal('DESIGN PREVIEW','Exit preview to use your wallet.');
  if(!C.stakingProgram||!C.stakingAdmin||!C.mint)return modal('RIFT VAULT','Rift Vault staking is awaiting activation. You can trade $RIFTX on Pump.fun.');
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
async function ensureOffchain(){
 const wallet=state.wallet;if(!wallet||state.preview)throw Error('Connect Phantom and exit preview');
 if(!C.offchainReady)throw Error('Test database unavailable');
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
$('#verify-callouts').onclick=async()=>{
  const wallet=state.wallet,button=$('#verify-callouts'),output=$('#verification-result');
  if(!wallet||state.preview)return modal('VERIFY CALLOUT','Connect Phantom and exit design preview to verify earnings.');
  button.disabled=true;output.textContent='Waiting for wallet signature…';
  if(C.offchainTest){try{await ensureOffchain();await refreshPosition();if(wallet===state.wallet)output.textContent=(state.position?.scanStatus||'NOT_SCANNED').replaceAll('_',' ')+' · '+(state.position?.publishedEarnings==null?'Token attribution pending':fmt(state.position.publishedEarnings)+' USDC verified · Test APR only');}catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}return;}
  try{
    const result=await verifyCallouts(provider(),'');
    if(wallet!==state.wallet||state.preview)return;
    state.earnings=result.status==='ATTRIBUTED'?Number(result.verifiedUSDC):null;
    output.textContent=result.calloutStatus.replaceAll('_',' ')+' · '+(state.earnings===null?'Payout attribution unavailable':result.verifiedUSDC+' USDC verified. Eligible boost ×'+result.multiplier+'.');
    render();
  }catch(e){if(wallet===state.wallet)output.textContent=e.message;}finally{button.disabled=false;}
};
$('#stake').onclick=()=>transaction('stake');$('#claim').onclick=()=>transaction('claim');$('#unstake').onclick=()=>transaction('unstake');
const provider=()=>window.phantom?.solana??(window.solana?.isPhantom?window.solana:null);
function walletUpdate(address){clearOffchainSession();state.wallet=address||'';state.position=null;state.earnings=null;$('#verification-result').textContent='';refreshPosition();state.balance=null;$('#wallet').textContent=state.wallet?state.wallet.slice(0,4)+'…'+state.wallet.slice(-4):'Connect Wallet';$('#wallet-copy').textContent=state.wallet?'My Wallet: '+state.wallet.slice(0,4)+'…'+state.wallet.slice(-4)+' ▣':'My Wallet: Not connected ▣';render();refreshBalance();}
$('#wallet').onclick=async()=>{const w=provider();if(!w)return modal('CONNECT PHANTOM','Install Phantom from its official website or open RIFT X in Phantom’s browser. No seed phrase is ever requested.');try{if(state.wallet){await w.disconnect();walletUpdate('');}else{const r=await w.connect();walletUpdate(r.publicKey.toString());toast('Wallet connected');}}catch(e){toast('Wallet connection cancelled or unavailable.');}};
const w=provider();if(w?.on){w.on('accountChanged',key=>walletUpdate(key?.toString()||''));w.on('disconnect',()=>walletUpdate(''));w.connect({onlyIfTrusted:true}).then(r=>walletUpdate(r.publicKey.toString())).catch(()=>{});}
async function copy(v){if(!v)return toast('Not configured yet.');try{await navigator.clipboard.writeText(v);toast('Copied to clipboard');}catch{modal('COPY ADDRESS',v);}}
$('#copy-ca').onclick=()=>copy(C.mint);$('#wallet-copy').onclick=()=>state.wallet?copy(state.wallet):toast('Connect your wallet first.');$('#mint').textContent=isAddress(C.mint)?C.mint:'Awaiting token launch';
function safeUrl(s){try{const u=new URL(s);return u.protocol==='https:'?u.href:null;}catch{return null;}}
$$('[data-link]').forEach(b=>b.onclick=()=>{const key=b.dataset.link;const value=key==='solscan'?(isAddress(C.mint)?'https://solscan.io/token/'+C.mint:''):key==='pumpfun'?(C.links.pumpfun||(isAddress(C.mint)?'https://pump.fun/coin/'+C.mint:'')):C.links[key];const url=safeUrl(value);if(!url)return toast('Link will be available after launch.');window.open(url,'_blank','noopener,noreferrer');});
async function fetchJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(11000)});if(!r.ok)throw Error('Request failed');return r.json();}
async function refreshMarket(){if(!isAddress(C.mint)||state.preview)return;try{const d=await fetchJSON('/api/market?mint='+encodeURIComponent(C.mint));state.price=Number.isFinite(d.price)&&d.price>0?d.price:null;if(state.price){state.history.push({price:state.price,time:Date.now()});if(state.history.length>120)state.history.shift();}}catch{state.price=null;}render();}
async function refreshBalance(){const owner=state.wallet;if(!isAddress(C.mint)||!isAddress(owner)||state.preview)return;try{const d=await fetchJSON('/api/balance?owner='+encodeURIComponent(owner)+'&mint='+encodeURIComponent(C.mint));if(state.wallet===owner)state.balance=Number.isFinite(d.balance)?d.balance:null;}catch{if(state.wallet===owner)state.balance=null;}render();}
function preview(on){state.preview=on;document.body.classList.toggle('preview-mode',on);$('#preview-banner').hidden=!on;$('#preview-toggle').textContent=on?'Exit design preview':'Design preview';$('#ranking').innerHTML=on?[['7Gkq…t9vM',240],['9HfL…pZq8',180],['4JmN…vK2p',120],['8PzT…m7Qa',80],['2WfK…d9Lt',60]].map(([a,e],i)=>`<tr><td>${['♛','🥈','🥉','4','5'][i]}</td><td>${a}</td><td>$${e.toFixed(2)}</td><td>x${multiplier(e)}</td><td>${i<2?'Legend':i===2?'Elite':'Veteran'}</td><td>Illustrative</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Verified rankings will appear when callout and staking integrations are active.</td></tr>';if(on&&!$('#amount').value)$('#amount').value='1000';render();if(!on){refreshPosition();refreshMarket();refreshBalance();}}
$('#preview-toggle').onclick=()=>preview(!state.preview);$('#exit-preview').onclick=()=>preview(false);preview(state.preview);setInterval(()=>{refreshMarket();refreshBalance();refreshPosition()},C.refreshMs);
const nav=$('#navigation');$('.mobile-menu').onclick=()=>{const opened=nav.classList.toggle('open');$('.mobile-menu').setAttribute('aria-expanded',String(opened));};$$('#navigation a').forEach(a=>a.onclick=()=>{nav.classList.remove('open');$('.mobile-menu').setAttribute('aria-expanded','false');});const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){$$('#navigation a').forEach(a=>a.classList.toggle('active',a.hash==='#'+entry.target.id));}},{rootMargin:'-20% 0px -65% 0px'});$$('main section').forEach(s=>observer.observe(s));
