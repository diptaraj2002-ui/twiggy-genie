import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {user,stop} from './harness.js'
import {interpret} from '../agent.js'
after(stop)
test('allergy acknowledgement carries through to the next search',async()=>{
 const u=await user()
 assert.match((await u.chat('I am allergic to peanuts')).message,/exclude.*peanut/)
 const r=await u.chat('dessert under 300')
 assert.ok(r.options.length&&r.options.every(d=>!d.allergens.includes('peanut')))
})
test('cheaper dosa does not silently switch to a different food',async()=>{
 const u=await user()
 const first=await u.chat('Show me dosa')
 const r=await u.chat('Show me cheaper options')
 if(r.options.length)assert.ok(r.options.every(d=>/dosa/i.test(d.name)&&d.price<first.options[0].price))
 else assert.match(r.message,/No cheaper dosa/)
})
test('biriyani respects city availability and finds real biryani dishes',async()=>{
 const u=await user({city:'Bengaluru',diet:'veg'})
 assert.match((await u.chat('biriyani')).message,/No biryani.*Bengaluru.*Hyderabad/)
 const h=await user({city:'Hyderabad',diet:'veg'})
 const result=await h.chat('Biriyani')
 assert.ok(result.options.length>0)
 assert.ok(result.options.every(d=>/biryani/i.test(d.name)&&d.veg_type==='veg'))
 assert.deepEqual((await h.api('restaurants?dish_only=true&query=biriyani')).restaurants.map(r=>r.id),(await h.api('restaurants?dish_only=true&query=biryani')).restaurants.map(r=>r.id))
})
test('more suggestions exclude earlier dishes and respect the budget and spice',async()=>{
 const u=await user()
 const a=await u.chat('kuch teekha 300 ke andar')
 const b=await u.chat('aur dikhao')
 assert.ok(b.options.length)
 for(const d of b.options){
  assert.ok(d.price<=300&&d.spice_level>=4)
  assert.ok(!a.options.some(x=>x.name.split(' (')[0]===d.name.split(' (')[0]))
 }
 await u.chat('doosra add karo')
 assert.equal((await u.state()).cart.items[0].id,b.options[1].id)
})
test('a question about the first dish is not an instruction to order',async()=>{
 const u=await user()
 const a=await u.chat('dessert under 300')
 const b=await u.chat('What allergens does the first one have?')
 assert.equal(b.kind,'details')
 assert.ok(b.message.includes(a.options[0].name))
 assert.equal((await u.state()).cart.total,0)
 assert.equal((await u.chat('add it')).kind,'clarify')
})
test('rankings, quantities and context carry through several turns',async()=>{
 const u=await user()
 await u.chat('desserts under 250')
 await u.chat('for two')
 for(const [t,key,dir] of [['cheapest','price',1],['fastest','eta',1],['highest rated','rating',-1]]){
  const r=await u.chat(t)
  assert.equal(r.quantity,2)
  assert.ok(r.options.length)
  assert.ok(r.options.every((d,i)=>d.cuisine==='Desserts'&&d.price*2<=250&&(!i||dir*(d[key]-r.options[i-1][key])>=0)))
 }
 await u.chat('add the first one')
 assert.equal((await u.state()).cart.items[0].quantity,2)
 assert.match((await u.chat('what is in my bag')).message,/Total/)
})
test('cheaper results stay cheaper when re-ranked by delivery time',async()=>{
 const u=await user()
 const r=await u.chat('spicy veg under 350')
 await u.chat('cheaper')
 const other=await u.chat('fastest')
 assert.ok(other.options.length&&other.options.every(d=>d.price<r.options[0].price&&d.spice_level>=4))
})
test('optional language adapter fails closed without contacting a provider',async()=>{
 const original=globalThis.fetch
 process.env.GEMINI_API_KEY='test-value'
 process.env.ENABLE_GEMINI='1'
 let calls=0
 globalThis.fetch=async()=>{calls++;throw Error('quota unavailable')}
 try{
  assert.equal(await interpret('yes'),'')
  assert.equal(await interpret('my address is 3 lane'),'')
  assert.equal(calls,0)
  assert.equal(await interpret('I want lunch'),'')
  assert.equal(calls,1)
 }finally{globalThis.fetch=original;delete process.env.GEMINI_API_KEY;delete process.env.ENABLE_GEMINI}
})
