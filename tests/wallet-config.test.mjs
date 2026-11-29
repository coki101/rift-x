import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveWallets} from '../custody/wallet-config.mjs';

// Public, valid 32-byte addresses used only as fixtures; never custody destinations.
const a='11111111111111111111111111111111';
const b='So11111111111111111111111111111111111111112';
const c='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const file={principal:a,rewards:b,treasury:c};
const env={RIFT_PRINCIPAL_WALLET:a,RIFT_REWARDS_WALLET:b,RIFT_TREASURY_WALLET:c};
const blank={principal:'',rewards:'',treasury:''};
test('complete code configuration',()=>assert.deepEqual(resolveWallets({},file),file));
test('fallback to environment',()=>assert.deepEqual(resolveWallets(env,blank),file));
test('matching environment accepted',()=>assert.deepEqual(resolveWallets(env,file),file));
test('partial, conflicting, invalid and duplicate configuration rejected',()=>{
 assert.throws(()=>resolveWallets(env,{...blank,principal:a}));
 assert.throws(()=>resolveWallets({...env,RIFT_REWARDS_WALLET:c},file));
 assert.throws(()=>resolveWallets({},blank));
 assert.throws(()=>resolveWallets({},{...file,principal:'invalid'}));
 assert.throws(()=>resolveWallets({},{...file,principal:b}));
});
