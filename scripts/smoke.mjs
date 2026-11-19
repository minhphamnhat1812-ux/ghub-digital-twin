import assert from 'node:assert/strict';
const origin=process.env.TEST_URL;
if(!origin || new URL(origin).protocol!=='https:')throw new Error('Set TEST_URL to the intended deployed Worker');
const request=async path=>{const r=await fetch(origin+path,{signal:AbortSignal.timeout(20000),cache:'no-store'});assert.equal(r.status,200,path);return r;};
for(let i=0;i<3;i++){
  try {
    const health=await (await request('/api/health/ready')).json();assert.equal(health.ok,true);if(process.env.EXPECTED_COMMIT)assert.equal(health.release,process.env.EXPECTED_COMMIT);
    const projects=await (await request('/api/projects')).json();assert.ok(projects.projects.length>=32);
    const inventory=await (await request('/api/inventory/alumi')).json();assert.ok(Object.keys(inventory.units).length>=1);
    const home=await (await request('/')).text();assert.ok(home.includes('Phạm Duy Lực'));assert.match(home,/vhhl/);assert.doesNotMatch(home,/<script[^>]+src=["'](?:data|blocks_data)\.js/);
    const manifest=await (await request('/asset-manifest.json')).json();assert.equal(manifest.schema,1);
    const asset=await request('/'+manifest.assets['app.js'].path);assert.match(asset.headers.get('cache-control'),/immutable/);
    const admin=await request('/admin');assert.match(admin.headers.get('cache-control'),/no-store/);
    console.log('Deployed smoke PASS: '+health.release);break;
  } catch(error){if(i===2)throw error;await new Promise(resolve=>setTimeout(resolve,3000));}
}
