const {chromium}=require('playwright')
const assert=require('node:assert/strict')
process.env.NO_LISTEN='1'
process.env.DB_PATH=':memory:'
process.env.ENABLE_GEMINI='0'
async function run(){
 const {server}=await import('./server.js')
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const base='http://127.0.0.1:'+server.address().port
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const errors=[]
  const host=await browser.newPage(),guest=await browser.newPage({viewport:{width:360,height:760}})
  for(const p of [host,guest]){p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message))}
  await host.addInitScript(()=>{
   window.SpeechRecognition=class {start(){this.onresult({results:[[{transcript:'two dosas'}]]});this.onend()}}
   Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[{localService:true,lang:'en-IN'}],cancel(){},speak(x){window.lastReply=x.text}}})
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}}
  })
  await host.goto(base)
  await host.waitForSelector('#grid .card')
  await host.click('#mic');await host.click('#record')
  assert.equal(await host.inputValue('#msg'),'two dosas')
  assert.equal(await host.locator('#feed .mine').count(),0)
  await host.click('#send');await host.waitForFunction(()=>window.lastReply)
  await host.click('#read')
  console.log('PASS simulated voice, review before send, spoken reply and mute')
  await host.click('#meal');await host.waitForSelector('#content .card');await host.click('#close')
  await host.click('#group');await host.click('#share')
  await host.waitForSelector('#invite')
  const url=await host.inputValue('#invite')
  await host.click('#close')
  await guest.goto(url)
  const before=await host.locator('#basket').innerText()
  await guest.locator('[data-group]').first().click()
  await guest.waitForSelector('button:has-text("Added!")')
  await host.waitForFunction(old=>document.querySelector('#basket').innerText!==old,before)
  assert.equal(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await host.click('#group');await host.click('#revoke')
  await guest.click('#sync');await guest.waitForSelector('#error:has-text("expired")')
  assert.deepEqual(errors,[])
  console.log('PASS meal picks, mobile invite, shared addition and revocation')
 }finally{await browser.close();server.close()}
}
run().catch(e=>{console.error(e);process.exit(1)})
