// External client smoke test. Use either the standalone SDK or the SDK bundled with Playwright.
import {createRequire} from 'node:module'
import {dirname} from 'node:path'
import {user,base,stop} from './harness.js'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
async function sdk(){
 if(process.env.USE_PLAYWRIGHT_SDK==='1')return require(dirname(require.resolve('playwright-core/package.json'))+'/lib/utilsBundle.js')
 return {...await import('@modelcontextprotocol/sdk/client/index.js'),...await import('@modelcontextprotocol/sdk/client/streamableHttp.js')}
}
try{
 const {Client,StreamableHTTPClientTransport}=await sdk()
 const {token}=await user()
 const client=new Client({name:'twiggy-client-check',version:'1.0.0'})
 await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}))
 const tools=await client.listTools()
 assert.equal(tools.tools.length,8)
 async function call(name,args={}){
  const v=await client.callTool({name,arguments:args})
  assert.ok(!v.isError,v.content[0].text.slice(0,140))
  console.log(name,'OK')
  return v.structuredContent
 }
 const r=await call('search_restaurants',{cuisine:'South Indian'})
 const menu=await call('get_menu',{restaurant_id:r.restaurants[0].id})
 await call('add_to_cart',{dish_id:menu.dishes[0].id})
 assert.equal((await call('view_cart')).items.length,1)
 const {confirmation_id}=await call('preview_order')
 const {order_id}=await call('place_order',{confirmation_id})
 await call('track_order',{order_id})
 assert.equal((await call('cancel_order',{order_id})).status,'CANCELLED')
 await client.close()
}finally{stop()}

