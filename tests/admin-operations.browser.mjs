import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const secretsFile=process.env.TEST_SECRETS_FILE||'.dev.vars';
const raw=await readFile(secretsFile,'utf8');
const secrets=secretsFile.endsWith('.json')?JSON.parse(raw):Object.fromEntries(raw.trim().split(/\r?\n/).map(line=>{const at=line.indexOf('=');return [line.slice(0,at),JSON.parse(line.slice(at+1))];}));
const origin=process.env.TEST_URL||'http://127.0.0.1:3000';
const browser=await chromium.launch(process.argv.includes('--hardware')?{channel:'msedge'}:{});
try {
 const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin+'/admin?project=alumi');
 await page.locator('#loginUser').fill(secrets.ADMIN_USER);await page.locator('#loginPass').fill(secrets.ADMIN_PASS);await page.getByRole('button',{name:'Đăng Nhập An Toàn'}).click();
 await page.locator('#unitsTableBody tr').first().getByRole('button',{name:'Sửa',exact:true}).waitFor();assert.ok(await page.locator('#unitsTableBody tr').count()>0);
 await page.locator('#unitsTableBody tr').first().getByRole('button',{name:'Sửa',exact:true}).click();await page.getByRole('dialog').locator('input[name=price]:enabled').waitFor();await page.getByRole('dialog').getByRole('button',{name:'Đóng',exact:true}).click();
 if (['127.0.0.1','localhost'].includes(new URL(origin).hostname)) {
   const code=await page.locator('#unitsTableBody tr').first().locator('td').first().innerText();
   await page.locator('button[onclick="switchTab(\'excel\')"]').click();
   page.once('dialog',dialog=>dialog.accept());
   await page.locator('input[onchange="importCSVFile(event)"]').setInputFiles({name:'inventory.csv',mimeType:'text/csv',buffer:Buffer.from('code,status,price,area\n'+code+',listed,987654321,\n')});
   await page.locator('#toast').filter({hasText:'Đã nhập bảng hàng.'}).waitFor();
   const inventory=await (await page.request.get(origin+'/api/inventory/alumi')).json();assert.equal(inventory.units[code].price,987654321);assert.equal(inventory.units[code].status,'listed');
 }
 await page.locator('button[onclick="switchTab(\'audit\')"]').click();await page.getByRole('button',{name:'Kiểm tra hệ thống',exact:true}).click();await page.locator('#operationsStatus').filter({hasText:'Sẵn sàng'}).waitFor();
 const downloadEvent=page.waitForEvent('download');await page.getByRole('button',{name:'Sao lưu mã hóa',exact:true}).click();const download=await downloadEvent;await download.saveAs('test-results/admin-operations.encrypted.json');
 const envelope=JSON.parse(await readFile('test-results/admin-operations.encrypted.json','utf8'));assert.equal(envelope.site,'bando');assert.ok(envelope.ciphertext);
 await page.locator('input[onchange^="previewRestore"]').setInputFiles('test-results/admin-operations.encrypted.json');await page.getByRole('dialog').getByRole('button',{name:'Khôi phục CMS',exact:true}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'Đóng',exact:true}).click();
 assert.deepEqual(errors,[]);console.log('Admin operations PASS: login, inventory, editor, health, encrypted download and restore preview; production checks are read/preview only; CSV writes use the local fixture');
}catch(error){ const active=browser.contexts()[0]?.pages()[0]; await (await import('node:fs/promises')).writeFile('test-results/admin-failure.txt',String(error.stack)+'\n'+(active?await active.locator('body').innerText():'')); throw error; }finally{await browser.close();}
