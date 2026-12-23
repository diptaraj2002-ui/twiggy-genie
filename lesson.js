import {existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {spawn} from 'node:child_process'
import {base,stop} from './tests/harness.js'

// Use the bundled Python if available, or fall back to the system Python.
const bundled = resolve(dirname(process.execPath),'../../python/python.exe')
const python = existsSync(bundled) ? bundled : process.platform==='win32' ? 'py' : 'python3'
const child = spawn(python,['walkthrough.py',base],{stdio:'inherit'})
child.on('error',()=>console.error('Python 3 is needed for the optional walkthrough.'))
child.on('close',code=>{process.exitCode=code===0?0:1;stop()})
