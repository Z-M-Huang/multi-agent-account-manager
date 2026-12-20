import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {inventory,clearance,digest,signing} from './policy.mjs'

const env=process.env
if(process.argv[2]==='inventory') {
  console.log(JSON.stringify(inventory(),null,2))
} else if(process.argv[2]==='keys') {
  signing(env)
  console.log('release signing inputs present')
} else if(env.PRODUCTION==='true') {
  const data=clearance(readFileSync('docs/licensing/clearance.json'),env.CLEARANCE,inventory(),env.ANDROID_CERT_SHA256)
  mkdirSync('reviewed')
  for(const kind of process.argv[2]==='extension'?['texts','source']:['texts']) {
    const item=data[kind]
    const path='reviewed/'+kind+'.zip'
    console.log('release clearance',kind,item.sha256,'deadline=180s')
    execFileSync('curl',['--proto','=https','--proto-redir','=https','-fsSL','--max-time','180',item.url,'-o',path],{stdio:'ignore'})
    assert.equal(digest(readFileSync(path)),item.sha256)
    execFileSync('unzip',['-tq',path])
    if(kind==='texts') {
      const names=execFileSync('unzip',['-Z1',path],{encoding:'utf8'}).trim().split('\n')
      assert(names.every(n=>n.startsWith('legal/') && !n.includes('..') && !n.includes('\\')))
      assert(names.some(n=>n.endsWith('.txt')))
      execFileSync('unzip',['-q',path,'-d','reviewed'])
    } else writeFileSync('out/corresponding-source.zip',readFileSync(path))
  }
}
