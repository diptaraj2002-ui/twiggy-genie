import {check,execute,diets,allergens} from './commerce.js'
const str={type:'string'},num={type:'number'},flag={type:'boolean'},int={type:'integer',minimum:0}
const list=items=>({type:'array',items})
const obj=(properties,required=[],additionalProperties=true)=>({type:'object',properties,required,additionalProperties})
const dish=obj({id:str,name:str,price:int,eta:int,veg_type:str,allergens:list(str),quantity:int},['id','name','price'])
const place=obj({id:str,name:str,rating:num,is_open:flag,dishes:list(dish)},['id','name'])
const cart={items:list(dish),total:int,over_budget:flag,high_value:flag}
const order={...cart,order_id:str,status:str,created:int}
export const filters={dish_only:flag,query:str,cuisine:str,restaurant_id:str,veg:flag,non_veg:flag,diet:{...str,enum:diets},exclude_allergens:list({...str,enum:allergens}),min_price:int,max_price:int,min_rating:num,max_eta:int,min_spice:int,max_spice:int}
function tool(name,description,input,required,output,keys){
 return {name,description,inputSchema:obj(input,required,false),outputSchema:obj(output,keys)}
}
export const tools=[
 tool('search_restaurants','Open restaurants with matching dishes in the profile city. Prices in INR, ETA in minutes, spice 0-5. Check the full cart budget before checkout.',filters,[],{restaurants:list(place)},['restaurants']),
 tool('get_menu','Read the profile-compatible menu by restaurant_id. Check is_open.',{restaurant_id:str},['restaurant_id'],{restaurant:place,dishes:list(dish)},['restaurant','dishes']),
 tool('add_to_cart','Add a dish. Default quantity 1. Mode set changes quantity (0 removes), replace replaces the entire cart.',{dish_id:str,quantity:{...int,maximum:50},mode:{...str,enum:['add','set','replace']}},['dish_id'],cart,['items','total']),
 tool('view_cart','Read the current cart and total.',{},[],cart,['items','total']),
 tool('preview_order','Show this exact cart and total to the user. Wait for explicit approval before place_order.',{},[],{...cart,confirmation_id:str,expires:int,requires_extra_confirmation:flag},['confirmation_id','items','total']),
 tool('place_order','Call only after explicit approval. If requires_confirmation is true, ask again and use the NEW confirmation_id only after a second yes.',{confirmation_id:str},['confirmation_id'],{...order,confirmation_id:str,requires_confirmation:flag,message:str},['total']),
 ...['track_order','cancel_order'].map(n=>tool(n,n==='track_order'?'Get current simulated order status.':'Cancel before preparation begins.',{order_id:str},['order_id'],order,['order_id','status']))
]
function validate(v,s){
 const valid=s.type==='integer'?Number.isSafeInteger(v):s.type==='array'?Array.isArray(v):s.type==='object'?v&&typeof v==='object'&&!Array.isArray(v):typeof v===s.type
 check(valid&&(!s.enum||s.enum.includes(v))&&!(v<s.minimum||v>s.maximum),'Invalid tool argument')
 if(s.type==='array')v.forEach(x=>validate(x,s.items))
 if(s.type==='object'){
  for(const k of s.required)check(Object.hasOwn(v,k),'Missing '+k)
  for(const [k,x] of Object.entries(v)){
   check(Object.hasOwn(s.properties,k),'Unexpected argument '+k)
   validate(x,s.properties[k])
  }
 }
}
export function call(state,name,args={}){
 const spec=tools.find(t=>t.name===name)
 check(spec,'Unknown tool')
 validate(args,spec.inputSchema)
 return execute(state,name,args)
}
export function rpc(s,{jsonrpc,id,method,params={}}){
 const failure=(code,message)=>({jsonrpc:'2.0',id:id??null,error:{code,message}})
 if(jsonrpc!=='2.0'||typeof method!=='string')return failure(-32600,'Invalid Request')
 if(id===undefined)return null
 let result
 switch(method){
 case 'initialize':result={protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(params.protocolVersion)?params.protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'twiggy-genie',version:'1.0.0'}};break
 case 'ping':result={};break
 case 'tools/list':result={tools};break
 case 'tools/call':
  try{
   const data=call(s,params.name,params.arguments)
   result={structuredContent:data,content:[{type:'text',text:JSON.stringify(data)}]}
  }catch(e){result={isError:true,content:[{type:'text',text:e.message}]}}
  break
 default:return failure(-32601,'Method not found')
 }
 return {jsonrpc:'2.0',id,result}
}

