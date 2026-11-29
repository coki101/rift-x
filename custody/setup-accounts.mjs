// Local operator utility: inspect or create the configured custody ATAs.
// No token transfers. No signing material is sent to Render.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createInterface} from 'node:readline/promises';
import {resolveWallets} from './wallet-config.mjs';
import {CONFIG} from '../runtime-config.mjs';
const require=createRequire(import.meta.url);
const {Connection,PublicKey,Keypair,Transaction}=require('@solana/web3.js');
const {TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,getMint,getAccount,getExtensionTypes,ExtensionType,getAssociatedTokenAddressSync,createAssociatedTokenAccountIdempotentInstruction}=require('@solana/spl-token');
const mode=process.argv[2]||'--check';
if(!['--check','--create'].includes(mode))throw Error('Use --check or --create');
const conn=new Connection(process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com','finalized');
if(await conn.getGenesisHash()!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')throw Error('Mainnet required');
const mint=new PublicKey(CONFIG.mint);
const mintData=await conn.getAccountInfo(mint,'finalized');
const program=mintData?.owner;
if(!program||(!program.equals(TOKEN_PROGRAM_ID)&&!program.equals(TOKEN_2022_PROGRAM_ID)))throw Error('Invalid SPL mint');
const info=await getMint(conn,mint,'finalized',program);
if(info.freezeAuthority||info.decimals>9||getExtensionTypes(info.tlvData).some(x=>![ExtensionType.MetadataPointer,ExtensionType.TokenMetadata].includes(x)))throw Error('Mint incompatible with custody');
const wallets=resolveWallets();
const missing=[];
async function inspect(role,owner,ata){
 const raw=await conn.getAccountInfo(ata,'finalized');
 if(!raw){console.log(role+': MISSING '+ata.toBase58());return false;}
 const a=await getAccount(conn,ata,'finalized',program);
 if(!a.mint.equals(mint)||!a.owner.equals(owner)||a.isFrozen||a.delegate||a.closeAuthority||getExtensionTypes(a.tlvData).some(x=>x!==ExtensionType.ImmutableOwner))throw Error(role+': incompatible existing token account');
 console.log(role+': READY '+ata.toBase58()+' | raw balance '+a.amount.toString());return true;
}
console.log('Mainnet mint: '+mint.toBase58());
for(const [role,value] of Object.entries(wallets).filter(([role])=>role!=='treasury')){
 const owner=new PublicKey(value),ata=getAssociatedTokenAddressSync(mint,owner,false,program);
 console.log(role+' wallet: '+owner.toBase58());
 if(!await inspect(role,owner,ata))missing.push({role,owner,ata});
}
if(missing.length&&mode==='--create'){
 if(!process.env.RIFT_SETUP_PAYER_FILE)throw Error('Configure RIFT_SETUP_PAYER_FILE on your local workstation only (existing Solana CLI keypair with SOL)');
 const payer=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(process.env.RIFT_SETUP_PAYER_FILE,'utf8'))));
 const latest=await conn.getLatestBlockhash('finalized');
 const tx=new Transaction({feePayer:payer.publicKey,recentBlockhash:latest.blockhash});
 for(const {owner,ata} of missing)tx.add(createAssociatedTokenAccountIdempotentInstruction(payer.publicKey,ata,owner,mint,program));
 const fee=await conn.getFeeForMessage(tx.compileMessage(),'finalized');
 console.log('Payer: '+payer.publicKey.toBase58());
 console.log('Create '+missing.length+' missing ATA(s). Network fee estimate: '+String(fee.value)+' lamports PLUS refundable storage rent. No RIFTX transfers.');
 const rl=createInterface({input:process.stdin,output:process.stdout});const answer=await rl.question('Type CREATE ATA to authorize the SOL cost: ');rl.close();
 if(answer!=='CREATE ATA')throw Error('Cancelled; no transaction sent');
 tx.sign(payer);
 const sig=await conn.sendRawTransaction(tx.serialize(),{skipPreflight:false,maxRetries:3});
 console.log('Submitted: '+sig);
 const confirmation=await conn.confirmTransaction({...latest,signature:sig},'finalized');
 if(confirmation.value.err)throw Error('ATA creation failed; inspect signature');
 for(const {role,owner,ata} of missing)if(!await inspect(role,owner,ata))throw Error('Account still missing');
 console.log('Both required custody ATAs confirmed. Redeploy RIFT X to rerun startup checks.');
}else if(missing.length){
 console.log('Missing accounts: '+missing.map(x=>x.role).join(', ')+'. Run with --create only on the local operator machine, or create these ATAs independently.');
 process.exitCode=2;
}else console.log('Both required custody ATAs exist; Treasury uses native SOL. No transaction sent.');
