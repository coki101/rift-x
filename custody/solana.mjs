import {createRequire} from 'node:module';
import {checkTransferReceipt} from './math.mjs';
const require=createRequire(import.meta.url);
const {Connection,PublicKey,Transaction,TransactionInstruction}=require('@solana/web3.js');
const {getMint,getAccount,getAssociatedTokenAddressSync,createTransferCheckedInstruction,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,getExtensionTypes,ExtensionType}=require('@solana/spl-token');
const MEMO='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const key=s=>new PublicKey(s);
export async function connectCustody(mint,env=process.env){
 const connection=new Connection(env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com','finalized');
 if(await connection.getGenesisHash()!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp')throw Error('Incorrect Solana network');
 const m=key(mint),mintAccount=await connection.getAccountInfo(m,'finalized');
 const program=mintAccount?.owner;if(!program||!program.equals(TOKEN_PROGRAM_ID)&&!program.equals(TOKEN_2022_PROGRAM_ID))throw Error('Unsupported token program');
 const info=await getMint(connection,m,'finalized',program);
 function validateMint(i){if(i.freezeAuthority||i.decimals>9||i.decimals!==info.decimals||getExtensionTypes(i.tlvData).some(x=>![ExtensionType.MetadataPointer,ExtensionType.TokenMetadata].includes(x)))throw Error('Unsupported mint configuration or extension');}
 validateMint(info);
 const owners={principal:env.RIFT_PRINCIPAL_WALLET,rewards:env.RIFT_REWARDS_WALLET,treasury:env.RIFT_TREASURY_WALLET};
 if(Object.values(owners).some(x=>!x)||new Set(Object.values(owners)).size!==3)throw Error('Three separate custody wallets required');
 const ata=owner=>getAssociatedTokenAddressSync(m,key(owner),false,program).toBase58();
 const accounts=Object.fromEntries(Object.entries(owners).map(([k,v])=>[k,ata(v)]));
 async function account(owner){const a=await getAccount(connection,key(ata(owner)),'finalized',program);if(!a.owner.equals(key(owner))||!a.mint.equals(m)||a.isFrozen||a.delegate||a.closeAuthority||getExtensionTypes(a.tlvData).some(x=>x!==ExtensionType.ImmutableOwner))throw Error('Unexpected token account state or extension');return a.amount;}
 async function balances(){validateMint(await getMint(connection,m,'finalized',program));const [principal,rewards,treasury]=await Promise.all(Object.values(owners).map(account));return {principal,rewards,treasury};}
 const cfg={mint,decimals:info.decimals,tokenProgram:program.toBase58(),memoProgram:MEMO};
 function plan(kind,wallet,gross,fee,net,id){
 const sourceOwner=kind==='stake'?wallet:kind==='unstake'?owners.principal:owners.rewards;
 if(Object.values(owners).includes(wallet))throw Error('Custody wallet cannot be a user');
 const source=ata(sourceOwner),destination=kind==='stake'||kind==='compound'?accounts.principal:ata(wallet);
 return {authority:sourceOwner,memo:'RIFT-X:'+id,transfers:[{source,destination,sourceOwner,destinationOwner:kind==='stake'||kind==='compound'?owners.principal:wallet,amount:String(net)},{source,destination:accounts.treasury,sourceOwner,destinationOwner:owners.treasury,amount:String(fee)}].filter(x=>BigInt(x.amount)>0n)};
 }
 async function build(plan){
 const latest=await connection.getLatestBlockhash('finalized');const tx=new Transaction({feePayer:key(plan.authority),recentBlockhash:latest.blockhash});
 for(const t of plan.transfers){await account(t.sourceOwner);await account(t.destinationOwner);tx.add(createTransferCheckedInstruction(key(t.source),m,key(t.destination),key(plan.authority),BigInt(t.amount),info.decimals,[],program));}
 tx.add(new TransactionInstruction({programId:key(MEMO),keys:[{pubkey:key(plan.authority),isSigner:true,isWritable:false}],data:Buffer.from(plan.memo)}));
 return {wire:tx.serialize({requireAllSignatures:false,verifySignatures:false}).toString('base64'),blockhash:latest.blockhash,lastValidBlockHeight:latest.lastValidBlockHeight};
 }
 async function receipt(signature,order){
 if(typeof signature!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(signature))throw Error('Invalid signature');
 const tx=await connection.getParsedTransaction(signature,{commitment:'finalized',maxSupportedTransactionVersion:0});
 if(!tx)return false;
 return checkTransferReceipt(tx,{...order,signature},cfg);
 }
 async function recent(){const rows=await Promise.all([accounts.principal,accounts.rewards].map(a=>connection.getSignaturesForAddress(key(a),{limit:50},'finalized')));return [...new Map(rows.flat().map(r=>[r.signature,r])).values()];}
 async function priceMicro(){
 const response=await fetch('https://api.dexscreener.com/token-pairs/v1/solana/'+mint,{signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('Price unavailable');const pairs=await response.json();const liquidity=Number(env.RIFT_MIN_MARKET_LIQUIDITY_USD||25000);
 if(!Number.isFinite(liquidity)||liquidity<25000)throw Error('Invalid liquidity threshold');
 const pair=(Array.isArray(pairs)?pairs:[]).filter(p=>p.baseToken?.address===mint&&Number(p.liquidity?.usd)>=liquidity&&Number(p.priceUsd)>0).sort((a,b)=>b.liquidity.usd-a.liquidity.usd)[0];
 if(!pair)throw Error('No sufficiently liquid market');const price=Math.floor(Number(pair.priceUsd)*1000000);if(!Number.isSafeInteger(price)||price<=0)throw Error('Price precision unavailable');return BigInt(price);
 }
 await balances();
 return {...cfg,owners,accounts,balances,plan,build,receipt,recent,priceMicro};
}
