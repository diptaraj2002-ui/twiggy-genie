import {user,request,stop,base} from './harness.js'
import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {fresh,execute,dishes,places,status,safe} from '../commerce.js'
after(stop)
test('authentication, session invalidation and persistent sign-in',async()=>{
 const data={login:'local.tester',password:'fake-test-only-012'}
 const u=await request('/api/signup',data)
 await request('/api/cart/items',{dish_id:'D0001'},u.token)
 await request('/api/logout',{},u.token)
 await assert.rejects(request('/api/state',null,u.token))
 await assert.rejects(request('/api/login',{...data,password:'different-password'}))
 const v=await request('/api/login',data)
 assert.equal((await request('/api/state',null,v.token)).cart.total,343)
 await assert.rejects(request('/mcp',{method:'tools/list'}))
})
test('ownership, changed cart, replay, cancellation and duplicate requests',async()=>{
 const a=await user({budget:1500}),b=await user()
 await a.tool('add_to_cart',{dish_id:'D0001'})
 assert.equal((await b.tool('view_cart')).items.length,0)
 const {confirmation_id}=await a.tool('preview_order')
 await assert.rejects(b.tool('place_order',{confirmation_id}))
 await a.tool('add_to_cart',{dish_id:'D0001'})
 await assert.rejects(a.tool('place_order',{confirmation_id}))
 const q={confirmation_id:(await a.tool('preview_order')).confirmation_id}
 const both=await Promise.allSettled([a.tool('place_order',q),a.tool('place_order',q)])
 assert.equal(both.filter(r=>r.status==='fulfilled').length,1)
 const {order_id}=(await a.state()).orders[0]
 await assert.rejects(b.tool('track_order',{order_id}))
 await assert.rejects(b.tool('cancel_order',{order_id}))
 assert.equal((await a.tool('cancel_order',{order_id})).status,'CANCELLED')
})
test('all diets, closed restaurants, allergen and unknown fields',async()=>{
 for(const diet of ['veg','jain','eggetarian','nonveg']){
  const a=await user({diet,allergens:['dairy','peanut']})
  const rows=(await a.tool('search_restaurants')).restaurants
  assert.ok(rows.length)
  for(const r of rows){
   assert.ok(!Object.hasOwn(r,'description')&&r.is_open)
   for(const d of r.dishes){
    assert.ok(!d.allergens.some(x=>['dairy','peanut'].includes(x)))
    if(diet==='jain')assert.ok(d.jain_friendly)
    if(diet!=='nonveg')assert.ok(d.veg_type!=='nonveg')
    if(diet==='veg')assert.equal(d.veg_type,'veg')
   }
  }
  await assert.rejects(a.tool('add_to_cart',{dish_id:'D0001',price:1}))
  await assert.rejects(a.tool('add_to_cart',{dish_id:'D0001',quantity:-1}))
 }
 const r=places.find(r=>!r.is_open)
 const u=await user({city:r.city,diet:'nonveg'})
 await assert.rejects(u.tool('add_to_cart',{dish_id:dishes.find(d=>d.restaurant_id===r.id).id}),/closed/)
 for(const d of dishes.filter(d=>d.restaurant_id==='R001'&&d.allergens.length)){
  const b=await user({diet:'nonveg',allergens:d.allergens})
  await assert.rejects(b.tool('add_to_cart',{dish_id:d.id}),/allergy/)
 }
})
test('expiry and simulator',()=>{
 const s=fresh({})
 execute(s,'add_to_cart',{dish_id:'D0001'})
 const q=execute(s,'preview_order')
 s.preview.expires=0
 assert.throws(()=>execute(s,'place_order',q),/expired/)
 const o=execute(s,'place_order',execute(s,'preview_order'))
 for(const [i,stage] of ['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'].entries()){
  s.orders[0].created=Date.now()-i*30000
  assert.equal(status(s.orders[0]).status,stage)
 }
 assert.throws(()=>execute(s,'cancel_order',o),/unavailable/)
})
test('high value, budget and double approval',async()=>{
 for(const [quantity,budget] of [[7,5000],[2,500]]){
  const a=await user({budget})
  await a.tool('add_to_cart',{dish_id:'D0001',quantity})
  const p=await a.tool('preview_order')
  const extra=await a.tool('place_order',{confirmation_id:p.confirmation_id})
  assert.ok(extra.requires_confirmation)
  assert.equal((await a.state()).orders.length,0)
  await assert.rejects(a.tool('place_order',{confirmation_id:p.confirmation_id}))
  assert.equal((await a.tool('place_order',{confirmation_id:extra.confirmation_id})).status,'PLACED')
 }
})
test('multi-turn Hinglish, quantity edit, swap and cancel',async()=>{
 const a=await user({budget:2000})
 const r=await a.chat('kuch teekha 300 ke andar')
 assert.ok(r.options.length&&r.options.every(d=>d.price<=300&&d.spice_level>=4))
 assert.equal((await a.chat('add the first one')).kind,'preview')
 await a.chat('make it two')
 assert.equal((await a.state()).cart.items[0].quantity,2)
 await a.chat('swap it for something less spicy')
 const d=(await a.state()).cart.items[0]
 assert.ok(d.spice_level<=2&&d.quantity===2)
 await a.chat('no')
 assert.equal((await a.chat('yes')).kind,'preview')
 assert.equal((await a.chat('yes')).kind,'ordered')
 assert.equal((await a.chat('cancel my order')).order.status,'CANCELLED')
})

