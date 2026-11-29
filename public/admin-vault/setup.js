const $=id=>document.getElementById(id);
let token=null,wallet=null,quote=null,view=null,busy=false,submitted=false;
const tell=s=>{$('message').textContent=s;};
const provider=()=>window.phantom?.solana||(window.solana?.isPhantom?window.solana:null);
const names={principal:'Principal Wallet',rewards:'Rewards Wallet',treasury:'Treasury Wallet'};
const sol=n=>(Number(n)/1e9).toFixed(9).replace(/0+$/,'').replace(/\.$/,'');
const labels={AWAITING_MINT:'Awaiting official mint',MISSING:'ATA missing',READY:'ATA ready',INCOMPATIBLE:'Incompatible account',SOL_READY:'Native SOL wallet'};
function clear(){token=null;wallet=null;quote=null;view=null;submitted=false;$('console').hidden=true;$('login').hidden=false;$('review').hidden=true;}
async function api(path,data){
 const headers={};if(token)headers.Authorization='Bearer '+token;if(data!==undefined)headers['Content-Type']='application/json';
 const response=await fetch('/api/vault-setup/'+path,{method:data===undefined?'GET':'POST',headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(60000)});
 const result=await response.json();if(!response.ok){if(response.status===401)clear();throw Error(result.error||'Setup unavailable');}return result;
}
function draw(v){
 view=v;$('mint').textContent=v.mint||'Awaiting launch';$('engine').textContent=v.custodyReady?'READY':v.mint?v.diagnostic:'PRE-LAUNCH';$('funds').textContent=v.realFundsFlag?'ENABLED — SETUP BLOCKED':'DISABLED';
 const cards=v.rows.map(row=>{const el=document.createElement('article');el.className='wallet';const h=document.createElement('h2');h.textContent=names[row.role];const label=document.createElement('span');label.className='status '+(['READY','SOL_READY'].includes(row.status)?'ready':row.status==='INCOMPATIBLE'?'bad':'');label.textContent=labels[row.status]||row.status;const p=document.createElement('p');p.textContent='Wallet: '+row.owner;const a=document.createElement('p');a.textContent=row.role==='treasury'?'Native SOL fees · No RIFTX ATA required':'ATA: '+(row.ata||'Not derived yet');el.append(h,label,p,a);if(row.solLamports!==undefined){const b=document.createElement('p');b.textContent='SOL balance: '+sol(row.solLamports)+' SOL';el.append(b);}if(row.rawBalance!==undefined){const b=document.createElement('p');const raw=BigInt(row.rawBalance),scale=10n**BigInt(v.decimals);b.textContent='Balance: '+String(raw/scale)+(v.decimals?'.'+String(raw%scale).padStart(v.decimals,'0'):'')+' RIFTX';el.append(b);}return el;});
 $('wallets').replaceChildren(...cards);
 $('description').textContent=!v.mint?'The official RIFTX mint is not configured. Add it in public/config.js after launch.':v.allReady?'Both RIFTX token accounts and the native SOL Treasury are ready. No creation transaction is needed.':v.rows.some(r=>r.status==='INCOMPATIBLE')?'An existing account is incompatible. Setup is blocked.':'Create only the missing associated token accounts with one Phantom transaction.';
 $('prepare').disabled=!v.mint||v.realFundsFlag||v.allReady||v.rows.some(r=>r.status==='INCOMPATIBLE')||submitted;
 $('initialize').disabled=!v.allReady||v.realFundsFlag||!v.custodyEnabled||v.custodyReady;
}
async function refresh(){draw(await api('status'));}
async function guarded(fn){if(busy)return;busy=true;try{await fn();}catch(e){tell(e.message);}finally{busy=false;}}
$('connect').onclick=()=>guarded(async()=>{const p=provider();if(!p)throw Error('Open this page in a Phantom-enabled browser.');await p.connect();const w=p.publicKey?.toString();const c=await api('challenge',{wallet:w});const signed=await p.signMessage(new TextEncoder().encode(c.message),'utf8');if(p.publicKey?.toString()!==w)throw Error('Wallet changed');const result=await api('login',{wallet:w,nonce:c.nonce,signature:btoa(String.fromCharCode(...signed.signature))});if(p.publicKey?.toString()!==w)throw Error('Wallet changed');token=result.token;wallet=w;$('login').hidden=true;$('console').hidden=false;await refresh();tell('Administrator authenticated.');});
$('logout').onclick=()=>guarded(async()=>{try{await api('logout',{});}finally{clear();tell('Signed out.');}});
$('refresh').onclick=()=>guarded(async()=>{await refresh();if(view.allReady){submitted=false;$('review').hidden=true;}tell(view.allReady?'All accounts finalized. You may initialize the engine.':'Status updated. If a transaction was submitted, check finality in Phantom before trying again.');});
$('prepare').onclick=()=>guarded(async()=>{quote=await api('prepare',{});if(quote.alreadyReady){draw(quote.status);tell('No transaction needed.');return;}if(!quote.canAfford)throw Error('Insufficient SOL for estimated rent and network fee.');$('cost').textContent='Estimated cost: '+sol(quote.estimatedLamports)+' SOL (rent '+sol(quote.rentLamports)+' SOL + fee '+sol(quote.feeLamports)+' SOL). Payer balance: '+sol(quote.payerLamports)+' SOL.';$('destinations').textContent=quote.rows.map(r=>names[r.role]+': '+r.ata).join(' · ');$('review').hidden=false;$('sign').disabled=false;tell('Review the exact accounts and cost before signing.');});
$('cancel').onclick=()=>{quote=null;$('review').hidden=true;};
async function sdk(){if(!window.solanaWeb3)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/wallet-sdk.js';s.onload=resolve;s.onerror=()=>reject(Error('Wallet SDK unavailable'));document.head.append(s);});return window.solanaWeb3;}
function validate(tx,q){
 const key=k=>k.toBase58();
 if(key(tx.feePayer)!==wallet||tx.recentBlockhash!==q.blockhash||tx.instructions.length!==q.rows.length||q.mint!==view.mint||q.tokenProgram!==view.tokenProgram||new Set(q.rows.map(r=>r.role)).size!==q.rows.length||!['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(q.tokenProgram))throw Error('Unexpected transaction');
 for(let i=0;i<tx.instructions.length;i++){
  const ix=tx.instructions[i],r=q.rows[i],expected=view.rows.find(x=>x.role===r.role);
  if(!expected||expected.owner!==r.owner||expected.ata!==r.ata||expected.status!=='MISSING')throw Error('Account changed; refresh setup');
  const keys=[wallet,r.ata,r.owner,q.mint,'11111111111111111111111111111111',q.tokenProgram];
  const writable=new Set([wallet,...q.rows.map(x=>x.ata)]);
  if(key(ix.programId)!=='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'||ix.data.length!==1||ix.data[0]!==1||ix.keys.length!==keys.length||ix.keys.some((k,j)=>key(k.pubkey)!==keys[j]||k.isSigner!==(keys[j]===wallet)||k.isWritable!==writable.has(keys[j])))throw Error('Unsafe or unexpected instruction');
 }
}
$('sign').onclick=()=>guarded(async()=>{if(!quote||submitted)throw Error('Prepare a new quote after checking status.');const p=provider(),q=quote;if(p?.publicKey?.toString()!==wallet)throw Error('Administrator wallet changed');const lib=await sdk(),tx=lib.Transaction.from(Uint8Array.from(atob(q.wire),c=>c.charCodeAt(0)));validate(tx,q);submitted=true;$('sign').disabled=true;$('prepare').disabled=true;try{const result=await p.signAndSendTransaction(tx);tell('Submitted: '+result.signature+' · Refresh status after finality.');$('review').hidden=true;quote=null;}catch(e){tell('Transaction not confirmed. Check Phantom history before retrying. '+e.message);$('review').hidden=true;quote=null;}await refresh();});
$('initialize').onclick=()=>guarded(async()=>{const r=await api('initialize',{});draw(r.status);tell(r.status.custodyReady?'Vault engine initialized. Real funds remain disabled.':'Engine not ready: '+r.status.diagnostic);});
const p=provider();p?.on?.('accountChanged',()=>{clear();tell('Wallet changed; sign in again.');});p?.on?.('disconnect',()=>{clear();tell('Wallet disconnected.');});

async function loadVolumeReviews(){
 const list=$('volume-reviews');list.textContent='Loading…';
 try{
 const result=await api('volume-reviews');
 const cards=result.reviews.map(r=>{
  const card=document.createElement('article');card.className='volume-review-card';
  const heading=document.createElement('h3');heading.textContent='Reported $'+r.reportedUSD;
  const owner=document.createElement('p');owner.textContent='Wallet: '+r.wallet;
  const link=document.createElement('a');link.href=r.link;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open callout on Pump.fun';
  const volume=document.createElement('input');volume.type='text';volume.inputMode='decimal';volume.placeholder='Independently checked USD volume';volume.setAttribute('aria-label','Reviewed USD volume');
  const note=document.createElement('textarea');note.placeholder='Evidence checked or reason for rejection';note.maxLength=300;note.setAttribute('aria-label','Review note');
  const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';label.append(check,document.createTextNode(' I independently checked wallet, RIFTX mint and attributed volume.'));
  const approve=document.createElement('button');approve.textContent='MARK AS OPERATOR REVIEWED';
  const reject=document.createElement('button');reject.textContent='REJECT';reject.className='secondary';
  const status=document.createElement('p');status.setAttribute('role','status');
  async function decision(type){
   if(type==='REVIEWED'&&(!check.checked||!/^\d{1,20}(?:\.\d{1,2})?$/.test(volume.value.trim()))){status.textContent='Independent evidence confirmation and valid USD amount required.';return;}
   if(!note.value.trim()){status.textContent='Provide a review note.';return;}
   approve.disabled=reject.disabled=true;
   try{await api('volume-review',{wallet:r.wallet,revision:r.revision,decision:type,volumeUSD:volume.value.trim(),confirmEvidence:check.checked,note:note.value.trim()});await loadVolumeReviews();}
   catch(e){status.textContent=e.message;approve.disabled=reject.disabled=false;}
  }
  approve.onclick=()=>decision('REVIEWED');reject.onclick=()=>decision('REJECTED');
  card.append(heading,owner,link,volume,note,label,approve,reject,status);return card;
 });
 list.replaceChildren(...cards);if(!cards.length)list.textContent='No pending volume reviews.';
 }catch(e){list.textContent=e.message;}
}
$('load-volume-reviews').onclick=()=>guarded(loadVolumeReviews);
