import {createRequire} from 'node:module';
import {checkSolFeeReceipt,usdPricePico,encodeSignature} from './math.mjs';
import {resolveWallets} from './wallet-config.mjs';
const require=createRequire(import.meta.url);
const {Connection,PublicKey,Transaction,TransactionInstruction,SystemProgram}=require('@solana/web3.js');
const {getMint,getAccount,getAssociatedTokenAddressSync,createTransferCheckedInstruction,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,getExtensionTypes,ExtensionType}=require('@solana/spl-token');
const MEMO='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const key=s=>new PublicKey(s);
// Return only stable diagnostic codes, never RPC URLs or wallet credentials.
async function checkStage(code,fn){try{return await fn();}catch(cause){throw Object.assign(Error(code,{cause}),{code});}}
export async function connectCustody(mint,env=process.env){
 const owners=await checkStage('WALLET_CONFIG_INVALID',()=>resolveWallets(env));
 const connection=await checkStage('RPC_CONFIG_INVALID',()=>new Connection(env.SOLANA_RPC_URL||'https://api.mainnet.solana.com',{commitment:'finalized',disableRetryOnRateLimit:true,fetch:async(url,options)=>{const response=await fetch(url,{...options,signal:AbortSignal.timeout(12000)});if(!response.ok){console.warn('[RIFT RPC] HTTP '+response.status);throw Error('RPC HTTP '+response.status);}return response;}}));
 const genesis=await checkStage('RPC_UNAVAILABLE',()=>connection.getGenesisHash());
 if(genesis!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')throw Object.assign(Error('Incorrect Solana network'),{code:'RPC_WRONG_NETWORK'});
 const m=await checkStage('MINT_INVALID',()=>key(mint)),mintAccount=await checkStage('RPC_MINT_LOOKUP_FAILED',()=>connection.getAccountInfo(m,'finalized'));
 if(!mintAccount)throw Object.assign(Error('Mint not found'),{code:'MINT_NOT_FOUND'});
 const program=mintAccount?.owner;if(!program||!program.equals(TOKEN_PROGRAM_ID)&&!program.equals(TOKEN_2022_PROGRAM_ID))throw Object.assign(Error('Unsupported token program'),{code:'MINT_PROGRAM_UNSUPPORTED'});
 const info=await checkStage('MINT_READ_FAILED',()=>getMint(connection,m,'finalized',program));
 function validateMint(i){if(i.freezeAuthority||i.decimals>9||i.decimals!==info.decimals||getExtensionTypes(i.tlvData).some(x=>![ExtensionType.MetadataPointer,ExtensionType.TokenMetadata].includes(x)))throw Error('Unsupported mint configuration or extension');}
 await checkStage('MINT_EXTENSIONS_UNSUPPORTED',()=>validateMint(info));
 const ata=owner=>getAssociatedTokenAddressSync(m,key(owner),false,program).toBase58();
 const accounts=await checkStage('WALLET_OWNER_INVALID',()=>Object.fromEntries(Object.entries(owners).filter(([k])=>k!=='treasury').map(([k,v])=>[k,ata(v)])));
 async function account(owner){const a=await getAccount(connection,key(ata(owner)),'finalized',program);if(!a.owner.equals(key(owner))||!a.mint.equals(m)||a.isFrozen||a.delegate||a.closeAuthority||getExtensionTypes(a.tlvData).some(x=>x!==ExtensionType.ImmutableOwner))throw Error('Unexpected token account state or extension');return a.amount;}
 async function balances(){validateMint(await getMint(connection,m,'finalized',program));const [principal,rewards]=await Promise.all([owners.principal,owners.rewards].map(account));return {principal,rewards};}
 const cfg={mint,decimals:info.decimals,tokenProgram:program.toBase58(),memoProgram:MEMO,treasury:owners.treasury};
 function plan(kind,wallet,gross,feeLamports,id){
 const sourceOwner=kind==='stake'?wallet:kind==='unstake'?owners.principal:owners.rewards;
 if(Object.values(owners).includes(wallet))throw Error('Custody wallet cannot be a user');
 const source=ata(sourceOwner),destination=kind==='stake'||kind==='compound'?accounts.principal:ata(wallet);
 return {authority:sourceOwner,feePayer:wallet,memo:'RIFT-X:'+id,transfers:[{source,destination,sourceOwner,destinationOwner:kind==='stake'||kind==='compound'?owners.principal:wallet,amount:String(gross)}],solFee:{source:wallet,destination:owners.treasury,lamports:String(feeLamports)}};
 }
 async function build(plan){
 const {context,value:latest}=await connection.getLatestBlockhashAndContext('confirmed');const tx=new Transaction({feePayer:key(plan.feePayer),recentBlockhash:latest.blockhash});
 for(const t of plan.transfers){await account(t.sourceOwner);await account(t.destinationOwner);tx.add(createTransferCheckedInstruction(key(t.source),m,key(t.destination),key(plan.authority),BigInt(t.amount),info.decimals,[],program));}
 tx.add(SystemProgram.transfer({fromPubkey:key(plan.solFee.source),toPubkey:key(plan.solFee.destination),lamports:BigInt(plan.solFee.lamports)}));
 tx.add(new TransactionInstruction({programId:key(MEMO),keys:[{pubkey:key(plan.authority),isSigner:true,isWritable:false}],data:Buffer.from(plan.memo)}));
 const treasuryInfo=await connection.getAccountInfo(key(owners.treasury),'finalized');
 if(!PublicKey.isOnCurve(key(owners.treasury).toBytes())||treasuryInfo&&(treasuryInfo.executable||!treasuryInfo.owner.equals(SystemProgram.programId)||treasuryInfo.data.length!==0))throw Error('Treasury must be a native SOL wallet');
 const treasuryRent=await connection.getMinimumBalanceForRentExemption(0,'finalized');
 if(BigInt(treasuryInfo?.lamports||0)+BigInt(plan.solFee.lamports)<BigInt(treasuryRent))throw Error('Fund Treasury with enough SOL to receive small fees');
 const networkFee=(await connection.getFeeForMessage(tx.compileMessage(),'confirmed')).value;
 if(networkFee===null||BigInt(await connection.getBalance(key(plan.feePayer),'finalized'))<BigInt(networkFee)+BigInt(plan.solFee.lamports))throw Error('Insufficient SOL for platform and network fees');
 return {quoteSlot:context.slot,networkFeeLamports:String(networkFee),wire:tx.serialize({requireAllSignatures:false,verifySignatures:false}).toString('base64'),blockhash:latest.blockhash,lastValidBlockHeight:latest.lastValidBlockHeight};
 }
 async function receipt(signature,order){
 if(typeof signature!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(signature))throw Error('Invalid signature');
 const tx=await connection.getParsedTransaction(signature,{commitment:'finalized',maxSupportedTransactionVersion:0});
 if(!tx)return false;
 return checkSolFeeReceipt(tx,{...order,signature},cfg);
 }
 async function recent(){const rows=await Promise.all([accounts.principal,accounts.rewards].map(a=>connection.getSignaturesForAddress(key(a),{limit:50},'finalized')));return [...new Map(rows.flat().map(r=>[r.signature,r])).values()];}
 async function pricePico(asset=mint){
 const response=await fetch('https://api.dexscreener.com/token-pairs/v1/solana/'+asset,{signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('Price unavailable');const pairs=await response.json();const liquidity=Number(env.RIFT_MIN_MARKET_LIQUIDITY_USD||25000);
 if(!Number.isFinite(liquidity)||liquidity<25000)throw Error('Invalid liquidity threshold');
 const pair=(Array.isArray(pairs)?pairs:[]).filter(p=>p.baseToken?.address===asset&&Number(p.liquidity?.usd)>=liquidity&&Number(p.priceUsd)>0).sort((a,b)=>b.liquidity.usd-a.liquidity.usd)[0];
 if(!pair)throw Error('No sufficiently liquid market');return usdPricePico(pair.priceUsd);
 }
 // Validate each required associated token account independently at startup.
 for(const [role,owner] of Object.entries(owners).filter(([role])=>role!=='treasury')){
  const prefix=role.toUpperCase();
  try{await account(owner);}catch(cause){const code=cause?.name==='TokenAccountNotFoundError'?prefix+'_ATA_MISSING':prefix+'_ATA_CHECK_FAILED';throw Object.assign(Error(code,{cause}),{code});}
 }
 async function acceptUserSignature(wire,plan){
  if(typeof wire!=='string'||wire.length>2000)throw Error('Invalid signed transaction');
  const original=Transaction.from(Buffer.from(plan.wire,'base64')),signed=Transaction.from(Buffer.from(wire,'base64'));
  const stake=plan.authority===plan.feePayer;
  if(!signed.serializeMessage().equals(original.serializeMessage())||!signed.verifySignatures(stake)||signed.signatures.length!==(stake?1:2)||!signed.signatures.find(x=>x.publicKey.toBase58()===plan.feePayer)?.signature||!stake&&signed.signatures.find(x=>x.publicKey.toBase58()===plan.authority)?.signature)throw Error('Invalid user signature or modified transaction');
  if(await connection.getBlockHeight('confirmed')>plan.lastValidBlockHeight)throw Error('Quote expired');
  return {wire:signed.serialize({requireAllSignatures:false,verifySignatures:true}).toString('base64'),signature:encodeSignature(signed.signatures.find(x=>x.publicKey.toBase58()===plan.feePayer).signature)};
 }
 // A prepared payout can be cancelled only after finalized blockheight expiry and
 // reliable recent-history checks for its exact fee-payer signature.
 async function expiredPayout(plan){
  if(!Number.isSafeInteger(plan.lastValidBlockHeight)||!Number.isSafeInteger(plan.quoteSlot)||!plan.userSignature)throw Error('Payout proof unavailable');
  if(await connection.getBlockHeight('finalized')<=plan.lastValidBlockHeight)return 'LIVE';
  const tx=Transaction.from(Buffer.from(plan.wire,'base64'));
  if(!tx.verifySignatures(false)||encodeSignature(tx.signatures[0].signature)!==plan.userSignature)throw Error('Stored payout proof invalid');
  const signature=plan.userSignature;
  const [statuses,landed,firstBlock]=await Promise.all([connection.getSignatureStatuses([signature],{searchTransactionHistory:true}),connection.getParsedTransaction(signature,{commitment:'finalized',maxSupportedTransactionVersion:0}),connection.getFirstAvailableBlock()]);
  if(landed)return landed.meta?.err?'FAILED':'LANDED';
  const status=statuses.value[0];
  if(status)return status.confirmationStatus==='finalized'&&status.err?'FAILED':'REVIEW';
  // Do not infer absence from an old/pruned or uncertain RPC history.
  if(Date.now()-plan.created>900000||!Number.isSafeInteger(firstBlock)||firstBlock>plan.quoteSlot)return 'REVIEW';
  return 'EXPIRED';
 }
 async function broadcast(wire){return connection.sendRawTransaction(Buffer.from(wire,'base64'),{skipPreflight:false,maxRetries:3});}
 return {...cfg,owners,accounts,balances,plan,build,receipt,recent,pricePico,acceptUserSignature,expiredPayout,broadcast,blockHeight:()=>connection.getBlockHeight('finalized')};
}
