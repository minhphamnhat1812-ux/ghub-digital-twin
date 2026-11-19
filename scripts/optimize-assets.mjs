import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const require=createRequire(import.meta.url);let sharp;try{sharp=require('sharp');}catch{sharp=require('../.wrangler/tooling/node_modules/sharp');}
const source='vhhl_ground.jpg',output='optimized-assets';await mkdir(output,{recursive:true});
const input=await readFile(source),sourceHash=createHash('sha256').update(input).digest('hex');
const checkpoint=await readFile(output+'/manifest.json','utf8').then(JSON.parse,()=>null);
if(checkpoint?.sourceHash===sourceHash && checkpoint.tool===sharp.versions.sharp && checkpoint.approvedQuality===85 && (!checkpoint.accepted || await readFile(output+'/vhhl_ground.webp').then(data=>createHash('sha256').update(data).digest('hex')===checkpoint.outputHash,()=>false))){console.log('Optimization checkpoint unchanged');process.exit(0);}
const result=await sharp(input).webp({quality:85,effort:6}).toBuffer();
const meta=await sharp(input).metadata();
const a=await sharp(input).removeAlpha().raw().toBuffer(),b=await sharp(result).removeAlpha().raw().toBuffer();
if(a.length!==b.length)throw new Error('Image dimensions changed');let squared=0;for(let i=0;i<a.length;i++)squared+=(a[i]-b[i])**2;
const psnr=squared===0?99:10*Math.log10(255**2/(squared/a.length));
const accepted=result.length<input.length && psnr>=38;
const manifest={schema:1,source,sourceHash,tool:sharp.versions.sharp,width:meta.width,height:meta.height,approvedQuality:85,bytesBefore:input.length,bytesAfter:result.length,psnr,accepted,asset:'vhhl_ground.webp',outputHash:createHash('sha256').update(result).digest('hex')};
if(accepted)await writeFile(output+'/vhhl_ground.webp',result);
await writeFile(output+'/manifest.json',JSON.stringify(manifest,null,2));console.log(JSON.stringify(manifest));
