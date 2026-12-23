import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {inflateRawSync} from 'node:zlib'
const files=['restaurants.json','dishes.json','intents.json']
if(process.argv[2] || !files.every(n=>existsSync('data/'+n))){
 const zip=process.argv[2]?readFileSync(process.argv[2]):Buffer.from(await (await fetch('https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip')).arrayBuffer())
 if(createHash('sha256').update(zip).digest('hex')!=='c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f') throw Error('Unexpected dataset version')
 mkdirSync('data',{recursive:true})
 const u=i=>zip.readUInt16LE(i),v=i=>zip.readUInt32LE(i)
 let pos=v(zip.length-6)
 while(v(pos)===0x02014b50){
  const n=zip.toString('utf8',pos+46,pos+46+u(pos+28)).split('/').pop()
  if(files.includes(n)){
   const i=v(pos+42), start=i+30+u(i+26)+u(i+28)
   const bytes=zip.subarray(start,start+v(pos+20))
   const data=u(pos+10)===8?inflateRawSync(bytes):bytes
   JSON.parse(data)
   writeFileSync('data/'+n,data)
  }
  pos+=46+u(pos+28)+u(pos+30)+u(pos+32)
 }
}

