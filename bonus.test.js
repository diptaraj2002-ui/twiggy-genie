import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {user,stop} from './tests/harness.js'
after(stop)
test('group invites enforce both diets, isolate checkout and invalidate stale previews',async()=>{
 const owner=await user({allergens:['peanut'],budget:2000,address:'Private Road'})
 const friend=await user({diet:'nonveg',allergens:['dairy']})
 const {code}=await owner.api('group',{action:'open'})
 const group=(action,args={})=>friend.api('group',{code,action,...args})
 const menu=await group('menu')
 assert.deepEqual(Object.keys(menu).sort(),['city','dishes','items','total'])
 assert(menu.dishes.length>0)
 assert(menu.dishes.every(d=>d.veg_type==='veg'&&!d.allergens.some(a=>['dairy','peanut'].includes(a))))
 const dishes=(await (await user({diet:'nonveg'})).tool('search_restaurants')).restaurants.flatMap(r=>r.dishes)
 for(const trap of [dishes.find(d=>d.veg_type==='nonveg'),...['peanut','dairy'].map(a=>dishes.find(d=>d.veg_type==='veg'&&d.allergens.includes(a)))]){
  assert(trap)
  await assert.rejects(group('add',{dish_id:trap.id}),/diet|allerg/i)
 }
 const dish_id=menu.dishes[0].id
 await group('add',{dish_id,quantity:50})
 const p=await owner.tool('preview_order')
 await assert.rejects(friend.tool('place_order',{confirmation_id:p.confirmation_id}))
 await assert.rejects(group('place_order'))
 await group('add',{dish_id})
 await assert.rejects(owner.tool('place_order',{confirmation_id:p.confirmation_id}))
 assert.equal((await owner.state()).cart.items[0].quantity,2)
 assert.equal((await friend.state()).cart.items.length,0)
 const next=await owner.tool('preview_order')
 await owner.tool('place_order',{confirmation_id:next.confirmation_id})
 await assert.rejects(group('read'),/expired/)
})
test('host may replace and revoke link',async()=>{
 const host=await user(),friend=await user()
 const open=async()=> (await host.api('group',{action:'open'})).code
 const read=code=>friend.api('group',{action:'read',code})
 const first=await open(),second=await open()
 await assert.rejects(read(first))
 await read(second)
 await host.api('group',{action:'close'})
 await assert.rejects(read(second))
})
