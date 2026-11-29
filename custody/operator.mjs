// Run locally on the operator's secure machine, never on the public web server.
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createInterface} from 'node:readline/promises';
const require=createRequire(import.meta.url);
const base=new URL(process.env.RIFT_OPERATOR_URL||'https://invalid.example');
if(base.protocol!=='https:'&&base.hostname!=='localhost')throw Error('HTTPS required');
const secret=process.env.RIFT_OPERATOR_TOKEN;if(!secret||secret.length<32)throw Error('Operator token required');
async function api(path,data){const r=await fetch(new URL('/api/custody/admin/'+path,base),{method:data===undefined?'GET':'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(60000)});const result=await r.json();if(!r.ok||result.error)throw Error(result.error||'Operator request failed');return result;}
const [cmd,id,signature]=process.argv.slice(2);
if(cmd==='list')console.log(JSON.stringify(await api('orders'),null,2));
else if(['pause','resume','reconcile'].includes(cmd))console.log(await api(cmd,{}));
else if(cmd==='finalize')console.log(await api('finalize',{id,signature}));
else if(cmd==='prepare')console.log(await api('prepare',{id}));
else if(cmd==='approve'){
 if(!/^[a-f0-9-]{36}$/i.test(id||''))throw Error('Order UUID required');
 const {Connection,Transaction,Keypair,PublicKey}=require('@solana/web3.js');
 const {decodeTransferCheckedInstruction,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID}=require('@solana/spl-token');
 const order=await api('prepare',{id});const tx=Transaction.from(Buffer.from(order.wire,'base64'));
 const local=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(process.env.RIFT_OPERATOR_KEYPAIR_FILE,'utf8'))));
 if(local.publicKey.toBase58()!==order.authority||!tx.feePayer.equals(local.publicKey))throw Error('Wrong local signing wallet');
 const expectedMint=process.env.RIFT_MINT;if(!expectedMint)throw Error('Set and verify RIFT_MINT locally');
 for(const ix of tx.instructions.slice(0,-1)){if(!ix.programId.equals(TOKEN_PROGRAM_ID)&&!ix.programId.equals(TOKEN_2022_PROGRAM_ID))throw Error('Unexpected token program');const decoded=decodeTransferCheckedInstruction(ix,ix.programId);if(decoded.keys.mint.pubkey.toBase58()!==expectedMint||!decoded.keys.owner.pubkey.equals(local.publicKey))throw Error('Mint/authority mismatch');console.log({source:decoded.keys.source.pubkey.toBase58(),destination:decoded.keys.destination.pubkey.toBase58(),amount:decoded.data.amount.toString(),decimals:decoded.data.decimals});}
 const memo=tx.instructions.at(-1);if(memo.programId.toBase58()!=='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'||memo.data.toString()!=='RIFT-X:'+id)throw Error('Invalid memo');
 const conn=new Connection(process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com','finalized');if(await conn.getGenesisHash()!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d')throw Error('Wrong network');
 if(Date.now()>order.expires)throw Error('Prepared transaction expired. Review manually; no automatic replacement.');
 console.log('Verify recipient and amounts independently against the requested order. This will transfer real tokens.');
 const rl=createInterface({input:process.stdin,output:process.stdout});const answer=await rl.question('Type the order ID to authorize: ');rl.close();if(answer!==id)throw Error('Cancelled');
 tx.sign(local);
 // Persist the signed transaction before broadcasting; do not generate a second transaction.
 const journal='rift-payout-'+id+'.json';await writeFile(journal,JSON.stringify({id,wire:tx.serialize().toString('base64')},null,2),{flag:'wx',mode:0o600});
 const sig=await conn.sendRawTransaction(tx.serialize(),{skipPreflight:false,maxRetries:3});console.log('Submitted signature:',sig);
 console.log(await api('finalize',{id,signature:sig}));
 console.log('If awaiting finality, run finalize with the same signature. If the network response was lost, inspect the saved signed transaction and on-chain history; never create a replacement automatically.');
}else throw Error('Commands: list | pause | resume | reconcile | prepare ID | approve ID | finalize ID SIGNATURE');
