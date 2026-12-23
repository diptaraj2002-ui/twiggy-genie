process.env.NO_LISTEN='1'
process.env.DB_PATH=':memory:'
delete process.env.GEMINI_API_KEY
const {server}=await import('../server.js')
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
export const base='http://127.0.0.1:'+server.address().port
export const stop=()=>server.close()
export async function request(path,body,token=''){
 const r=await fetch(base+path,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,Accept:'application/json, text/event-stream'}})
 const v=r.status===202?null:await r.json()
 if(!r.ok)throw Error(v.error)
 return v
}
export async function user(profile={}){
 const {token}=await request('/api/eval/token',profile)
 const api=(path,b)=>request('/api/'+path,b,token)
 return {token,api,chat:text=>api('chat',{text}),state:()=>api('state'),tool:async(name,args={})=>{
  const {result}=await request('/mcp',{jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args},id:1},token)
  if(result.isError)throw Error(result.content[0].text)
  return result.structuredContent
 }}
}


