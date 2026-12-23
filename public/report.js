const {summary:s,results}=await (await fetch('/results.json')).json()
for(const [name,value] of Object.entries({'Scenarios passed':s.passed+'/'+s.total,'Success':s.success+'%','Violations':s.violations,'Mean calls':s.meanCalls,'Mean latency':s.meanMs+' ms','API cost':'$'+s.costUSD})){
 const box=document.createElement('div');box.className='card'
 box.textContent=name
 const n=document.createElement('b');n.textContent=value;box.append(n)
 document.querySelector('#metrics').append(box)
}
for(const r of results){
 const tr=document.querySelector('tbody').insertRow()
 for(const v of [r.id,r.city,r.text,r.kind,r.calls,r.ms,r.pass?'Pass':r.failure])tr.insertCell().textContent=v
}
