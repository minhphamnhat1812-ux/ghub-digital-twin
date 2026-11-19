import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
const origin=process.env.TEST_URL||'http://127.0.0.1:3000';
const browser=await chromium.launch(process.argv.includes('--hardware')?{channel:'msedge',args:['--enable-webgl']}:{args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}}),requests=[],errors=[];
  page.setDefaultTimeout(60000);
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
  const cleanAttribution=await page.evaluate(()=>{
    const clean=ghubSanitizeAttribution('<details open onload=alert(1) ontoggle=alert(1)>Bad</details><a href="javascript:alert(1)" onclick="alert(1)" onmouseover="alert(1)">bad</a><a href="https://www.openstreetmap.org/copyright">OSM</a>');
    const wrapper=document.createElement('div');wrapper.innerHTML=clean;
    return { dangerous:[...wrapper.querySelectorAll('*')].some(node=>[...node.attributes].some(attr=>/^on/i.test(attr.name)||/javascript:/i.test(attr.value))), osm:!!wrapper.querySelector('a[href="https://www.openstreetmap.org/copyright"]') };
  });
  assert.equal(cleanAttribution.dangerous,false);assert.equal(cleanAttribution.osm,true);
  assert.equal(requests.some(url=>url.includes('unpkg.com/maplibre')||url.includes('unpkg.com/three')),false);
  await page.route('https://tiles.openfreemap.org/styles/positron',route=>route.abort());
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.PORTAL_APP?.getCurrentProject()==='vhhl'&&window.PORTAL_APP.getMap().getLayer('fallback-background')&&window.PORTAL_APP.getMap().getLayer('vhhl-lots-extrusion'));
  assert.deepEqual(errors,[]);
  await writeFile('test-results/launch-report.json',JSON.stringify({origin,readyMs,initialProject:'vhhl',olympicDeferred:true,errors},null,2));
  console.log('Home, lazy dataset, branding, Zalo popup, mobile PASS; observed ready '+readyMs+'ms');
 }catch(error){await mkdir('test-results',{recursive:true});await writeFile('test-results/launch-failure.txt',String(error.stack));throw error;}finally{await browser.close();}
