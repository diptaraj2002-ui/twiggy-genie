import './seed.js'
import http from 'node:http'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {randomBytes,scrypt,createHash,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {fresh,profile,check,view,status,cities,diets,allergens,biryaniCities} from './commerce.js'
import {call,rpc} from './mcp.js'
import {chat,interpret} from './agent.js'
const db=new DatabaseSync(process.env.DB_PATH||'twiggy.db')
db.exec(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,login TEXT UNIQUE,salt TEXT,password BLOB,state TEXT);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);`)
const sql=q=>db.prepare(q)
const token=()=>randomBytes(32).toString('hex')
const hash=t=>createHash('sha256').update(t).digest('hex')
const derive=promisify(scrypt)
// Only invitation digests are retained. Links grant read/add access only.
const groups=new Map()
function endGroup(uid){
 for(const [key,g] of groups)if(g.uid===uid)groups.delete(key)
}
function activeGroup(uid){
 return [...groups.values()].some(g=>g.uid===uid&&g.until>Date.now())
}
setInterval(()=>{for(const [k,g] of groups)if(g.until<=Date.now())groups.delete(k)},60000).unref()
function sharedCart(host){
 const {items,total}=view(host)
 return {city:host.profile.city,total,items:items.map(({name,quantity,price})=>({name,quantity,price}))}
}
const limits=new Map()
setInterval(()=>{limits.clear();sql('DELETE FROM sessions WHERE expires<?').run(Date.now())},60000).unref()
const assets={'/evaluation':['report.html','text/html'],'/report.js':['report.js','text/javascript'],'/results.json':['results.json','application/json'],'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css'],'/bowl.svg':['bowl.svg','image/svg+xml']}
const routes={'/api/restaurants':'search_restaurants','/api/cart':'view_cart','/api/cart/items':'add_to_cart','/api/orders/preview':'preview_order','/api/orders':'place_order'}
export const server=http.createServer(async(req,res)=>{
 let url
 try{url=new URL(req.url,'http://localhost')}catch{res.writeHead(400);res.end();return}
 const path=url.pathname,method=req.method
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
 function send(data,code=200,type='application/json'){
  res.writeHead(code,{'Content-Type':type+'; charset=utf-8'})
  res.end(data==null?'':type==='application/json'&&!Buffer.isBuffer(data)?JSON.stringify(data):data)
 }
 try{
  if(Object.hasOwn(assets,path)){
   const [name,type]=assets[path]
   return send(readFileSync('public/'+name),200,type)
  }
  if(path==='/health')return send({ok:true})
  if(path==='/favicon.ico')return send(null,204)
  if(path==='/api/config')return send({cities,diets,allergens,model:process.env.ENABLE_GEMINI==='1'&&!!process.env.GEMINI_API_KEY})
  if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send({error:'Invalid origin'},403)
  if(path==='/mcp'&&method!=='POST'){res.setHeader('Allow','POST');return send(null,405)}
  const ip=req.socket.remoteAddress
  const count=(limits.get(ip)||0)+1;limits.set(ip,count)
  if(count>3000)return send({error:'Rate limit'},429)
  let raw=''
  req.setEncoding('utf8')
  for await(const part of req){raw+=part;check(raw.length<32768,'Request too large')}
  const b=raw?JSON.parse(raw):{}
  check(b&&typeof b==='object'&&!Array.isArray(b),'Expected object')
  if(method==='POST'&&['/api/eval/token','/api/signup','/api/login'].includes(path)){
   const evaluation=path==='/api/eval/token'
   const login=evaluation?null:String(b.login||'').trim().toLowerCase()
   let uid
   if(!evaluation){
    check(/^[a-z0-9._@+-]{3,100}$/.test(login)&&typeof b.password==='string'&&b.password.length>=8&&b.password.length<=128,'Use a username of 3+ characters and password of 8–128 characters.')
    const row=sql('SELECT * FROM users WHERE login=?').get(login)
    const salt=row?.salt||token(),password=await derive(b.password,salt,64)
    if(path==='/api/login'){
     check(row&&timingSafeEqual(password,row.password),'Incorrect username or password')
     uid=row.id
    }else{
     check(!row,'Username taken')
     uid=sql('INSERT INTO users(login,salt,password,state) VALUES(?,?,?,?)').run(login,salt,password,JSON.stringify(fresh(b))).lastInsertRowid
    }
   }else uid=sql('INSERT INTO users(state) VALUES(?)').run(JSON.stringify(fresh(b))).lastInsertRowid
   const t=token()
   sql('INSERT INTO sessions VALUES(?,?,?)').run(hash(t),uid,Date.now()+86400000)
   return send({token:t})
  }
  const key=hash((req.headers.authorization||'').match(/^Bearer (\S+)$/i)?.[1]||'')
  const lookup=()=>sql('SELECT u.* FROM users u JOIN sessions s ON u.id=s.uid WHERE s.hash=? AND s.expires>?').get(key,Date.now())
  if(!lookup())return send({error:'Sign in required'},401)
  if(path==='/api/events'&&method==='GET'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-Accel-Buffering':'no'})
   let last=''
   function push(){
    const user=lookup()
    if(!user)return res.end()
    const items=JSON.parse(user.state).orders.map(status).map(o=>[o.order_id,o.status])
    const data=JSON.stringify({items,cart:JSON.parse(user.state).cart,sharing:activeGroup(user.id)})
    if(last!==data){res.write('data: '+data+'\\n\\n');last=data}
   }
   const interval=setInterval(push,1500)
   res.on('close',()=>clearInterval(interval))
   push();return
  }
  if(path==='/api/logout'){endGroup(lookup().id);sql('DELETE FROM sessions WHERE hash=?').run(key);return send({ok:true})}
  let translation=''
  if(path==='/api/chat'){
   check(method==='POST'&&typeof b.text==='string'&&b.text.trim()&&b.text.length<=600,'Enter a request of 1–600 characters.')
   translation=await interpret(b.text)
  }
  // No awaits between reading and writing the user's aggregate in this single-process service.
  const row=lookup();check(row,'Session expired')
  const s=JSON.parse(row.state)
  if(path==='/api/group'&&method==='POST'){
   if(b.action==='open'){
    endGroup(row.id)
    const code=token(),until=Date.now()+1800000
    groups.set(hash(code),{uid:row.id,until})
    return send({code,until})
   }
   if(b.action==='close'){endGroup(row.id);return send({ok:true})}
   check(typeof b.code==='string','Invite required')
   const group=groups.get(hash(b.code))
   check(group&&group.until>Date.now(),'Group link expired or closed.')
   const host=JSON.parse(sql('SELECT state FROM users WHERE id=?').get(group.uid).state)
   const cart=sharedCart(host)
   if(b.action==='read')return send(cart)
   // Shared options use the city centre, never the host's coordinates.
   const guest={...s.profile,city:cart.city,lat:cities[cart.city][0],lng:cities[cart.city][1]}
   if(b.action==='menu'){
    const allowed=new Set(call(host,'search_restaurants',{}).restaurants.flatMap(r=>r.dishes.map(d=>d.id)))
    const dishes=call({...s,profile:guest},'search_restaurants',{}).restaurants.flatMap(r=>r.dishes).filter(d=>allowed.has(d.id))
    return send({...cart,dishes})
   }
   check(b.action==='add','Unsupported group action')
   const args={dish_id:b.dish_id,quantity:1,mode:'add'}
   call({...s,cart:[],profile:guest},'add_to_cart',args)
   call(host,'add_to_cart',args)
   sql('UPDATE users SET state=? WHERE id=?').run(JSON.stringify(host),group.uid)
   return send(sharedCart(host))
  }
  const snapshot=()=>({sharing:activeGroup(row.id),profile:s.profile,biryaniCities:biryaniCities(s.profile),cart:view(s),orders:s.orders.map(status),login:row.login,preview:!!s.preview&&s.preview.expires>Date.now(),history:s.history||[]})
  let out
  if(path==='/mcp')out=rpc(s,b)
  else if(path==='/api/state')return send(snapshot())
  else if(path==='/api/profile'&&method==='POST'){
   s.profile=profile(b);endGroup(row.id);s.preview=null;s.pending=null;s.context={};s.cart=[];s.history=[]
   out=snapshot()
  }else if(path==='/api/chat'){
   out=chat(s,b.text,translation)
   s.history=[...(s.history||[]),{text:b.text,reply:out.message}].slice(-12)
  }else if(path==='/api/orders'&&method==='GET')return send(s.orders.map(status))
  else if(/^\/api\/restaurants\/R\d+\/menu$/.test(path))out=call(s,'get_menu',{restaurant_id:path.split('/')[3]})
  else if(/^\/api\/orders\/[a-f0-9-]+(\/cancel)?$/.test(path)){
   const cancel=path.endsWith('/cancel')
   check(!cancel||method==='POST','POST required')
   out=call(s,cancel?'cancel_order':'track_order',{order_id:path.split('/')[3]})
  }else if(Object.hasOwn(routes,path)){
   const args=method==='GET'?Object.fromEntries([...url.searchParams].map(([k,v])=>[k,/^(min|max)_/.test(k)?Number(v):['veg','non_veg','dish_only'].includes(k)&&/^(true|false)$/.test(v)?v==='true':v])):b
   check(method==='POST'||['search_restaurants','view_cart'].includes(routes[path]),'POST required')
   out=call(s,routes[path],args)
  }else return send({error:'Route not found'},404)
  if(s.orders[0]?.order_id!==JSON.parse(row.state).orders[0]?.order_id)endGroup(row.id)
  if(JSON.stringify(s)!==row.state)sql('UPDATE users SET state=? WHERE id=?').run(JSON.stringify(s),row.id)
  if(out===null)return send(null,202)
  if(path==='/api/chat'&&req.headers.accept==='application/x-ndjson'){
   res.writeHead(200,{'Content-Type':'application/x-ndjson','X-Accel-Buffering':'no'})
   for(const tool of out.trace)res.write(JSON.stringify({tool})+'\n')
   for(const word of out.message.match(/\S+\s*/g)||[]){
    if(res.destroyed)return
    res.write(JSON.stringify({word})+'\n')
    await new Promise(r=>setTimeout(r,24))
   }
   return res.end(JSON.stringify({done:out})+'\n')
  }
  send(out)
 }catch(e){
  const internal=e.code?.startsWith('ERR_SQLITE')||e instanceof TypeError
  send({error:internal?'Could not process request':e.message},400)
 }
})
if(process.env.NO_LISTEN!=='1')server.listen(Number(process.env.PORT||4317),process.env.HOST||'127.0.0.1',()=>{const url='http://127.0.0.1:'+server.address().port
 console.log('Twiggy is running at '+url+' · Press Ctrl+C to stop')
 if(process.env.OPEN_BROWSER==='1'&&process.platform==='win32')spawn('explorer.exe',[url],{detached:true,stdio:'ignore'}).on('error',()=>console.log('Open '+url+' in your browser')).unref()
})

