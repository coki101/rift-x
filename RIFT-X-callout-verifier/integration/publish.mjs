// Run explicitly as the staking verifier operator, never from a public HTTP handler.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {config,settle,address} from '../src/core.mjs';
const env=k=>{if(!process.env[k])throw Error(`Missing ${k}`);return process.env[k];};
try{
 const wallet=process.argv[2],c=config();
 if(!address(wallet)||process.env.ALLOW_BOOST_PUBLISH!=='YES'||!c.approved||!c.settlementApproved)throw Error('Publishing disabled');
 if(Date.now()>=c.end)throw Error('Campaign ended');
 const root=resolve(env('STAKING_ROOT'));
 const require=createRequire(resolve(root,'package.json'));
 const {AnchorProvider,Wallet,Program,BN}=require('@coral-xyz/anchor');
 const {Connection,PublicKey,Keypair}=require('@solana/web3.js');
 const connection=new Connection(c.rpc,'finalized');
 if(await connection.getGenesisHash()!=='5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp')throw Error('Not Solana mainnet');
 const idl=JSON.parse(readFileSync(resolve(root,'target/idl/rift_staking.json'),'utf8'));
 const pid=new PublicKey(env('RIFT_PROGRAM_ID'));
 if(idl.address!==pid.toBase58())throw Error('IDL/program mismatch');
 const mint=new PublicKey(c.mint),admin=new PublicKey(env('RIFT_ADMIN')),user=new PublicKey(wallet);
 const key=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(env('RIFT_VERIFIER_WALLET'),'utf8'))));
 const provider=new AnchorProvider(connection,new Wallet(key),{commitment:'finalized',preflightCommitment:'finalized'});
 const program=new Program(idl,provider);
 const pda=(seed,...keys)=>PublicKey.findProgramAddressSync([Buffer.from(seed),...keys.map(k=>k.toBuffer())],pid)[0];
 const pool=pda('pool',mint,admin),position=pda('position',pool,user);
 const [p,q]=await Promise.all([program.account.pool.fetch(pool,'finalized'),program.account.position.fetch(position,'finalized')]);
 if(!p.mint.equals(mint)||!p.admin.equals(admin)||!p.verifier.equals(key.publicKey)||!q.pool.equals(pool)||!q.user.equals(user)||Number(p.maxMultiplier)!==c.cap)throw Error('Unexpected pool or position');
 const result=await settle(c,wallet),cents=BigInt(result.verifiedCents),current=BigInt(q.earningsCents.toString());
 if(cents<current)throw Error('Reduced settlement: incident review required, contract cannot decrease boost');
 if(cents===current){console.log(JSON.stringify({status:'UNCHANGED',verifiedCents:String(cents)}));process.exit(0);}
 if(Date.now()>=c.end||Date.now()-Date.parse(result.asOf)>300000)throw Error('Settlement expired');
 const signature=await program.methods.updateBoost(new BN(String(cents))).accountsStrict({pool,position,verifier:key.publicKey}).rpc({commitment:'finalized'});
 console.log(JSON.stringify({status:'PUBLISHED',signature,verifiedCents:String(cents)}));
}catch(e){console.error('No boost published:',e.message);process.exitCode=1;}
