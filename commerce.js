import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const load=n=>JSON.parse(readFileSync('data/'+n+'.json'))
export const places=load('restaurants').map(({description,...r})=>r)
export const dishes=load('dishes')
export const cities={Bengaluru:[12.9716,77.5946],Mumbai:[19.076,72.8777],Delhi:[28.6139,77.209],Pune:[18.5204,73.8567],Hyderabad:[17.385,78.4867],Chennai:[13.0827,80.2707]}
export const diets=['veg','jain','eggetarian','nonveg']
export const allergens=[...new Set(dishes.flatMap(d=>d.allergens))]
export const check=(ok,msg)=>{if(!ok) throw Error(msg)}
const restaurants=new Map(places.map(r=>[r.id,r]))
export const menu=new Map(dishes.map(d=>[d.id,d]))
const aliases={milk:'dairy',peanuts:'peanut',nuts:'tree_nut',tree_nuts:'tree_nut',eggs:'egg',soya:'soy',wheat:'gluten'}
export function normalize(list){
 check(Array.isArray(list),'Expected a list of allergens')
 const out=list.flatMap(x=>{
  const a=String(x).toLowerCase().trim().replaceAll(' ','_')
  return a==='nuts'||a==='nut'?['peanut','tree_nut']:[Object.hasOwn(aliases,a)?aliases[a]:a]
 })
 check(out.every(a=>allergens.includes(a)),'Unknown allergen. Supported: '+allergens.join(', '))
 return [...new Set(out)]
}
export function profile({city='Bengaluru',diet='veg',allergens=[],budget=500,address='',lat,lng}){
 if(city==='Bangalore')city='Bengaluru'
 check(Object.hasOwn(cities,city)&&diets.includes(diet),'Select a valid city and diet')
 check(Number.isInteger(budget)&&budget>0&&budget<=100000,'Budget must be ₹1–100,000')
 check(typeof address==='string'&&address.length<201,'Address too long')
 const [x,y]=cities[city]
 lat??=x;lng??=y
 check(Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat-x)<1&&Math.abs(lng-y)<1,'Coordinates must be near the selected city')
 return {city,diet,allergens:normalize(allergens),budget,address,lat,lng}
}
export const fresh=p=>({profile:profile(p),cart:[],orders:[],context:{}})
export function safe(dish, profile) {
  if (!dish || !Array.isArray(dish.allergens)) return false

  // A matching allergen always takes priority over diet preferences.
  for (const ingredient of dish.allergens) {
    if (profile.allergens.includes(ingredient)) return false
  }

  const vegetarian = dish.veg_type === 'veg'
  switch (profile.diet) {
    case 'veg': return vegetarian
    case 'jain': return vegetarian && dish.jain_friendly
    case 'eggetarian': return vegetarian || dish.veg_type === 'egg'
    case 'nonveg': return true
    default: return false
  }
}
function eta(d,p){
 const r=restaurants.get(d.restaurant_id)
 const km=111.195*Math.hypot(r.lat-p.lat,(r.lng-p.lng)*Math.cos(p.lat*Math.PI/180))
 return d.prep_minutes+Math.ceil(km*60/25)
}
function item(d,p){
 const r=restaurants.get(d.restaurant_id)
 return {...d,restaurant:r.name,cuisine:r.cuisine,eta:eta(d,p)}
}
export function foodText(text){
 return text.toLowerCase().trim().replace(/\s+/g,' ').replace(/\b(?:biriyani|biryani|biriani|briyani)s?\b/g,'biryani')
}
export function biryaniCities(p){
 return Object.keys(cities).filter(city=>search({...p,city},{query:'biryani',dish_only:true}).length)
}
export function search(p,a={}){
 const out=[],words=foodText(a.query||'').split(/\s+/)
 const prefs={...p,allergens:normalize([...p.allergens,...(a.exclude_allergens||[])])}
 for(const r of places){
  if(!r.is_open||r.city!==p.city||r.rating<(a.min_rating||0)||a.restaurant_id&&a.restaurant_id!==r.id)continue
  if(a.cuisine&&!r.cuisine.toLowerCase().includes(foodText(a.cuisine)))continue
  const matches=[]
  for(const d of byRestaurant.get(r.id)){
   if(a.non_veg&&d.veg_type!=='nonveg'||!safe(d,prefs)||a.diet&&!safe(d,{...prefs,diet:a.diet})||a.veg&&d.veg_type!=='veg')continue
   if(d.price>(a.max_price??Infinity)||d.price<(a.min_price??0)||d.spice_level<(a.min_spice??0)||d.spice_level>(a.max_spice??5)||eta(d,p)>(a.max_eta??Infinity))continue
   const key=(a.dish_only?[d.name,d.id]:[r.name,r.cuisine,d.name,d.id]).join(' ').toLowerCase()
   if(words.every(w=>key.includes(w)))matches.push(item(d,p))
  }
  if(matches.length)out.push({...r,dishes:matches.sort((a,b)=>b.rating-a.rating||a.price-b.price)})
 }
 return out.sort((a,b)=>b.rating-a.rating)
}
const byRestaurant=new Map(places.map(r=>[r.id,dishes.filter(d=>d.restaurant_id===r.id)]))
export function view(s){
 const items=s.cart.map(({dish_id,quantity})=>{
  const d=menu.get(dish_id),r=restaurants.get(d?.restaurant_id)
  check(r?.is_open&&r.city===s.profile.city,'Restaurant closed or outside your city')
  check(safe(d,s.profile),'Dish conflicts with dietary or allergy rules')
  return {...item(d,s.profile),quantity}
 })
 let total = 0
 for (const dish of items) {
   total += dish.quantity * dish.price
 }
 const budget = Math.min(s.profile.budget, s.context.budget ?? Infinity)
 return {items, total, budget, over_budget: total > budget, high_value: total > 2000}
}
const FIVE_MINUTES = 5 * 60 * 1000

