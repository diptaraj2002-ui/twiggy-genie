// Local UI checks. Set FULL_CLOCK=1 to wait for real simulated delivery.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
process.env.NO_LISTEN='1'
process.env.DB_PATH=':memory:'
process.env.ENABLE_GEMINI='0'
async function run(){
 const {server}=await import('../server.js')
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const base='http://127.0.0.1:'+server.address().port
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const errors=[]
  const page=await browser.newPage({viewport:{width:1280,height:890}})
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.goto(base)
  await page.waitForSelector('#grid .card')
  const say=async t=>{
   await page.fill('#msg',t)
   await page.click('#send')
   await page.waitForSelector('#send:enabled')
  }
  await say('order something spicy within 30 minutes under ₹300, no peanuts')
  assert.ok(await page.locator('#feed details').count())
  await page.click('[data-act=yes]')
  await page.waitForSelector('#tracking progress')
  await page.click('#tracking button')
  await page.waitForSelector('#tracking h3:has-text("CANCELLED")')
  console.log('PASS desktop guest chat, trace, preview, checkout and cancellation')
  await page.setViewportSize({width:360,height:780})
  await page.reload()
  await page.waitForSelector('#grid .card')
  assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await page.click('#account')
  await page.click('[data-act=signup]')
  await page.fill('[name=login]','uitester')
  await page.fill('[name=password]','test-only-pass')
  await page.click('#auth button')
  await page.selectOption('[name=city]','Pune')
  await page.check('[value=peanut]')
  await page.click('#profile button')
  await page.waitForSelector('#location:has-text("Pune")')
  await page.waitForSelector('#prefs:has-text("peanut")')
  await page.fill('#query','dosa')
  await page.locator('[data-act=menu]').first().click()
  await page.locator('#modal [data-act=add]').first().click()
  await page.waitForSelector('#basket:has-text("1")')
  await page.locator('#cart [data-act=set]').last().click()
  await page.waitForSelector('#basket:has-text("2")')
  await page.click('#account')
  await page.click('[data-act=logout]')
  await page.waitForSelector('#account:has-text("Sign in")')
  await page.click('#account')
  await page.fill('[name=login]','uitester')
  await page.fill('[name=password]','test-only-pass')
  await page.click('#auth button')
  await page.waitForSelector('#basket:has-text("2")')
  console.log('PASS mobile layout, profile, allergy, menu search, quantity, sign-out and cart recovery')
  await page.click('[data-act=preview]')
  await page.waitForSelector('#send:enabled')
  await page.click('button[data-act=yes]')
  await page.waitForSelector('#send:enabled')
  if(await page.locator('button[data-act=yes]:enabled').count())await page.click('button[data-act=yes]:enabled')
  await page.waitForSelector('#tracking h3:has-text("PLACED")')
  const report=await browser.newPage()
  report.on('pageerror',e=>errors.push(e.message))
  report.setDefaultTimeout(5000)
  await report.goto(base+'/evaluation')
  await report.waitForSelector('tbody tr')
  assert.equal(await report.locator('tbody tr').count(),40)
  console.log('PASS mobile checkout and report with 40 rows')
  if(process.env.FULL_CLOCK==='1'){
   for(const stage of ['ACCEPTED','PREPARING','OUT FOR DELIVERY','DELIVERED']){
    await page.waitForSelector('#tracking h3:has-text("'+stage+'")',{timeout:40000})
    await page.waitForSelector('#feed .bubble:has-text("'+stage+'")')
    console.log('PASS live UI and chat',stage)
   }
  }
  assert.deepEqual(errors,[])
 }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exit(1)})

