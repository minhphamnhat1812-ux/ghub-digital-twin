import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const versions=[
  ['vendor_maplibre.js','https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js','be9633c4d870e26fb37f1cfe5c5a77181667114003ea16207ac7850d8da8add1'],
  ['vendor_maplibre.css','https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css','576b085fdd9487a65a19215328c1e086c07ce5bf6da09b666b3806d3d008dae9']
];
export function sanitizeAttribution(html) {
  const template=document.createElement('template');template.innerHTML=html;
  for(const node of [...template.content.querySelectorAll('*')]){
    if(!['A','ABBR','B','I','EM','STRONG','SPAN'].includes(node.tagName)){node.replaceWith(document.createTextNode(node.textContent||''));continue;}
    for(const attribute of [...node.attributes]){
      const name=attribute.name.toLowerCase();
      if(name==='href'&&node.tagName==='A'){
        try{const url=new URL(attribute.value,'https://maplibre.org');if(!['https:','http:'].includes(url.protocol))node.removeAttribute(attribute.name);}catch{node.removeAttribute(attribute.name);}
      }else if(!['title'].includes(name))node.removeAttribute(attribute.name);
    }
    if(node.tagName==='A'){node.setAttribute('target','_blank');node.setAttribute('rel','noopener noreferrer');}
  }
  return template.innerHTML;
}
export async function vendorAssets(output){
  const cache='.wrangler/vendor';await mkdir(cache,{recursive:true});
  for(const [file,url,hash] of versions){
    let data=await readFile(cache+'/'+file).catch(()=>null);
    if(!data||createHash('sha256').update(data).digest('hex')!==hash){
      const response=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!response.ok)throw new Error('Vendor download failed');
      const reader=response.body.getReader(),chunks=[];let size=0;
      while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4*1024*1024){await reader.cancel();throw new Error('Vendor exceeds limit');}chunks.push(value);}
      data=Buffer.concat(chunks);if(createHash('sha256').update(data).digest('hex')!==hash)throw new Error('Vendor integrity mismatch');await writeFile(cache+'/'+file,data);
    }
    let text=data.toString('utf8');
    if(file.endsWith('.js')){
      const target='this._innerContainer.innerHTML=i';
      if(text.split(target).length!==2)throw new Error('Attribution patch target changed');
      text='function ghubSanitizeAttribution(html){return ('+sanitizeAttribution.toString()+')(html);}\n'+text.replace(target,'this._innerContainer.innerHTML=ghubSanitizeAttribution(i)');
    }
    await writeFile(output+'/'+file,text);
  }
  for(const file of await readdir(output)){
    if(!file.endsWith('.html')&&file!=='app.js')continue;
    let text=await readFile(output+'/'+file,'utf8');
    for(const [name,url] of versions)text=text.replaceAll(url,name);
    text=text.replaceAll('https://unpkg.com/three@0.160.0/build/three.min.js','vendor_three.js');
    await writeFile(output+'/'+file,text);
  }
}