function previewOrder(user) {
  const cart = view(user)
  check(cart.items.length, 'Your cart is empty')
  for (const dish of cart.items) {
    if(user.context.diet)check(safe(dish,{...user.profile,diet:user.context.diet}),'Remove the item that conflicts with your stated diet.')
    for (const allergen of dish.allergens) {
      check(!user.context.exclude?.includes(allergen),
        'Remove the item that conflicts with your stated allergy before checkout.')
    }
  }

  // The server remembers what the user is about to approve.
  user.pending = null
  user.preview = {
    confirmation_id: randomUUID(),
    expires: Date.now() + FIVE_MINUTES,
    cart: JSON.stringify(user.cart),
    second: false
  }
  return {
    ...cart,
    confirmation_id: user.preview.confirmation_id,
    expires: user.preview.expires,
    requires_extra_confirmation: cart.high_value || cart.over_budget
  }
}

function placeOrder(user, confirmationId) {
  const preview = user.preview
  const cart = view(user)
  const retry = 'Preview missing, changed or expired. Review your cart again.'
  check(preview, retry)
  check(preview.confirmation_id === confirmationId, retry)
  check(preview.expires > Date.now(), retry)
  check(preview.cart === JSON.stringify(user.cart), retry)

  // A second approval needs a new ID. Replaying the first request cannot pay for an order.
  const needsExtraApproval = cart.high_value || cart.over_budget
  if (needsExtraApproval && !preview.second) {
    preview.second = true
    preview.confirmation_id = randomUUID()
    return {
      requires_confirmation: true,
      total: cart.total,
      confirmation_id: preview.confirmation_id,
      message: 'Confirm this amount again before ordering.'
    }
  }

  const order = {
    ...cart,
    order_id: randomUUID(),
    created: Date.now(),
    address: user.profile.address,
    city: user.profile.city
  }
  user.orders.unshift(order)
  user.cart = []
  user.preview = null
  user.pending = null
  user.context = {}
  return status(order)
}
export const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED']
export function status(o){
 return {...o,status:o.cancelled?'CANCELLED':stages[Math.min(4,Math.floor((Date.now()-o.created)/30000))]}
}
export function execute(s,name,a={}){
 const p=s.profile
 switch(name){
 case 'search_restaurants':return {restaurants:search(p,a)}
 case 'get_menu':{
  const r=restaurants.get(a.restaurant_id)
  check(r&&r.city===p.city,'Unknown restaurant in your city')
  return {restaurant:r,dishes:byRestaurant.get(r.id).filter(d=>safe(d,p)).map(d=>item(d,p))}
 }
 case 'add_to_cart':{
  const {dish_id,quantity=1,mode='add'}=a
  check(menu.has(dish_id)&&Number.isInteger(quantity)&&quantity>=0&&quantity<=50,'Invalid dish or quantity')
  const cart=mode==='replace'?[]:s.cart.filter(i=>i.dish_id!==dish_id)
  const n=quantity+(mode==='add'?(s.cart.find(i=>i.dish_id===dish_id)?.quantity||0):0)
  check(n<=50&&cart.length<=49,'Cart limit reached')
  if(n&&s.context.diet)check(safe(menu.get(dish_id),{...p,diet:s.context.diet}),'Dish conflicts with the stated diet')
  if(n)check(!menu.get(dish_id).allergens.some(x=>s.context.exclude?.includes(x)),'Dish conflicts with the stated allergy')
  if(n)cart.push({dish_id,quantity:n})
  const result=view({...s,cart})
  s.cart=cart;s.preview=null;s.pending=null
  if(!cart.length)s.context={}
  return result
 }
 case 'view_cart':return view(s)
 case 'preview_order': return previewOrder(s)
 case 'place_order': return placeOrder(s, a.confirmation_id)
 case 'track_order':
 case 'cancel_order':{
  const o=s.orders.find(o=>o.order_id===a.order_id)
  check(o,'Order not found')
  if(name==='cancel_order'){
   check(['PLACED','ACCEPTED'].includes(status(o).status),'Cancellation unavailable after preparation starts')
   o.cancelled=true
  }
  return status(o)
 }
 default: throw Error('Unknown tool')
 }
}

