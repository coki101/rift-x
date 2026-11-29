import {config,settle,address} from './core.mjs';
const wallet=process.argv[2];
try{if(!address(wallet))throw Error('Usage: npm run verify -- WALLET');const result=await settle(config(),wallet);console.log(JSON.stringify(result,null,2));}catch(e){console.error('No boost authorized:',e.message);process.exitCode=1;}
