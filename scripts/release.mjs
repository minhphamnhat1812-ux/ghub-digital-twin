import { mkdir, rm, cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import path from 'node:path';
const output=path.resolve('release');
if(path.dirname(output)!==process.cwd())throw new Error('Unsafe release path');
await rm(output,{recursive:true,force:true}); await mkdir(output);
await cp('dist',output+'/assets',{recursive:true});
await build({entryPoints:['_worker.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:output+'/worker.mjs',minify:true,legalComments:'none'});
const release=process.env.GITHUB_SHA||process.env.RELEASE_ID||'local';
const common={find_additional_modules:false,main:'worker.mjs',compatibility_date:'2026-11-19',workers_dev:true,preview_urls:false,assets:{directory:'./assets',binding:'ASSETS',run_worker_first:['/api','/api/*','/cms_db.json','/cms_state.js']},durable_objects:{bindings:[{name:'CMS_STORE',class_name:'CmsStore'}]},migrations:[{tag:'v1',new_sqlite_classes:['CmsStore']}],observability:{enabled:true,redact_query_string:true,head_sampling_rate:0.1,logs:{enabled:true,invocation_logs:true},traces:{enabled:true,head_sampling_rate:0.05}}};
for(const staging of [false,true])await writeFile(output+'/wrangler'+(staging?'.staging':'')+'.json',JSON.stringify({...common,name:staging?'bando-map-staging':'bando-map',vars:{SITE_ID:staging?'bando-staging':'bando',REQUIRE_REVISION:'1',RELEASE_ID:release,...(!staging?{BACKUP_OIDC_REPOSITORY:'minhphamnhat1812-ux/ghub-digital-twin',BACKUP_OIDC_REPOSITORY_ID:'1442387685'}:{})}},null,2));
const files={};
async function walk(dir,prefix=''){for(const entry of await readdir(dir,{withFileTypes:true})){const name=prefix+entry.name;if(entry.isSymbolicLink())throw new Error('Symlink in release');if(entry.isDirectory())await walk(path.join(dir,entry.name),name+'/');else files[name]=createHash('sha256').update(await readFile(path.join(dir,entry.name))).digest('hex');}}
await walk(output);await writeFile(output+'/artifact.json',JSON.stringify({schema:1,site:'bando',commit:release,files},null,2));
console.log('Release packaged: '+Object.keys(files).length+' files; commit '+release);
