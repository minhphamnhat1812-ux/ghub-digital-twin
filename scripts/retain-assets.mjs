import { readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const origin = 'https://bando-map.minh-phamnhat1812.workers.dev';
export async function retainAssets(output='dist') {
  const response = await fetch(origin+'/asset-manifest.json',{signal:AbortSignal.timeout(10000),cache:'no-store'});
  if(response.status===503) { const bootstrap=await response.clone().json().catch(()=>null); if(bootstrap?.status==='preparing' && bootstrap.ok===false){console.log('First deployment: bootstrap Worker');return;} }
  if(response.status===404 || (response.ok && !response.headers.get('content-type')?.includes('application/json'))) { console.log('Legacy site: no previous hashed release');return; }
  if(!response.ok)throw new Error('Previous release manifest unavailable');
  const previous=await response.json();if(previous.schema!==1||!previous.assets)throw new Error('Invalid previous manifest');
  const items=Object.values(previous.assets);if(items.length>500)throw new Error('Previous manifest too large');let retained=0;
  for(let i=0;i<items.length;i+=4)await Promise.all(items.slice(i,i+4).map(async item=>{
    if(!/^[a-zA-Z0-9_-]+\.[a-f0-9]{16}\.(js|css)$/.test(item.path)||!Number.isInteger(item.bytes)||item.bytes>25*1024*1024||item.bytes<0||!/^[a-f0-9]{64}$/.test(item.sha256))throw new Error('Invalid asset record');
    if(await stat(output+'/'+item.path).then(()=>true,()=>false))return;
    const r=await fetch(origin+'/'+item.path,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error('Previous asset missing: '+item.path);
    const reader=r.body.getReader(),chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>item.bytes){await reader.cancel();throw new Error('Asset exceeds expected size');}chunks.push(value);}
    const data=Buffer.concat(chunks);if(data.length!==item.bytes||createHash('sha256').update(data).digest('hex')!==item.sha256)throw new Error('Previous asset hash mismatch');
    await writeFile(output+'/'+item.path,data);retained++;
  }));console.log('Retained '+retained+' previous release assets for open tabs');
}
if(process.argv[1]?.endsWith('retain-assets.mjs'))await retainAssets(process.argv[2]||'dist');
