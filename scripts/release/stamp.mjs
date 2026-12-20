import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,cpSync,existsSync} from 'node:fs'
import {parse} from 'smol-toml'
import {apple,versionOf,id} from './policy.mjs'

const version=versionOf(process.env.VERSION)
const build=Number(process.env.DIEHAO_BUILD)
const bundleVersion=apple(build)
const text=path=>readFileSync(path,'utf8')
for(const path of ['package.json','package-lock.json','src-tauri/tauri.conf.json']) {
  const obj=JSON.parse(text(path))
  obj.version=version
  if(obj.packages) obj.packages[''].version=version
  if(obj.bundle) {
    assert.equal(obj.identifier,id)
    obj.bundle.android.versionCode=build
    obj.bundle.iOS.bundleVersion=bundleVersion
    obj.bundle.macOS.bundleVersion=bundleVersion
  }
  writeFileSync(path,JSON.stringify(obj,null,2)+'\n')
}
for(const path of ['src-tauri/Cargo.toml','src-tauri/Cargo.lock']) {
  const original=text(path)
  const obj=parse(original)
  const roots=[].concat(obj.package).filter(p=>p.name==='multi-agent-account-manager')
  assert.equal(roots.length,1)
  roots[0].version=version
  const changed=original.replace(/(\bname = "multi-agent-account-manager"\r?\nversion = ")[^"]+(")/,(_,a,b)=>a+version+b)
  assert.deepEqual(parse(changed),obj)
  writeFileSync(path,changed)
}
const dest='src-tauri/legal'
mkdirSync(dest)
copyFileSync('LICENSE',dest+'/LICENSE')
for(const name of ['GPL-3.0.txt','sing-box-LICENSE.txt','README.md','README.zh-CN.md'])
  copyFileSync('docs/licensing/'+name,dest+'/'+name)
if(process.env.PRODUCTION==='true') {
  assert(existsSync('reviewed/legal'))
  cpSync('reviewed/legal',dest+'/third-party',{recursive:true})
}
const path='src-tauri/tauri.desktop.conf.json'
const desktop=JSON.parse(text(path))
desktop.bundle.resources={'legal/':'legal/'}
writeFileSync(path,JSON.stringify(desktop))
console.log('release stamp',version,build,bundleVersion,id)
