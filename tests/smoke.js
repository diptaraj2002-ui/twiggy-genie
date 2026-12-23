import {base,stop,user} from './harness.js'
import assert from 'node:assert/strict'
try{
 for(const path of ['/','/app.js','/style.css','/bowl.svg','/evaluation','/report.js','/results.json']){
  const r=await fetch(base+path)
  assert.equal(r.status,200)
  assert.ok((await r.text()).length>50)
 }
 const report=await (await fetch(base+'/results.json')).json()
 assert.equal(report.results.length,40)
 assert.equal(report.summary.total,40)
 const a=await user({diet:'veg',city:'Bengaluru',allergens:['peanut'],budget:300})
 const p=await a.chat('order something spicy under 300 in 30 minutes')
 assert.equal(p.kind,'preview')
 assert.equal((await a.chat('yes')).kind,'ordered')
 console.log('Package check passed: assets, report, preview and checkout.')
}finally{stop()}

