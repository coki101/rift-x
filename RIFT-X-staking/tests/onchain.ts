import * as anchor from '@coral-xyz/anchor';
import {Keypair,SystemProgram,LAMPORTS_PER_SOL} from '@solana/web3.js';
import {TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID,createMint,getOrCreateAssociatedTokenAccount,mintTo,setAuthority,AuthorityType,getAccount} from '@solana/spl-token';
import assert from 'node:assert/strict';
import {addresses,UNLOCK_AT} from '../client';
const bn=(x:number|bigint)=>new anchor.BN(x.toString());
// Integration tests are intended for a local validator before the immutable deadline.
// A time-warp harness is still required for post-deadline integration coverage.
describe('RIFT staking local validator',()=>{
 const provider=anchor.AnchorProvider.env();anchor.setProvider(provider);const program=anchor.workspace.RiftStaking as anchor.Program<any>;
 const payer=(provider.wallet as anchor.Wallet).payer;
 for(const tokenProgram of [TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID])it(`deposit / verify / claim / protect vaults (${tokenProgram.toBase58()})`,async()=>{
  const connection=provider.connection,admin=payer.publicKey,user=Keypair.generate(),oracle=Keypair.generate(),verifier=Keypair.generate();
  const tx=await connection.requestAirdrop(user.publicKey,2*LAMPORTS_PER_SOL);await connection.confirmTransaction(tx,'confirmed');
  const mint=await createMint(connection,payer,admin,null,6,undefined,undefined,tokenProgram);
  const source=await getOrCreateAssociatedTokenAccount(connection,payer,mint,admin,false,'confirmed',undefined,tokenProgram);
  const userTokens=await getOrCreateAssociatedTokenAccount(connection,payer,mint,user.publicKey,false,'confirmed',undefined,tokenProgram);
  await mintTo(connection,payer,mint,source.address,payer,1000000000000n,[],undefined,tokenProgram);
  await mintTo(connection,payer,mint,userTokens.address,payer,1000000000000n,[],undefined,tokenProgram);
  await setAuthority(connection,payer,mint,payer,AuthorityType.MintTokens,null,[],undefined,tokenProgram);
  const {pool,principalVault,rewardVault,feeVault,position}=addresses(program.programId,mint,admin,user.publicKey);
  await program.methods.initialize(oracle.publicKey,verifier.publicKey,admin,10).accountsStrict({admin,mint,pool,principalVault,rewardVault,feeVault,tokenProgram,systemProgram:SystemProgram.programId}).rpc();
  await program.methods.openPosition().accountsStrict({user:user.publicKey,pool,position:position!,systemProgram:SystemProgram.programId}).signers([user]).rpc();
  const a={user:user.publicKey,pool,position:position!,mint,userTokens:userTokens.address,principalVault,rewardVault,feeVault,tokenProgram};
  const stake=(gross:bigint)=>program.methods.stake(bn(gross),bn(gross-gross/100n)).accountsStrict(a).signers([user]).rpc();
  await assert.rejects(stake(100000000000n),/StalePrice|Price missing/);
  const now=await connection.getBlockTime(await connection.getSlot('confirmed'));assert(now&&now<UNLOCK_AT,'Run test with validator clock before deadline');
  await assert.rejects(program.methods.updatePrice(bn(200000000),bn(now!-2)).accountsStrict({oracle:admin,pool}).rpc());
  await program.methods.updatePrice(bn(200000000),bn(now!-2)).accountsStrict({oracle:oracle.publicKey,pool}).signers([oracle]).rpc();
  await assert.rejects(stake(99999999999n),/Minimum/);
  await assert.rejects(stake(100000000000n),/InsufficientReserve|Reward reserve/);
  await program.methods.fundRewards(bn(500000000000n)).accountsStrict({funder:admin,pool,mint,source:source.address,rewardVault,tokenProgram}).rpc();
  await stake(100000000000n);
  assert.equal((await getAccount(connection,principalVault,'confirmed',tokenProgram)).amount,99000000000n);
  assert.equal((await getAccount(connection,feeVault,'confirmed',tokenProgram)).amount,1000000000n);
  await assert.rejects(program.methods.unstake(bn(0),bn(0)).accountsStrict(a).signers([user]).rpc(),/Locked|Capital is locked/);
  await assert.rejects(program.methods.updateBoost(bn(3000)).accountsStrict({verifier:admin,pool,position:position!}).rpc());
  await program.methods.updateBoost(bn(3000)).accountsStrict({verifier:verifier.publicKey,pool,position:position!}).signers([verifier]).rpc();
  await assert.rejects(program.methods.updateBoost(bn(2000)).accountsStrict({verifier:verifier.publicKey,pool,position:position!}).signers([verifier]).rpc(),/InvalidEarnings|Cumulative earnings/);
  await new Promise(r=>setTimeout(r,3500));
  await program.methods.claim(bn(1),bn(1)).accountsStrict(a).signers([user]).rpc();
  const p:any=await (program.account as any).position.fetch(position!);assert.equal(p.multiplier,3);assert.equal(p.claimed.toString(),'1');assert.equal(p.principal.toString(),'99000000000');
  await assert.rejects(program.methods.claim(bn(1000000000000n),bn(0)).accountsStrict(a).signers([user]).rpc(),/InvalidAmount|Invalid amount/);
  await assert.rejects(program.methods.claim(bn(1),bn(0)).accountsStrict({...a,rewardVault:principalVault}).signers([user]).rpc());
 });
});
