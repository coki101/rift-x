import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createSetupAuth} from '../custody/setup-auth.mjs';
function encode(bytes){const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;for(const b of bytes)n=n*256n+BigInt(b);let s='';while(n){s=alphabet[Number(n%58n)]+s;n/=58n;}let i=0;while(i<bytes.length&&bytes[i]===0)i++;return '1'.repeat(i)+s;}
function identity(){const {privateKey,publicKey}=generateKeyPairSync('ed25519');return {privateKey,wallet:encode(publicKey.export({format:'der',type:'spki'}).subarray(-32))};}
test('administrator proof, replay rejection and session expiry',()=>{
 let time=100000;const admin=identity(),other=identity();const auth=createSetupAuth({allowedWallet:()=>admin.wallet,origin:'https://example.com',now:()=>time});
 assert.throws(()=>auth.issue(other.wallet));
 const c=auth.issue(admin.wallet);
 assert.match(c.message,/PRIVATE VAULT SETUP/);
 const request={wallet:admin.wallet,nonce:c.nonce,signature:sign(null,Buffer.from(c.message),admin.privateKey).toString('base64')};
 const token=auth.login(request);assert.equal(auth.session(token),admin.wallet);
 assert.throws(()=>auth.login(request));assert.equal(auth.session('wrong'),null);
 time+=900001;assert.equal(auth.session(token),null);
});
test('wrong signatures, expired challenges and wallet rotation are rejected',()=>{
 let time=100000;const admin=identity(),other=identity();let allowed=admin.wallet;const auth=createSetupAuth({allowedWallet:()=>allowed,origin:'https://example.com',now:()=>time});
 let c=auth.issue(admin.wallet);assert.throws(()=>auth.login({wallet:admin.wallet,nonce:c.nonce,signature:sign(null,Buffer.from(c.message),other.privateKey).toString('base64')}));
 c=auth.issue(admin.wallet);const login=()=>auth.login({wallet:admin.wallet,nonce:c.nonce,signature:sign(null,Buffer.from(c.message),admin.privateKey).toString('base64')});
 time+=120001;assert.throws(login);c=auth.issue(admin.wallet);const token=login();allowed=other.wallet;assert.equal(auth.session(token),null);
});
