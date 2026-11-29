import test from 'node:test';
import assert from 'node:assert/strict';
import {solFeeLamports,usdPricePico,assertMinimum,checkSolFeeReceipt,encodeSignature} from '../custody/math.mjs';

test('1% native SOL fee uses integer arithmetic, with no deduction of RIFTX',()=>{
 const rift=usdPricePico('0.01'),sol=usdPricePico('150');
 assert.equal(solFeeLamports(10000n*1000000n,rift,sol,6),6666667n);
 assert.equal(solFeeLamports(1n,usdPricePico('0.000000012345'),sol,9),1n);
 assert.equal(usdPricePico('1.2345e-8'),12345n);
 assert.throws(()=>usdPricePico('0.0000000000001'));
 assert.throws(()=>usdPricePico('Infinity'));
 assert.throws(()=>solFeeLamports(1n,1n,0n,6));
 assert.doesNotThrow(()=>assertMinimum(2000n*1000000n,rift,6,1000000000000n));
 assert.throws(()=>assertMinimum(1999n*1000000n,rift,6,1000000000000n));
 assert.equal(encodeSignature(new Uint8Array(64)),'1'.repeat(64));
});
const cfg={memoProgram:'memo',tokenProgram:'token',mint:'mint',decimals:6,treasury:'treasury'};
function fixture(kind){
 const stake=kind==='stake',authority=stake?'user':kind==='unstake'?'principal':'rewards';
 const owner=kind==='stake'||kind==='compound'?'principal':'user';
 const keys=[...new Set(['user',authority,'src','dst','treasury'])],idx=k=>keys.indexOf(k);
 const order={created:100000,expires:200000,signature:'signature',authority,feePayer:'user',memo:'RIFT-X:id',blockhash:'hash',transfers:[{source:'src',destination:'dst',sourceOwner:authority,destinationOwner:owner,amount:'1000'}],solFee:{source:'user',destination:'treasury',lamports:'123'}};
 const bal=(k,n,o)=>({accountIndex:idx(k),owner:o,mint:'mint',uiTokenAmount:{amount:String(n),decimals:6}});
 const pre=keys.map(()=>1000000),post=[...pre];post[idx('user')]-=5123;post[idx('treasury')]+=123;
 const tx={blockTime:150,meta:{err:null,fee:5000,preBalances:pre,postBalances:post,preTokenBalances:[bal('src',1000,authority),bal('dst',0,owner)],postTokenBalances:[bal('src',0,authority),bal('dst',1000,owner)]},transaction:{signatures:['signature'],message:{recentBlockhash:'hash',accountKeys:keys.map(pubkey=>({pubkey,signer:pubkey==='user'||pubkey===authority})),instructions:[{programId:'token',parsed:{type:'transferChecked',info:{source:'src',destination:'dst',mint:'mint',authority,tokenAmount:{amount:'1000',decimals:6}}}},{programId:'11111111111111111111111111111111',parsed:{type:'transfer',info:{source:'user',destination:'treasury',lamports:123}}},{programId:'memo',parsed:'RIFT-X:id'}]}}};
 return {tx,order};
}
test('all four custody operations validate full RIFTX and separate SOL payment',()=>{
 for(const kind of ['stake','claim','unstake','compound']){const {tx,order}=fixture(kind);assert.equal(checkSolFeeReceipt(tx,order,cfg),true);}
});
test('reject altered native payment, extra instructions, signer and token accounting',()=>{
 for(const modify of [
  t=>t.transaction.message.instructions[1].parsed.info.lamports=122,
  t=>t.transaction.message.instructions[1].parsed.info.destination='other',
  t=>t.transaction.message.instructions[1].parsed.info.source='other',
  t=>t.transaction.message.instructions[1].programId='other',
  t=>t.transaction.message.instructions[0].parsed.info.tokenAmount.amount='990',
  t=>t.transaction.message.instructions.push(t.transaction.message.instructions[1]),
  t=>t.transaction.message.accountKeys.find(k=>k.pubkey==='rewards').signer=false,
  t=>t.meta.postBalances[0]++,
  t=>t.meta.postBalances[t.meta.postBalances.length-1]++,
  t=>t.meta.postTokenBalances[1].uiTokenAmount.amount='999',
  t=>t.transaction.message.recentBlockhash='wrong',
  t=>t.meta.err={InstructionError:[1,'Custom']}
 ]){const {tx,order}=fixture('claim');modify(tx);assert.throws(()=>checkSolFeeReceipt(tx,order,cfg));}
});
