// Verify a saved user and order survive a real server process restart.
import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'twiggy-test-'))
let child,base
async function start(){
 child=spawn(process.execPath,['server.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',NO_LISTEN:'0',ENABLE_GEMINI:'0',OPEN_BROWSER:'0',DB_PATH:join(dir,'test.db')},stdio:['ignore','pipe','inherit']})
 const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(8000)})
 base=line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0]
}
async function stop(){
 if(!child||child.exitCode!==null||child.signalCode)return
 const closed=once(child,'close')
 child.kill()
 await closed
}
async function request(path,data,token){
 const response=await fetch(base+'/api/'+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
 assert.equal(response.status,200)
 return response.json()
}
try{
 await start()
 const input={login:'restart-check',password:'example-test-only',diet:'veg',allergens:['peanut']}
 const {token}=await request('signup',input)
 await request('chat',{text:'order dosa'},token)
 const {order}=await request('chat',{text:'yes'},token)
 await request('cart/items',{dish_id:'D0001'},token)
 await stop()
 await start()
 const next=await request('login',input)
 const s=await request('state',null,next.token)
 assert.deepEqual(s.profile.allergens,['peanut'])
 assert.equal(s.orders[0].order_id,order.order_id)
 assert.equal(s.cart.total,343)
 console.log('PASS restart: credentials, profile, order history and bag recovered')
}finally{
 await stop()
 for(const file of ['test.db','test.db-wal','test.db-shm'])rmSync(join(dir,file),{force:true})
}
