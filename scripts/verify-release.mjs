import { readFile,readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const manifest=JSON.parse(await readFile('release/artifact.json','utf8'));
assert.equal(manifest.schema,1);assert.equal(manifest.site,'bando');
if(process.env.EXPECTED_COMMIT)assert.equal(manifest.commit,process.env.EXPECTED_COMMIT);
const seen=[];async function walk(dir,prefix=''){for(const entry of await readdir(dir,{withFileTypes:true})){assert.ok(!entry.isSymbolicLink());const name=prefix+entry.name;if(entry.isDirectory())await walk(dir+'/'+entry.name,name+'/');else if(name!=='artifact.json'){assert.equal(createHash('sha256').update(await readFile(dir+'/'+entry.name)).digest('hex'),manifest.files[name],name);seen.push(name);}}}
await walk('release');assert.equal(seen.length,Object.keys(manifest.files).length);console.log('Verified immutable release '+manifest.commit);
