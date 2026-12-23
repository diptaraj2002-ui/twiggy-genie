// Offline nearest-centroid intent model. No evaluation requests are loaded for training.
// Each topic has independent seed vocabulary. TF-IDF dampens words shared across topics.
const seeds={
 sweet:'sweet sweets dessert desserts sugary craving chocolate celebration mithai meetha meethi kuch meetha brownie ice cream sugar treat',
 healthy:'light lunch healthy clean nutritious low calories low calorie diet salad fresh protein workout fitness healthy halka halka phulka',
 spice:'hot spicy extra heat fiery chilli mirchi mirch masaledar teekha tikha chatpata zyada tadka',
 mild:'mild gentle bland soft less spice low spice kam mirch mild bland',
 value:'cheap affordable value inexpensive economical pocket friendly budget sasta sasti kam paise cheapest',
 quick:'quick fast soon rush hurry fastest speedy jaldi fatafat turant express asap',
 street:'street snacks snack roadside evening chaat nasta nashta munchies crunchy snacks'
}
const words=t=>t.toLowerCase().match(/[a-z]+/g)||[]
const docs=Object.entries(seeds).map(([name,text])=>[name,words(text)])
const idf=new Map()
for(const w of new Set(docs.flatMap(([,w])=>w)))idf.set(w,Math.log(1+docs.length/docs.filter(([,a])=>a.includes(w)).length))
function vector(tokens){
 const v=new Map()
 for(const w of tokens)if(idf.has(w))v.set(w,(v.get(w)||0)+idf.get(w))
 const norm=Math.hypot(...v.values())||1
 for(const [w,n] of v)v.set(w,n/norm)
 return v
}
const centers=docs.map(([name,tokens])=>[name,vector(tokens)])
export function predict(text){
 const v=vector(words(text))
 return centers.map(([name,c])=>({name,score:[...v].reduce((s,[k,n])=>s+n*(c.get(k)||0),0)})).sort((a,b)=>b.score-a.score)[0]
}

