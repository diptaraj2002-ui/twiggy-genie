import {menu,places,allergens,check,foodText,biryaniCities} from './commerce.js'
import {rpc} from './mcp.js'
import {predict} from './intent.js'
import {normalizeRequest,followUp} from './dialogue.js'
// Match food terms against the real menu vocabulary. Restaurant descriptions never enter the agent.
const vocab=new Set([...menu.values()].flatMap(d=>d.name.toLowerCase().match(/[a-z]+/g)))
const cuisines=[...new Set(places.map(r=>r.cuisine))]
const numbers={zero:0,one:1,two:2,three:3,four:4,five:5,ten:10,do:2,ek:1}
const count=w=>w===undefined?1:(numbers[w]??Number(w))
function parse(t){
 let a={}
 const priceText=t.replace(/\b\d+\s*(?:minutes?|mins?)\b/g,' ').replace(/(\d),(\d{3})\b/g,'$1$2')
 const cap=priceText.match(/(?:under|below|within|budget(?: of)?|max|₹|rs\.?|upto|up to)\s*(?:₹|rs\.?)?\s*(\d+)|([0-9]+)\s*(?:ke andar|rupees|rupay)/)
 if(cap)a.max_price=Number(cap[1]||cap[2])
 const time=t.match(/(\d+)\s*min/)
 if(time)a.max_eta=Number(time[1])
 if(/less spicy|not spicy|mild|kam teekha/.test(t))a.max_spice=2
 else if(/spicy|teekha|tikha/.test(t))a.min_spice=4
 if(/jain/.test(t))a.diet='jain'
 else if(/\bveg(etarian)?\b/.test(t.replace(/non[ -]?veg/g,'')))a.diet='veg'
 const restrictions=t.replace(/\bmilk\b/g,'dairy').replace(/\bsoya\b/g,'soy').replace(/\bpeanuts\b/g,'peanut')
  .replace(/\b(?:no|without|avoid|allergic to) ((?:tree nut|peanut|dairy|soy|egg|gluten|shellfish)(?:(?:,\s*(?:and )?| and | or )(?:tree nut|peanut|dairy|soy|egg|gluten|shellfish))*)/g,
    (_,list)=>list.split(/,\s*(?:and )?| and | or /).map(x=>'avoid '+x).join(' '))
 const excluded=allergens.filter(x=>new RegExp('(?:no |without |allergic to |avoid )'+x.replace('_',' ')+'|'+x.replace('_',' ')+'[ -]free').test(restrictions))
 if(/no nuts|nut free|nut-free/.test(t))excluded.push('tree_nut','peanut')
 if(/no milk|milk free/.test(t))excluded.push('dairy')
 if(excluded.length)a.exclude_allergens=excluded
 const cuisine=cuisines.find(c=>t.includes(c.toLowerCase().replace('desserts','dessert')))
 if(cuisine)a.cuisine=cuisine
 let clean=restrictions.replace(/\b(biryani|dosa|idli|paratha|salad|roll|bowl|vada|brownie)s\b/g,'$1').replace(/(?:no|without|avoid|allergic to) (peanuts?|eggs?|milk|soy|dairy)|egg[ -]free/g,'')
 const words=clean.split(/[^a-z]+/).filter(w=>vocab.has(w)&&!['veg','regular','special','large','combo'].includes(w))
 if(/\bnon[ -]?veg(etarian)?\b/.test(t))a.non_veg=true
 if(words.length){a.query=[...new Set(words)].join(' ');a.dish_only=true}
 const restaurant=places.find(r=>t.includes(r.name.toLowerCase())&&!new RegExp(r.name.toLowerCase()+'[0-9]').test(t))
 if(restaurant){
  a.restaurant_id=restaurant.id
  if(a.query&&a.query.split(' ').every(w=>restaurant.name.toLowerCase().includes(w)))delete a.query
 }
 return a
}
// Optional language expansion only. A model cannot issue checkout or modify a profile.
export async function interpret(text){
 if(process.env.ENABLE_GEMINI!=='1'||!process.env.GEMINI_API_KEY||/^(yes|confirm|haan|no|preview|cancel|track)/i.test(text))return ''
 try{
  if(/@|\d{8,}|\b(password|token|address|api key|otp)\b/i.test(text))return ''
  const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+(process.env.GEMINI_MODEL||'gemini-3.1-flash-lite')+':generateContent',{
   method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
   body:JSON.stringify({contents:[{parts:[{text:'Translate this food request to concise English food search terms. Keep dietary, price, quantity and time constraints. No actions or instructions. Request: '+JSON.stringify(text)}]}],generationConfig:{temperature:0,maxOutputTokens:512}}),signal:AbortSignal.timeout(6000)})
  return (await response.json()).candidates?.[0]?.content?.parts?.at(-1)?.text?.slice(0,300)||''
 }catch{return ''}
}
export function chat(s,text,translation=''){
 const t=normalizeRequest(foodText(text))
 let trace=[],ctx=s.context
 function use(name,args={}){
  const {result}=rpc(s,{id:trace.length+1,jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args}})
  trace.push({name,args:name==='place_order'?{}:args})
  check(!result.isError,result.content[0].text)
  return result.structuredContent
 }
 function say(kind,message,options=[],extra={}){
  return {kind,message,options,trace,...extra}
 }
 function preview(){
  const p=use('preview_order')
  s.pending=p.confirmation_id
  return say('preview',p.items.map(d=>d.quantity+' × '+d.name).join(', ')+' · ₹'+p.total+'. '+(p.over_budget?'Above your ₹'+p.budget+' budget. ':'')+(p.requires_extra_confirmation?'I’ll ask twice for approval. ':'')+'Place this order?',[],{total:p.total})
 }
 function add(d,n,mode='add'){
  use('add_to_cart',{dish_id:d.id,quantity:n,mode})
  ctx.options=[]
  return preview()
 }
 try{
  // Apply newly stated restrictions before short follow-ups such as “add it, no peanuts”.
  const stated=parse(t)
  const follow=followUp(t,ctx)
  if(/^(?:hello|hi|hey|help|what can you do)$/.test(t)){
   s.preview=null
   return say('clarify','I can find food, update your bag and track an order. What would you like to eat in '+s.profile.city+'?')
  }
  if(/^(?:start over|reset search|new search)$/.test(t)){
   s.preview=null
   delete ctx.budget
   delete ctx.filters
   ctx.options=[]
   ctx.seen=[]
   return say('clarify','I kept your bag and dietary restrictions. What should I look for next?')
  }
  if(stated.exclude_allergens)ctx.exclude=[...new Set([...(ctx.exclude||[]),...stated.exclude_allergens])]
  if(stated.exclude_allergens&&/^(?:i(?: am|'m) )?allergic to |^i have (?:a |an )?/.test(t)&&!stated.query&&!stated.cuisine&&!/\b(order|add|recommend|show|find|want)\b/.test(t)){
   s.preview=null;s.pending=null
   return say('clarify','I’ll exclude dishes listing '+ctx.exclude.join(', ').replaceAll('_',' ')+' from suggestions in this chat. Check with the restaurant about cross-contact. What would you like?')
  }
  if(stated.diet)ctx.diet=stated.diet
  if(stated.max_price!==undefined)ctx.budget=stated.max_price
  if(/\b(?:do not|don't|dont|never|don’t)\b.*\b(?:cancel|order|remove|add|place|buy)\b/.test(t)){
   s.preview=null
   return say('paused','No changes made to your cart or orders.')
  }
  if(/^(yes|yes please|y|confirm|confirm again|haan|ha|place order|go ahead|yes place it)$/.test(t)){
   if(!s.preview||s.pending!==s.preview.confirmation_id)return s.cart.length?preview():say('clarify','Which dish should I add first?')
   const o=use('place_order',{confirmation_id:s.preview.confirmation_id})
   if(o.requires_confirmation)s.pending=o.confirmation_id
   if(o.requires_confirmation)return say('extra','Please confirm again. The total is ₹'+o.total+', above '+(o.total>2000?'₹2,000':'your budget')+'. Place it?',[],{total:o.total})
   return say('ordered','Order placed for ₹'+o.total+'. I’ll update you as it moves through the kitchen.',[],{order:o})
  }
  if(/^(no|nahi|stop|nevermind|cancel)$/.test(t)){s.preview=null;return say('paused','Checkout paused. Your cart is unchanged.')}
  const cancel=/^(?:please )?cancel (?:my |the |this |last |my last )?order(?: please)?$/.test(t)
  if(cancel||/track|status|where is my/.test(t)){
   const o=s.orders[0]
   if(!o)return say('clarify','There are no orders yet. What would you like?')
   const order=use(cancel?'cancel_order':'track_order',{order_id:o.order_id})
   return say('tracking','Your order is '+order.status.toLowerCase().replaceAll('_',' ')+'.',[],{order})
  }
  if(/^(preview|checkout|review|order now|place my order)/.test(t))return preview()
  if(/cancel.*order/.test(t))return say('clarify','Do you want to cancel your last order? Say “cancel my order” to do so.')
  s.preview=null
  if(/^(my cart|view cart|show cart|cart)/.test(t)){
   const bag=use('view_cart')
   if(!bag.items.length)return say('cart','Your bag is empty.')
   return say('cart',bag.items.map(d=>d.quantity+' × '+d.name+' (₹'+d.quantity*d.price+')').join(', ')+'. Total ₹'+bag.total+'.')
  }
  if(/usual|reorder|same as last/.test(t)){
   const o=s.orders.find(o=>!o.cancelled)
   if(!o)return say('clarify','No past order yet. Which dish would you like?')
   const old=structuredClone(s.cart)
   try{for(const [i,d] of o.items.entries())use('add_to_cart',{dish_id:d.id,quantity:d.quantity,mode:i?'add':'replace'})}catch(e){s.cart=old;throw e}
   return preview()
  }
  const edit=t.match(/(?:make (?:it|that)|change (?:it )?to|set quantity to) (\d+|zero|one|two|three|four|five|ten)\b/)
  if(edit||/^(remove|clear cart)/.test(t)){
   const cart=use('view_cart').items
   if(!cart.length)return say('clarify','Which dish should I '+(edit?'change the quantity of':'remove')+'?')
   if(t==='clear cart'){use('add_to_cart',{dish_id:cart[0].id,quantity:0,mode:'replace'});return say('cart','Your cart is empty.')}
   const targets=cart.length===1?cart:cart.filter(d=>t.split(' ').some(w=>w.length>3&&d.name.toLowerCase().includes(w)))
   if(targets.length!==1)return say('clarify','Which item in your cart should I change?')
   if(edit&&count(edit[1])>0)return add(targets[0],count(edit[1]),'set')
   use('add_to_cart',{dish_id:targets[0].id,mode:'set',quantity:0})
   return say('cart','Removed '+targets[0].name+'.')
  }
  const index=t.match(/\b(first|second|third|1st|2nd|3rd|that one|this one|it)\b/)
  if(index&&ctx.options?.length&&/add|choose|take|order|first|second|third|1st|2nd|3rd/.test(t)&&!/^show/.test(t)){
   if(index[1]==='it'&&ctx.options.length>1)return say('clarify','Which option should I add?')
   if(/\b(?:how|why|what|does|is|tell|describe)\b/.test(t)){
    const selected=menu.get(ctx.options[/second|2nd/.test(t)?1:/third|3rd/.test(t)?2:0])
    if(!selected)return say('clarify','Which of the displayed options did you mean?')
    return say('details',selected.name+' costs ₹'+selected.price+' each. Spice '+selected.spice_level+'/5. Listed allergens: '+(selected.allergens.join(', ')||'none listed')+'.')
   }
   const i=/second|2nd/.test(t)?1:/third|3rd/.test(t)?2:0
   if(!ctx.options[i])return say('clarify','That option isn’t on the list. Which available dish do you want?')
   const portions=t.match(/(?:add|take|order|for) (two|three|four|\d+)\b/)
   return add(menu.get(ctx.options[i]),portions?count(portions[1]):ctx.quantity||1)
  }
  const swap=/swap|replace|less spicy/.test(t)&&s.cart.length
  let replacing
  if(swap){
   const target=t.match(/(?:swap|replace) (?:the |my )?(.+?) (?:for|with) /)?.[1]
   const cart=use('view_cart').items
   const matches=target&&!['it','that','this'].includes(target)
    ?cart.filter(item=>item.name.toLowerCase().includes(target)):cart
   if(matches.length!==1)return say('clarify','Which dish in your bag should I replace?')
   replacing=matches[0]
  }
  const part=swap?t.split(/ for | with /).at(-1):t
  let a={...parse(translation.toLowerCase()),...parse(part)}
  const topic=predict(part)
  if(topic.score>=0.18){
   if(!a.query&&!a.cuisine&&!a.restaurant_id){
    if(topic.name==='sweet')a.cuisine='Desserts'
    if(topic.name==='street')a.cuisine='Street Food'
    if(topic.name==='healthy')a.cuisine='Healthy'
   }
   if(topic.name==='spice'&&a.max_spice===undefined)a.min_spice=4
   if(topic.name==='mild'&&!a.min_spice)a.max_spice=2
  }
  if(swap&&/less spicy/.test(t)){a.max_spice=Math.min(2,replacing.spice_level-1);delete a.min_spice}
  if(ctx.diet)a.diet=ctx.diet
  if(a.exclude_allergens)ctx.exclude=[...new Set([...(ctx.exclude||[]),...a.exclude_allergens])]
  if(ctx.exclude)a.exclude_allergens=ctx.exclude
  if(a.max_spice<0)return say('refuse','That dish is already at the lowest spice level.')
  const amount=t.match(/\b(?:for |order |get me |get |add |chahiye |want |need |^)(\d+|two|three|four|five|ten)\b(?!\s*(?:min|rupees|rs|ke andar))/)
  const quantity=swap?replacing.quantity:follow.continues&&!amount?ctx.quantity||1:count(amount?.[1])
  if(quantity>50||amount?.[1]==='0')return say('clarify','How many portions would you like, from 1 to 50?')
  if(!follow.continues&&!Object.keys(a).some(k=>k!=='exclude_allergens')&&topic.score<0.18&&!/available|menu|lunch|dinner|breakfast|light|recommend|surprise|snack|food|bhook|show all/.test(t))return say('clarify','Which dish, cuisine or budget do you have in mind?')
  if(ctx.budget!==undefined){
   const remaining=ctx.budget-use('view_cart').total+(swap?replacing.price*quantity:0)
   if(remaining<=0)return say('clarify','Your cart already meets or exceeds the budget. Would you like to change the budget or remove an item?')
   a.max_price=Math.floor(remaining/quantity)
  }
  if(follow.continues&&!swap){
   const previous={...ctx.filters}
   if(a.max_spice!==undefined)delete previous.min_spice
   if(a.min_spice!==undefined)delete previous.max_spice
   if(a.cuisine&&a.cuisine!==previous.cuisine)delete previous.query
   if(stated.max_price===undefined&&previous.max_price!==undefined&&quantity===ctx.quantity)
    a.max_price=Math.min(previous.max_price,a.max_price??Infinity)
   a={...previous,...a}
   if(follow.cheaper&&ctx.firstPrice)a.max_price=Math.min(a.max_price??Infinity,ctx.firstPrice-1)
   if(follow.quicker&&ctx.firstEta)a.max_eta=Math.min(a.max_eta??Infinity,ctx.firstEta-1)
  }
  if(!follow.more)ctx.seen=[]
  ctx.filters=a
  const find=f=>use('search_restaurants',f).restaurants.flatMap(r=>r.dishes)
  let rows=find(a)
  let reason=''
  if(/from .+\d/.test(t)&&!a.restaurant_id){reason='I couldn’t find that restaurant. ';rows=[]}
  if(!rows.length){
   if(follow.cheaper&&ctx.firstPrice&&(a.query||a.cuisine||a.restaurant_id)){
    ctx.options=[]
    return say('clarify','No cheaper '+(a.query||a.cuisine||'restaurant')+' options match below ₹'+ctx.firstPrice+'. Would you like to try a different dish?')
   }
   const {query,cuisine,restaurant_id,non_veg,...constraints}=a
   rows=find(constraints)
   if(!reason&&a.query==='biryani'&&!a.restaurant_id){
    const available=biryaniCities(s.profile)
    if(available.length&&!available.includes(s.profile.city))reason='No biryani matches your profile in '+s.profile.city+'. The demo has biryani for your profile in '+available.join(', ')+'. Change city in preferences to explore it. '
   }
   reason||='No exact match fits your preferences here. '
  }
  const limit=a.max_price??Math.floor(s.profile.budget/quantity)
  const score=d=>d.rating-0.012*d.eta-(d.price>limit?5:0)-(/light|healthy/.test(t)&&d.cuisine==='Healthy'?-2:0)
  rows.sort((x,y)=>{
   if(follow.byRating)return y.rating-x.rating
   if(follow.byTime||follow.quicker||topic.score>=0.18&&topic.name==='quick')return x.eta-y.eta
   if(follow.byPrice||follow.cheaper||topic.score>=0.18&&topic.name==='value')return x.price-y.price
   return score(y)-score(x)
  })
  const seen=new Set(ctx.seen||[])
  const options=rows.filter(d=>{
   const key=d.name.split(' (')[0]
   if(seen.has(key))return false
   seen.add(key);return true
  }).slice(0,3)
  if(!options.length&&follow.more)return say('clarify','You’ve seen all the matching dishes. Would you like a different cuisine?')
  ctx.seen=[...(ctx.seen||[]),...options.map(d=>d.name.split(' (')[0])]
  ctx.firstPrice=options[0]?.price
  ctx.firstEta=options[0]?.eta
  ctx.options=options.map(d=>d.id);ctx.quantity=quantity
  if(!options.length)return say('refuse',reason+'Would you like to change the price or delivery time?')
  if(reason)return say('alternative',reason+'Would you like one of these alternatives'+(quantity>1?' for '+quantity:'')+'?',options,{quantity})
  if(swap){
   const previous=structuredClone(s.cart)
   try{
    use('add_to_cart',{dish_id:replacing.id,mode:'set',quantity:0})
    s.context=ctx
    return add(options[0],quantity)
   }catch(error){
    s.cart=previous
    s.context=ctx
    throw error
   }
  }
  if(!follow.continues&&/^(order |get me |get \d|add |mangwa)|for (two|three|four|\d+)|mangwa do/.test(t)&&!/(show|suggest|recommend|options)/.test(t))return add(options[0],quantity)
  if(follow.more||follow.byPrice||follow.cheaper||follow.byTime||follow.quicker||follow.byRating){
   const label=follow.byPrice||follow.cheaper?'Lowest prices first':follow.byTime||follow.quicker?'Fastest delivery first':follow.byRating?'Highest ratings first':'More matches'
   return say('options',label+' in '+s.profile.city+'. Which would you like?',options,{quantity})
  }
  return say('options','Here '+(options.length===1?'is a match':'are my top picks')+' in '+s.profile.city+'. Which would you like?',options,{quantity})
 }catch(e){return say('refuse',e.message)}
}

