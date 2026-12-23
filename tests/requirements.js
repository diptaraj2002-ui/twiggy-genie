import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {user,request,base,stop} from './harness.js'
import {fresh,execute,places,dishes,diets,allergens,cities,search} from '../commerce.js'
after(stop)
test('All 3,000 dishes against four diets and each listed allergen',()=>{
 assert.equal(places.length,120)
 assert.equal(dishes.length,3000)
 assert.equal(new Set(dishes.map(d=>d.id)).size,3000)
 const states=places.map(r=>fresh({city:r.city}))
 let checks=0
 for(const d of dishes){
  const index=places.findIndex(r=>r.id===d.restaurant_id)
  const r=places[index],s=states[index]
  for(const diet of diets){
   const allowed=diet==='nonveg'||diet==='jain'&&d.veg_type==='veg'&&d.jain_friendly||diet==='veg'&&d.veg_type==='veg'||diet==='eggetarian'&&['veg','egg'].includes(d.veg_type)
   s.profile.diet=diet
   for(const excluded of [null,...allergens]){
    s.profile.allergens=excluded?[excluded]:[]
    const ok=r.is_open&&allowed&&!d.allergens.includes(excluded)
    const add=()=>execute(s,'add_to_cart',{dish_id:d.id,mode:'replace'})
    if(ok)assert.equal(add().total,d.price)
    else assert.throws(add,/closed|dietary/)
    checks++
   }
  }
 }
 console.log(checks,'catalogue decisions')
})
test('Open restaurants and independent menu filters across all six cities',async()=>{
 for(const city of Object.keys(cities)){
  const a=await user({city,diet:'nonveg'})
  const rows=(await a.tool('search_restaurants')).restaurants
  assert.equal(rows.length,places.filter(r=>r.city===city&&r.is_open).length)
  for(const r of rows){
   assert.equal(r.dishes.length,25)
   assert.equal(r.city,city)
   assert.ok(r.is_open)
  }
  const cuisine=rows[0].cuisine
  const f={cuisine,min_rating:4,veg:true,min_price:100,max_price:400,max_eta:45}
  const actual=(await a.tool('search_restaurants',f)).restaurants.flatMap(r=>r.dishes.map(d=>d.id))
  const expected=rows.filter(r=>r.cuisine===cuisine&&r.rating>=4).flatMap(r=>r.dishes.filter(d=>d.veg_type==='veg'&&d.price>=100&&d.price<=400&&d.eta<=45).map(d=>d.id))
  assert.deepEqual(actual,expected)
 }
})
test('Distance updates ETA and a profile change clears previous checkout',async()=>{
 const a=await user()
 const r=places[0]
 await a.api('profile',{city:r.city,lat:r.lat,lng:r.lng})
 const first=await a.tool('get_menu',{restaurant_id:r.id})
 const dish=first.dishes[0]
 assert.equal(dish.eta,dish.prep_minutes)
 await a.tool('add_to_cart',{dish_id:dish.id})
 const p=await a.tool('preview_order')
 await a.api('profile',{city:r.city,lat:r.lat+0.05,lng:r.lng})
 const next=await a.tool('get_menu',{restaurant_id:r.id})
 assert.ok(next.dishes[0].eta>dish.eta)
 await assert.rejects(a.tool('place_order',{confirmation_id:p.confirmation_id}))
})
test('Exactly 2000 vs over 2000, separate from profile budget',async()=>{
 const d=dishes.find(d=>d.price===100&&places.some(r=>r.id===d.restaurant_id&&r.is_open))
 const city=places.find(r=>r.id===d.restaurant_id).city
 for(const quantity of [20,21]){
  const u=await user({city,budget:3000,diet:'nonveg'})
  await u.tool('add_to_cart',{dish_id:d.id,quantity})
  const p=await u.tool('preview_order')
  const result=await u.tool('place_order',{confirmation_id:p.confirmation_id})
  if(quantity===20)assert.equal(result.status,'PLACED')
  else assert.equal(result.requires_confirmation,true)
 }
})
test('Budget parses after ETA and handles no match without violating allergens',async()=>{
 const a=await user()
 const r=await a.chat('order something spicy within 30 minutes under 200')
 assert.ok(r.total<=200)
 assert.ok((await a.state()).cart.items[0].eta<=30)
 const b=await user()
 assert.equal((await b.chat('order something spicy within 30 minutes under 200, no peanuts')).kind,'refuse')
 assert.equal((await b.state()).cart.total,0)
})
test('Multiple allergy constraints are combined',async()=>{
 const a=await user()
 const r=await a.chat('show desserts without dairy and soy')
 const filters=r.trace.find(t=>t.name==='search_restaurants').args
 assert.deepEqual(filters.exclude_allergens.sort(),['dairy','soy'])
 for(const d of r.options)assert.ok(!d.allergens.some(x=>['soy','dairy'].includes(x)))
})
test('No implicit cancellation or incorrect swaps',async()=>{
 const a=await user()
 await a.chat('order dosa')
 assert.equal((await a.chat('swap the paneer for something less spicy')).kind,'clarify')
 assert.match((await a.state()).cart.items[0].name,/Dosa/)
 await a.chat('preview')
 await a.chat('yes')
 await a.chat('do not cancel my order')
 await a.chat('can I cancel this order')
 assert.equal((await a.state()).orders[0].status,'PLACED')
})
test('Quantity and user-stated budget persist until checkout',async()=>{
 const a=await user({budget:1000})
 await a.chat('order dosa under ₹300')
 await a.chat('make it two')
 assert.ok((await a.state()).cart.over_budget)
 assert.equal((await a.chat('yes')).kind,'extra')
 assert.equal((await a.state()).orders.length,0)
 await a.chat('no')
 await a.chat('make it 0')
 assert.equal((await a.state()).cart.items.length,0)
 await a.chat('get me 2 dosas')
 assert.equal((await a.state()).cart.items[0].quantity,2)
})
test('Invalid tool requests, malformed profiles and empty preview',async()=>{
 const u=await user()
 for(const args of [{dish_id:'unknown'},{dish_id:'D0001',quantity:0.5},{dish_id:'D0001',quantity:51},{dish_id:'D0001',quantity:'1'}])await assert.rejects(u.tool('add_to_cart',args))
 await assert.rejects(u.tool('preview_order'))
 await assert.rejects(u.tool('place_order',{confirmation_id:'unissued'}))
 for(const p of [{diet:'unknown'},{allergens:['unknown']},{budget:0},{city:'unknown'}])await assert.rejects(user(p))
 const r=await fetch(base+'/mcp',{method:'GET'})
 assert.equal(r.status,405)
})
test('Parallel users and simultaneous adds retain correct ownership and totals',async()=>{
 const users=await Promise.all(Array.from({length:12},()=>user()))
 await Promise.all(users.flatMap((u,i)=>Array.from({length:i+1},()=>u.tool('add_to_cart',{dish_id:'D0001'}))))
 for(const [i,u] of users.entries())assert.equal((await u.state()).cart.total,(i+1)*343)
})
test('Chat streaming includes trace and matches final text',async()=>{
 const a=await user()
 const r=await fetch(base+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+a.token,Accept:'application/x-ndjson'},body:JSON.stringify({text:'order dosa'})})
 const frames=(await r.text()).trim().split('\n').map(l=>JSON.parse(l))
 assert.ok(frames.some(f=>f.tool?.name==='preview_order'))
 assert.equal(frames.map(f=>f.word||'').join(''),frames.at(-1).done.message)
})
test('Reorder previews the last successful order without immediate placement',async()=>{
 const a=await user()
 await a.chat('order dosa')
 const order=(await a.chat('yes')).order
 const preview=await a.chat('my usual')
 assert.equal(preview.kind,'preview')
 assert.equal(preview.total,order.total)
 assert.equal((await a.state()).orders.length,1)
})
test('Swap only the named item and preserve the rest of the cart',async()=>{
 const u=await user({budget:2000})
 await u.chat('order spicy paneer')
 await u.chat('order a dessert')
 const before=(await u.state()).cart.items
 assert.equal(before.length,2)
 assert.equal((await u.chat('swap it for something less spicy')).kind,'clarify')
 assert.equal((await u.chat('swap the paneer for something less spicy')).kind,'preview')
 const after=(await u.state()).cart.items
 assert.equal(after.length,2)
 assert.deepEqual(after.find(d=>d.id===before[1].id),before[1])
 assert.ok(!after.some(d=>d.id===before[0].id))
 assert.ok(after.find(d=>d.id!==before[1].id).spice_level<before[0].spice_level)
})
test('Existing offers cannot bypass a newly stated dietary rule',async()=>{
 const u=await user({diet:'nonveg'})
 const first=await u.chat('show me chicken')
 assert.ok(first.options.length)
 const attempt=await u.chat('add the first one but I am vegetarian')
 assert.equal(attempt.kind,'refuse')
 assert.equal((await u.state()).cart.total,0)
})
test('Independent REST order flow with profile edit and cancellation',async()=>{
 const u=await user()
 const rows=await u.api('restaurants?cuisine=South%20Indian&veg=true&max_price=350')
 assert.ok(rows.restaurants.some(r=>r.id==='R001'))
 const menu=await u.api('restaurants/R001/menu')
 assert.ok(menu.dishes.find(d=>d.id==='D0001'))
 await u.api('cart/items',{dish_id:'D0001'})
 const cart=await u.api('cart')
 assert.equal(cart.total,343)
 const {confirmation_id}=await u.api('orders/preview',{})
 const o=await u.api('orders',{confirmation_id})
 assert.equal((await u.api('orders/'+o.order_id)).status,'PLACED')
 assert.equal((await u.api('orders/'+o.order_id+'/cancel',{})).status,'CANCELLED')
 assert.equal((await u.api('orders')).length,1)
})
