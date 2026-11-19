import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
const origin=process.env.TEST_URL||'http://127.0.0.1:3000';
const browser=await chromium.launch(process.argv.includes('--hardware')?{channel:'msedge',args:['--enable-webgl']}:{args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}}),requests=[],errors=[];
  page.on('request',request=>requests.push(request.url()));page.on('pageerror',error=>errors.push(error.message));
  const start=Date.now();await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.PORTAL_APP?.getCurrentProject()==='vhhl'&&window.PORTAL_APP.getMap().getLayer('vhhl-lots-extrusion'));
  const readyMs=Date.now()-start;
  assert.equal(await page.evaluate(()=>!!window.PROJECT_DATA),false,'Olympic data must stay unloaded on Ha Long home');
  assert.equal(requests.some(url=>/\/(?:data|blocks_data)(?:\.[a-f0-9]{16})?\.js(?:\?|$)/.test(url)),false);
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://bando.phamduyluc.com/');
  await page.locator('#zaloContactDialog[open]').waitFor();
  assert.equal(await page.locator('.zalo-contact-chat').getAttribute('href'),'https://zalo.me/099999999');
  assert.match(await page.locator('.zalo-contact-dialog').innerText(),/PHẠM DUY LỰC/);
  await page.getByRole('button',{name:'Đóng popup liên hệ',exact:true}).click();
  await page.locator('.zalo-contact-launcher').click();await page.locator('#zaloContactDialog[open]').waitFor();await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('#zaloContactDialog').open);
  await mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/bando-home-desktop.png'});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.screenshot({path:'test-results/bando-home-mobile.png'});
  assert.deepEqual(errors,[]);
  await writeFile('test-results/launch-report.json',JSON.stringify({origin,readyMs,initialProject:'vhhl',olympicDeferred:true,errors},null,2));
  console.log('Home, lazy dataset, branding, Zalo popup, mobile PASS; observed ready '+readyMs+'ms');
}finally{await browser.close();}
