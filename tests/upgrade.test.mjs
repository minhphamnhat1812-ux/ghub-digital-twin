import assert from 'node:assert/strict';
import test from 'node:test';
import { InventoryHub } from '../inventory-hub.mjs';
import { encryptBackup, decryptBackup } from '../operations.mjs';
const source = 'https://script.google.com/macros/s/EXAMPLE_deployment_id_01234567890/exec';
test('SWR returns the last good snapshot without waiting and coalesces background refresh', async () => {
  const values = new Map(); const storage = { get:async k=>structuredClone(values.get(k)), put:async(k,v)=>values.set(k,structuredClone(v)) };
  const previous = { configured:true,units:{'A-1':{code:'A-1',price:100,status:'listed'}},syncedAt:'2026-11-18T00:00:00Z' };
  values.set('hub_units_example',{source,checkedAt:0,data:previous});
  let finish, calls=0; const background=[];
  const fetcher = () => { calls++; return new Promise(resolve=>{finish=()=>resolve(Response.json({...previous,units:{'A-1':{...previous.units['A-1'],price:200}}}));}); };
  const hub = new InventoryHub(storage,{INVENTORY_HUB_URL:source},fetcher,p=>background.push(p));
  const [a,b] = await Promise.all([hub.inventory('example'),hub.inventory('example')]);
  assert.equal(a.units['A-1'].price,100); assert.equal(b.refreshing,true); assert.equal(calls,1);
  finish(); await Promise.all(background);
  assert.equal((await hub.inventory('example')).units['A-1'].price,200);
});
test('Encrypted backups reject another site, another key and modified ciphertext', async () => {
  const secret = Buffer.alloc(32,1).toString('base64');
  const data = { cms:{state:{revision:7,units:{demo:{'A-1':{inventoryPrice:1234}}}}} };
  const backup = await encryptBackup(data,secret,'bando');
  assert.doesNotMatch(JSON.stringify(backup), /inventoryPrice/);
  assert.deepEqual(await decryptBackup(backup,secret,'bando'),data);
  await assert.rejects(decryptBackup(backup,secret,'other'));
  await assert.rejects(decryptBackup(backup,Buffer.alloc(32,2).toString('base64'),'bando'));
  await assert.rejects(decryptBackup({...backup,ciphertext:'AAAA'+backup.ciphertext.slice(4)},secret,'bando'));
});

import { verifyBackupOIDC } from '../oidc.mjs';
test('Backup OIDC requires a valid GitHub signature, repository ID and exact operations workflow', async()=>{
  const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);jwk.kid='test';
  const env={BACKUP_OIDC_REPOSITORY:'owner/repo',BACKUP_OIDC_REPOSITORY_ID:'123'};
  const now=Math.floor(Date.now()/1000),base={iss:'https://token.actions.githubusercontent.com',aud:'bando-backup',exp:now+300,nbf:now-10,repository:'owner/repo',repository_id:'123',ref:'refs/heads/main',workflow_ref:'owner/repo/.github/workflows/bando-operations.yml@refs/heads/main'};
  const token=async claims=>{const head=Buffer.from(JSON.stringify({alg:'RS256',kid:'test'})).toString('base64url'),body=Buffer.from(JSON.stringify(claims)).toString('base64url'),message=head+'.'+body;return message+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(message))).toString('base64url');};
  const fetcher=async()=>Response.json({keys:[jwk]});
  assert.equal(await verifyBackupOIDC(await token(base),env,fetcher),true);
  for(const changes of [{repository_id:'124'},{workflow_ref:'owner/repo/.github/workflows/other.yml@refs/heads/main'},{ref:'refs/heads/bando'},{aud:'other'},{exp:now-1}])assert.equal(await verifyBackupOIDC(await token({...base,...changes}),env,fetcher),false);
  const valid=await token(base);assert.equal(await verifyBackupOIDC(valid.slice(0,-3)+'xxx',env,fetcher),false);
});

import { cleanInventory } from '../inventory-hub.mjs';
test('Retrieval time is never presented as the source editing time',()=>{
 const data={configured:true,units:{},syncedAt:'2026-11-19T00:00:00Z'};
 assert.equal(cleanInventory(data).sourceUpdatedAt,null);
 assert.equal(cleanInventory({...data,sourceUpdatedAt:'2026-11-18T00:00:00Z'}).sourceUpdatedAt,'2026-11-18T00:00:00.000Z');
});
