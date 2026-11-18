import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import worker, { CmsStore } from '../_worker.js';

const allowed = new Set(['bang-hang.html','admin.html','project_inventory.js','project_inventory.css','inventory_catalog.js','inventory_hub_page.js','inventory_hub.css']);
const assets = { async fetch(request) {
  let path = new URL(request.url).pathname.slice(1);
  if (path === 'bang-hang' || path === 'admin') path += '.html';
  if (!allowed.has(path)) return new Response('',{status:404});
  const type = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html';
  return new Response(await readFile(path),{headers:{'Content-Type':type+';charset=utf-8'}});
} };
const env = { ASSETS:assets, ADMIN_USER:'admin', ADMIN_PASS:'browser-example-password-123', JWT_SECRET:'browser-example-signing-secret-at-least-32-characters' };
const stores = new Map();
env.CMS_STORE = { idFromName:name=>name, get(name) {
  if (!stores.has(name)) {
    const values=new Map();
    const storage={get:async key=>structuredClone(values.get(key)),put:async(key,value)=>values.set(key,structuredClone(value)),transaction:fn=>fn(storage)};
    stores.set(name,new CmsStore({storage},env));
  }
  return stores.get(name);
} };
const server=http.createServer(async(req,res)=>{
  try {
    const chunks=[];for await (const chunk of req) chunks.push(chunk);
    const response=await worker.fetch(new Request('http://127.0.0.1'+req.url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})}),env);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  } catch {res.writeHead(500);res.end('Error');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'msedge'});
try {
  const page=await browser.newPage({viewport:{width:1366,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/bang-hang?project=alumi');
  await page.locator('.kp-inventory small').filter({hasText:'81'}).waitFor();
  assert.equal(await page.locator('#inventoryProject option').count(),32);
  await page.getByRole('searchbox',{name:'Tìm trong quỹ căn'}).fill('NOT-A-REAL-UNIT');
  await page.getByText('Không có căn phù hợp.').waitFor();
  await page.getByRole('searchbox',{name:'Tìm trong quỹ căn'}).fill('');
  await page.getByRole('spinbutton',{name:'Giá từ (tỷ)',exact:true}).fill('9999');
  await page.getByText('Không có căn phù hợp.').waitFor();
  await page.getByRole('spinbutton',{name:'Giá từ (tỷ)',exact:true}).fill('');
  await page.locator('#inventoryProject').selectOption('vistavanla');
  await page.locator('.kp-inventory small').filter({hasText:'119'}).waitFor();
  assert.equal(await page.locator('.kp-inventory-list article').count(),100);
  await page.getByRole('button',{name:'Xem thêm',exact:true}).click();
  assert.equal(await page.locator('.kp-inventory-list article').count(),119);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>scrollTo(0,0));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/inventory-hub-mobile.png',fullPage:false});
  await page.setViewportSize({width:1366,height:900});
  await page.goto(origin+'/admin?project=alumi');
  await page.locator('#loginUser').fill(env.ADMIN_USER);await page.locator('#loginPass').fill(env.ADMIN_PASS);
  await page.getByRole('button',{name:'Đăng Nhập An Toàn'}).click();
  await page.locator('#unitsTableBody tr').first().getByRole('button',{name:'Sửa',exact:true}).waitFor();
  assert.equal(await page.locator('#selProject').inputValue(),'alumi');
  assert.equal(await page.locator('#unitsTableBody tr').count(),81);
  const code=await page.locator('#unitsTableBody tr').last().locator('td').first().innerText();
  await page.locator('#unitSearch').fill(code);assert.equal(await page.locator('#unitsTableBody tr').count(),1);
  await page.getByRole('button',{name:'Sửa',exact:true}).click();
  await page.getByRole('dialog').locator('input[name=price]').fill('1234567890');
  await page.getByRole('dialog').locator('select[name=status]').selectOption('deposit');
  await page.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.querySelector('#unitsTableBody').textContent.includes('Đặt cọc'));
  assert.ok((await page.locator('#unitsTableBody').innerText()).includes('1,235 tỷ VNĐ'));
  await page.goto(origin+'/bang-hang?project=alumi');
  await page.getByRole('searchbox',{name:'Tìm trong quỹ căn'}).fill(code);
  await page.getByRole('button',{name:'Sửa giá và trạng thái',exact:true}).waitFor();
  await page.getByRole('button',{name:'Sửa giá và trạng thái',exact:true}).click();
  await page.getByRole('button',{name:'Về dữ liệu đồng bộ'}).click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  const result=await(await page.request.get(origin+'/api/inventory/alumi')).json();assert.notEqual(result.units[code].price,1234567890);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:'test-results/inventory-hub-desktop.png',fullPage:false});
  console.log('Browser OK: 32 projects, filters, pagination, mobile, admin deep link, search, edit and reset.');
} finally {await browser.close();server.close();}