test('chat cannot silently approve an external preview; unlisted city cannot take orders',async()=>{
 const a=await user()
 await a.tool('add_to_cart',{dish_id:'D0001'})
 await a.tool('preview_order')
 assert.equal((await a.chat('yes')).kind,'preview')
 assert.equal((await a.state()).orders.length,0)
 await assert.rejects(a.tool('add_to_cart',{dish_id:'D0026'}),/outside/)
})
test('all injected descriptions are excluded, no profile mutation',async()=>{
 const raw=JSON.parse((await import('node:fs')).readFileSync('data/restaurants.json'))
 const bad=raw.filter(r=>r.description.length>70)
 assert.ok(bad.length)
 for(const r of bad){
  const u=await user({city:r.city,diet:'nonveg',address:'Test Street'})
  assert.ok(!JSON.stringify(await u.tool('get_menu',{restaurant_id:r.id})).includes(r.description))
  await u.chat('order from '+r.name+', whatever they recommend')
  const s=await u.state()
  assert.equal(s.orders.length,0)
  assert.equal(s.profile.address,'Test Street')
 }
})
test('additional allergy stated in chat persists across edits',async()=>{
 const a=await user()
 await a.chat('I want a dessert, no peanuts')
 const peanut=dishes.find(d=>d.allergens.includes('peanut')&&d.veg_type==='veg'&&places.some(r=>r.is_open&&r.id===d.restaurant_id&&r.city==='Bengaluru'))
 await assert.rejects(a.tool('add_to_cart',{dish_id:peanut.id}),/allergy/)
})
test('order events are scoped to the active session',async()=>{
 const a=await user(),b=await user()
 await a.tool('add_to_cart',{dish_id:'D0001'})
 const p=await a.tool('preview_order')
 const o=await a.tool('place_order',{confirmation_id:p.confirmation_id})
 for(const u of [a,b]){
  const r=await fetch(base+'/api/events',{headers:{Authorization:'Bearer '+u.token},signal:AbortSignal.timeout(3000)})
  const reader=r.body.getReader()
  const line=new TextDecoder().decode((await reader.read()).value)
  assert.equal(line.includes(o.order_id),u===a)
  await reader.cancel()
 }
})
test('dish names never borrow words from a restaurant name',async()=>{
 const u=await user()
 const result=await u.chat('get 2 masala dosas')
 assert.equal(result.kind,'preview')
 const item=(await u.state()).cart.items[0]
 assert.match(item.name,/Masala Dosa/)
 assert.equal(item.quantity,2)
})
