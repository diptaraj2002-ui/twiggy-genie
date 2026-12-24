const $=id=>document.getElementById(id)
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const money=n=>'₹'+n.toLocaleString('en-IN')
const button=(text,act,id='',cls='')=>'<button class="'+cls+'" data-act="'+act+'" data-id="'+esc(id)+'">'+esc(text)+'</button>'
const options=(list,v)=>list.map(x=>'<option '+(v===x?'selected':'')+'>'+esc(x)+'</option>').join('')
let updates
let token=localStorage.twiggy,config,s,restaurants=[],timer,speaking=false,busy=false
function notify(text){
 if($('modal').open&&$('error')){$('error').textContent=text;return}
 $('notice').textContent=text;$('notice').hidden=false
 clearTimeout(timer);timer=setTimeout(()=>$('notice').hidden=true,3500)
}
function modal(html){
 $('content').innerHTML=html+'<p id="error"></p>'
 if(!$('modal').open)$('modal').showModal()
}
function close(){$('modal').close()}
$('close').onclick=close
async function api(path,body,stream=false){
 const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:stream?'application/x-ndjson':'application/json'},body:JSON.stringify(body)})
 if(!r.ok)throw Error((await r.json()).error)
 return stream?r:r.json()
}
function bubble(text,own=false){
 const el=document.createElement('div')
 el.className='bubble'+(own?' mine':'');el.textContent=text;$('feed').append(el)
 return el
}
const bottom=()=>{$('feed').scrollTop=$('feed').scrollHeight}
function icon(r){
 return {'South Indian':'🥞','North Indian':'🍛',Chinese:'🥡',Biryani:'🍚',Healthy:'🥗',Desserts:'🍨',Seafood:'🍤','Street Food':'🥙'}[r]||'🍽'
}
function dish(d,n=1){
 return '<div class="card"><small>'+esc(d.veg_type.toUpperCase())+' · '+d.eta+' MIN</small><h3>'+esc(d.name)+'</h3><p class="sub">'+esc(d.restaurant)+' · ★ '+d.rating+'<br>Spice '+d.spice_level+'/5 · '+esc(d.allergens.join(', ')||'No listed allergens')+'</p><strong class="price">'+money(n*d.price)+'</strong>'+button('Add '+n+' +','add',d.id+':'+n)+'</div>'
}
const searchTerm=()=>$('query').value.toLowerCase().trim().replace(/\s+/g,' ').replace(/\b(?:biriyani|biryani|biriani|briyani)s?\b/g,'biryani')
function matchingDishes(r,term){
 return r.dishes.filter(d=>(term.split(' ').includes('biryani')&&!term.includes(r.name.toLowerCase())?d.name:r.name+' '+r.cuisine+' '+d.name).toLowerCase().includes(term))
}
function showGrid(){
 const term=searchTerm()
 const rows=restaurants.map(r=>({...r,dishes:matchingDishes(r,term)})).filter(r=>r.dishes.length&&(!$('cuisine').value||r.cuisine===$('cuisine').value))
 if(term==='biryani'&&!rows.length&&!$('cuisine').value){
  const cities=s.biryaniCities||[]
  $('grid').innerHTML='<article class="card" style="grid-column:1/-1"><h3>No biryani matches your preferences in '+esc(s.profile.city)+'</h3><p class="sub">'+(cities.length?'Available with your preferences in the demo cities below. Select one to review your settings.':'Try reviewing your delivery preferences.')+'</p>'+cities.map(city=>button(city,'city',city)).join(' ')+button('Edit preferences','profile')+'</article>'
  return
 }
 const min=(r,k)=>Math.min(...r.dishes.map(d=>d[k]))
 const k=['','eta','price'][$('sort').selectedIndex]
 if(k)rows.sort((a,b)=>min(a,k)-min(b,k))
 $('grid').innerHTML=rows.map(r=>'<article class="card"><div class="line"><div class="icon">'+icon(r.cuisine)+'</div><span class="tag">★ '+r.rating+'</span></div><h3>'+esc(r.name)+'</h3><p class="sub">'+esc(r.cuisine)+' · From '+money(min(r,'price'))+' · '+min(r,'eta')+'+ min</p>'+button('View '+r.dishes.length+' dishes','menu',r.id)+'</article>').join('')||'No matching restaurants. Try clearing the filters.'
}
async function load(){
 restaurants=(await api('restaurants')).restaurants
 $('cuisine').innerHTML='<option value="">All cuisines</option>'+options([...new Set(restaurants.map(r=>r.cuisine))])
 showGrid()
}
$('query').oninput=$('cuisine').onchange=$('sort').onchange=showGrid
$('reset').onclick=()=>{$('query').value=$('cuisine').value='';$('sort').selectedIndex=0;showGrid()}
const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED']
function orderCard(o){
 const i=stages.indexOf(o.status)
 return '<div class="card"><small>ORDER · '+o.order_id.slice(0,8)+'</small><h3>'+o.status.replaceAll('_',' ')+' · '+money(o.total)+'</h3><p>'+esc(o.items.map(d=>d.quantity+' × '+d.name).join(', '))+'</p><p class="sub">'+esc(o.city)+' · '+new Date(o.created).toLocaleTimeString()+'</p>'+(i>=0?'<progress max="5" value="'+(i+1)+'"></progress>':'')+(i>=0&&i<2?button('Cancel order','cancel',o.order_id):'')+'</div>'
}
function paint(){
 $('group').textContent=s.sharing?'Manage group':'Group order'
 $('meal').textContent=mealPeriod()[0]+' picks'
 const {profile:p,cart:c,orders}=s,n=c.items.reduce((a,d)=>a+d.quantity,0)
 $('account').textContent=s.login?'Account':'Sign in'
 $('location').textContent='◎ '+p.city+' ▾'
 $('basket').textContent='Bag · '+n
 $('prefs').innerHTML='<small>YOUR PREFERENCES</small><p>'+esc(p.diet)+' · '+money(p.budget)+' budget<br>'+esc(p.allergens.length?'Avoid '+p.allergens.join(', '):'No allergies specified')+'</p>'+button('Edit preferences','profile')
 $('cart').innerHTML='<div class="line"><h2>Your bag</h2><span class="sub">'+n+(n===1?' item':' items')+'</span></div>'+(n?c.items.map(d=>'<div class="row"><div><b>'+esc(d.name)+'</b><p class="sub">'+money(d.price*d.quantity)+'</p></div><div class="spacer"></div>'+button('−','set',d.id+':'+(d.quantity-1))+d.quantity+button('+','set',d.id+':'+(d.quantity+1))+'</div>').join('')+'<div class="line"><b>Total</b><b>'+money(c.total)+'</b></div>'+(c.over_budget?'<p class="price">Over budget</p>':'')+button('Review order →','preview','','primary wide'):'<div class="empty"><div class="icon">🛍</div><h3>Your bag is empty</h3><p class="sub">Ask Genie or browse nearby menus.</p></div>')
 $('tracking').innerHTML=orders.length?orderCard(orders[0]):''
}
async function refresh(){s=await api('state');paint()}
async function setup(){
 await refresh();$('feed').replaceChildren()
 for(const h of s.history){bubble(h.text,true);bubble(h.reply)}
 await load();bottom();updates?.abort();updates=new AbortController();listen(updates.signal)
}
async function ask(text){
 if(busy||!text.trim())return
 busy=true;$('send').disabled=true
 close();$('msg').value=''
 document.querySelectorAll('#feed button').forEach(b=>b.disabled=true)
 bubble(text,true)
 const el=bubble('Looking…'),trace=document.createElement('details')
 el.before(trace);bottom()
 $('compose').scrollIntoView({block:'nearest'})
 try{
  const resp=await api('chat',{text},true)
  let buffer='',calls=[],out
  el.textContent=''
  const reader=resp.body.pipeThrough(new TextDecoderStream()).getReader()
  while(true){
   const {done,value}=await reader.read();if(done)break
   buffer+=value
   const lines=buffer.split('\n');buffer=lines.pop()
   for(const l of lines){
    const e=JSON.parse(l)
    if(e.tool){
     calls.push(e.tool)
     trace.innerHTML='<summary>'+calls.length+' tool calls · '+esc(calls.map(x=>x.name).join(' → '))+'</summary>'+calls.map(x=>esc(x.name+' '+JSON.stringify(x.args))).join('<br>')
    }
    if(e.word)el.textContent+=e.word
    if(e.done)out=e.done
    bottom()
   }
  }
  if(!calls.length)trace.remove()
  if(out.options.length)$('feed').insertAdjacentHTML('beforeend','<div class="picks">'+out.options.map(d=>dish(d,out.quantity)).join('')+'</div>')
  if(out.options.length)$('feed').insertAdjacentHTML('beforeend','<div class="refine">'+['Show more','Cheapest','Fastest','Highest rated'].map(text=>button(text,'refine',text)).join('')+'</div>')
  if(['preview','extra'].includes(out.kind))$('feed').insertAdjacentHTML('beforeend','<div class="line">'+button('No, go back','no')+button(out.kind==='extra'?'Confirm again':'Yes, place order','yes','','primary')+'</div>')
  if(speaking)readReply(out.message+' '+out.options.slice(0,3).map(d=>d.name+', '+d.price+' rupees').join('. '))
  await refresh();bottom();$('compose').scrollIntoView({block:'nearest'})
 }catch(e){el.textContent=e.message}finally{busy=false;$('send').disabled=false}
}
$('prompt').onsubmit=e=>{e.preventDefault();ask($('msg').value)}
$('choices').onclick=e=>{if(e.target.tagName==='BUTTON')ask(e.target.textContent)}
function readReply(text){
 const synth=window.speechSynthesis
 if(!synth)return notify('Read aloud is unavailable on this browser.')
 const voices=synth.getVoices().filter(v=>v.localService&&v.lang.startsWith('en'))
 if(!voices.length)return notify('Install a local English voice to hear replies.')
 synth.cancel()
 const speech=new SpeechSynthesisUtterance(text)
 speech.voice=voices.find(v=>v.lang==='en-IN')||voices[0]
 synth.speak(speech)
}
function toggleReading(on){
 speaking=on
 $('read').textContent=on?'Mute replies':'Read aloud'
 $('read').setAttribute('aria-pressed',String(on))
 if(!on)window.speechSynthesis?.cancel()
}
$('mic').onclick=()=>{
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
 if(!Speech)return notify('Voice input unavailable. Use keyboard dictation or type instead.')
 if(busy)return
 modal('<h2>Speak your order</h2><p>Your browser may process audio online. Only speak food preferences. Review the text before sending it to Genie.</p><button class="primary wide" id="record">Start listening</button>')
 $('record').onclick=()=>{
  close()
  window.speechSynthesis?.cancel()
  const rec=new Speech()
  rec.lang='en-IN'
  const done=()=>{$('mic').disabled=false;$('voiceStatus').textContent=''}
  rec.onresult=e=>{
   $('msg').value=e.results[0][0].transcript.slice(0,600)
   $('msg').focus()
   toggleReading(true)
   notify('Review your words, then press Send.')
  }
  rec.onerror=e=>{done();notify(e.error==='not-allowed'?'Allow microphone access or type your request.':'Could not hear you. Try again or type your request.')}
  rec.onend=done
  try{$('mic').disabled=true;$('voiceStatus').textContent='Listening...';rec.start()}
  catch{done();notify('Microphone unavailable. Type your order instead.')}
 }
}
function preferences(){
 const p=s.profile
 modal('<h2>Delivery preferences</h2><form id="profile"><label>City<select name="city">'+options(Object.keys(config.cities),p.city)+'</select></label><label>Address<input name="address" value="'+esc(p.address)+'" maxlength="200" placeholder="Use a fictional address"></label><label>Diet<select name="diet">'+options(config.diets,p.diet)+'</select></label><label>Budget in ₹<input name="budget" type="number" min="1" max="100000" required value="'+p.budget+'"></label><b>Avoid allergens</b><div>'+config.allergens.map(a=>'<label style="display:inline-block;margin:5px"><input style="display:inline;width:auto" type="checkbox" name="avoid" value="'+a+'" '+(p.allergens.includes(a)?'checked':'')+'> '+esc(a)+'</label>').join('')+'</div><details><summary>Delivery coordinates · defaults to city centre</summary><label>Latitude<input type="number" step="any" name="lat" value="'+p.lat+'"></label><label>Longitude<input type="number" step="any" name="lng" value="'+p.lng+'"></label></details><p class="sub">Saving clears the current bag and checkout.</p><button class="primary wide">Save preferences</button></form>')
 const f=$('profile')
 f.elements.city.onchange=()=>{const [x,y]=config.cities[f.elements.city.value];f.elements.lat.value=x;f.elements.lng.value=y}
 f.onsubmit=async e=>{
  e.preventDefault();const data=new FormData(f),a=Object.fromEntries(data)
  try{await api('profile',{...a,budget:+a.budget,lat:+a.lat,lng:+a.lng,allergens:data.getAll('avoid')});close();await setup()}catch(e){notify(e.message)}
 }
}
function auth(signup=false){
 if(s.login)return modal('<h2>'+esc(s.login)+'</h2>'+button('Preferences','profile')+' '+button('Sign out','logout'))
 modal('<h2>'+(signup?'Create account':'Sign in')+'</h2><p class="sub">Guest carts are separate from saved accounts.</p><form id="auth"><label>Username<input name="login" minlength="3" required autocomplete="username"></label><label>Password<input name="password" type="password" minlength="8" required autocomplete="'+(signup?'new':'current')+'-password"></label><button class="primary wide">'+(signup?'Create account':'Sign in')+'</button></form>'+button(signup?'Already registered? Sign in':'Create account',signup?'login':'signup','','wide'))
 $('auth').onsubmit=async e=>{
  e.preventDefault()
  try{token=localStorage.twiggy=(await api(signup?'signup':'login',Object.fromEntries(new FormData(e.target)))).token;close();await setup();if(signup)preferences()}catch(e){notify(e.message)}
 }
}
$('orders').onclick=()=>modal('<h2>Order history</h2>'+(s.orders.map(orderCard).join('')||'No orders yet.'))
$('account').onclick=()=>auth()
$('location').onclick=preferences
$('basket').onclick=()=>$('cart').scrollIntoView({behavior:'smooth'})
document.addEventListener('click',async e=>{
 const {act,id}=e.target.dataset
 if(!act||busy)return
 try{
  if(act==='profile')return preferences()
  if(act==='city'){
   preferences()
   const city=$('profile').elements.city
   city.value=id;city.onchange()
   return
  }
  if(act==='login'||act==='signup')return auth(act==='signup')
  if(act==='logout'){await api('logout',{});localStorage.removeItem('twiggy');return location.reload()}
  if(act==='refine')return ask(id)
  if(['yes','no','preview'].includes(act))return ask(act)
  if(act==='menu'){
   const r=restaurants.find(x=>x.id===id)
   return modal('<h2>'+esc(r.name)+'</h2><div class="picks">'+matchingDishes(r,searchTerm()).map(d=>dish(d)).join('')+'</div>')
  }
  if(act==='add'||act==='set'){
   const [dish_id,n]=id.split(':')
   await api('cart/items',{dish_id,quantity:+n,mode:act});close()
   document.querySelectorAll('#feed button[data-act=yes]').forEach(b=>b.disabled=true)
   notify('Bag updated')
  }
  if(act==='cancel'){await api('orders/'+id+'/cancel',{});close();bubble('Order cancelled.')}
  await refresh()
 }catch(e){notify(e.message)}
})
async function init(){
 config=await api('config')
 if(config.model)document.querySelector('footer').textContent='Simulated orders · Requests can go to Gemini. Use fictional details only.'
 if(!token||(await fetch('/api/state',{headers:{Authorization:'Bearer '+token}})).status===401)token=localStorage.twiggy=(await api('eval/token',{})).token
 await setup()
 if(invite)await joinBag()
}
 async function tick(){
  if(!s)return
  const prev=s.orders, oldCart=JSON.stringify(s.cart)
  try{
   await refresh()
   if(oldCart!==JSON.stringify(s.cart)&&!s.preview){
    document.querySelectorAll('[data-act=yes]').forEach(b=>b.disabled=true)
    if(s.sharing)notify('Group bag updated. Review your bag before ordering.')
   }
   for(const o of s.orders)if(prev.some(x=>x.order_id===o.order_id&&o.status!==x.status)){bubble('Order '+o.order_id.slice(0,8)+' · '+o.status.replaceAll('_',' '));bottom()}
  }catch{}
 }
 async function listen(signal){
  try{
   const r=await fetch('/api/events',{signal,headers:{Authorization:'Bearer '+token}})
   if(!r.ok)throw Error()
   const reader=r.body.getReader()
   while(!(await reader.read()).done)await tick()
  }catch{}
  if(!signal.aborted)setTimeout(()=>listen(signal),5000)
 }
const invite=/^#group=([a-f0-9]{64})$/.exec(location.hash)?.[1]
$('choices').insertAdjacentHTML('beforebegin','<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:14px;font-size:13px"><button id="meal">Meal picks</button><button id="group">Group order</button><button id="read" aria-pressed="false">Read aloud</button>'+(invite?'<button id="join">Open shared bag</button>':'')+'<span id="voiceStatus" role="status"></span></div>')
window.speechSynthesis?.getVoices()
$('read').onclick=()=>{
 toggleReading(!speaking)
 if(speaking)readReply([...document.querySelectorAll('#feed .bubble:not(.mine)')].at(-1)?.textContent||'Genie will read replies aloud.')
}
function mealPeriod(hour=Number(new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'Asia/Kolkata'}).format(new Date()))){
 if(hour>=5&&hour<11)return ['Breakfast',/dosa|idli|poha|paratha|upma|sandwich|vada/i]
 if(hour>=11&&hour<16)return ['Lunch',/thali|rice|biryani|dal|bowl|rajma/i]
 if(hour>=16&&hour<19)return ['Snack',/chaat|roll|momo|samosa|sandwich|pav|tikki/i]
 if(hour>=19&&hour<23)return ['Dinner',/paneer|curry|roti|biryani|noodle|dal|pizza/i]
 return ['Late-night',/soup|salad|wrap|dosa|sandwich|roll/i]
}
$('meal').onclick=()=>{
 const [meal,match]=mealPeriod()
 const remaining=s.profile.budget-s.cart.total
 const all=restaurants.flatMap(r=>r.dishes).filter(d=>d.price<=remaining)
 all.sort((a,b)=>Number(match.test(b.name))-Number(match.test(a.name))||b.rating-a.rating||a.eta-b.eta)
 const unique=[...new Map(all.map(d=>[d.name,d.name])).keys()].slice(0,4)
 modal('<h2>'+meal+' picks</h2><p class="sub">India time &middot; '+esc(s.profile.city)+' &middot; '+money(Math.max(0,remaining))+' left in your budget</p>'+(unique.length?unique.map(name=>dish(all.find(d=>d.name===name))).join(''):'No dishes fit the remaining budget. Try adjusting your bag or preferences.'))
}
const group=(action,more={})=>api('group',{action,code:invite,...more})
$('group').onclick=()=>{
 modal('<h2>Group order</h2><p>Anyone with the link can see your city and bag and add dishes for 30 minutes. Only you can check out. Share with trusted friends.</p><button id="share" class="primary wide">'+(s.sharing?'Replace invite link':'Create invite link')+'</button><div id="linkBox"></div><button id="revoke" class="wide" '+(s.sharing?'':'hidden')+'>Stop sharing</button>')
 $('share').onclick=async()=>{
  try{
   const {code}=await group('open')
   $('linkBox').innerHTML='<label>Invite link<input id="invite" readonly></label><button id="copy" class="wide">Copy link</button>'
   $('invite').value=location.origin+'/#group='+code
   $('copy').onclick=async()=>{
    $('invite').select()
    try{await navigator.clipboard.writeText($('invite').value);$('copy').textContent='Copied'}catch{notify('Select the link and copy it manually.')}
   }
   $('revoke').hidden=false;$('share').textContent='Replace invite link'
   await refresh()
  }catch(e){notify(e.message)}
 }
 $('revoke').onclick=async()=>{try{await group('close');close();await refresh();notify('Group link closed.')}catch(e){notify(e.message)}}
}
if(invite)$('join').onclick=joinBag
async function joinBag(){
 modal('<h2>Shared bag</h2><p id="shared">Opening invite...</p><div id="sharedMenu"></div>')
 const panel=$('shared'),menu=$('sharedMenu')
 function render(cart){
  panel.textContent=cart.city+' | '+(cart.items.map(d=>d.quantity+' x '+d.name).join(', ')||'Empty bag')+' | '+money(cart.total)
 }
 try{
  const cart=await group('menu')
  if(!panel.isConnected)return
  render(cart)
  menu.innerHTML='<p class="sub">Only the host can order. Your saved diet is '+esc(s.profile.diet)+'. Check allergens before adding.</p><button id="editGuest">My preferences</button> <button id="sync">Refresh bag</button><label>Find a dish<input id="findDish" type="search"></label><div id="sharedList"></div>'
  $('editGuest').onclick=preferences
  $('sync').onclick=async()=>{try{render(await group('read'))}catch(e){notify(e.message)}}
  const list=$('sharedList')
  function filter(){
   const q=$('findDish').value.trim().toLowerCase().replaceAll('biriyani','biryani')
   list.innerHTML=cart.dishes.filter(d=>(d.name+' '+d.restaurant).toLowerCase().includes(q)).map(d=>'<div class="card"><b>'+esc(d.name)+' &middot; '+money(d.price)+'</b><p class="sub">'+esc(d.restaurant)+' &middot; '+esc(d.allergens.join(', ')||'No listed allergens')+'</p><button data-group="'+esc(d.id)+'">Add to shared bag</button></div>').join('')||'No matching dishes for these preferences.'
  }
  $('findDish').oninput=filter;filter()
  list.onclick=async e=>{
   const btn=e.target
   if(!btn.dataset.group)return
   btn.disabled=true
   try{render(await group('add',{dish_id:btn.dataset.group}));btn.textContent='Added! Add another'}
   catch(err){notify(err.message)}finally{btn.disabled=false}
  }
 }catch(e){panel.textContent=e.message}
}
init().catch(e=>notify(e.message))

