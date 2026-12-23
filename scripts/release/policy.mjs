import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync, statSync} from 'node:fs'
import semver from 'semver'

export const repo = 'Z-M-Huang/multi-agent-account-manager'
export const anchor = '905958de8cf912c2f9562014c703c93cf1cd481e'
export const upstream = '7916c57466828f92646f5277b9dadc68bb9840b8' // v0.9.12
const firstVersion = '1.0.0'
export const id = 'io.github.z-m-huang.diehao'
export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const git = (...args) => execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024}).trimEnd()
export const sha = /^[a-f0-9]{40}$/
export const hash = /^[a-f0-9]{64}$/
export const packages = {
  windows:['account-manager-windows-x64-setup.exe','com.ldjx.accountmanager','unsigned'],
  macos:['account-manager-macos-universal.app.tar.gz',id,'adhoc'],
  dmg:['account-manager-macos-universal.dmg',id,'unsigned'],
  ios:['account-manager-ios-unsigned.ipa',id,'self-sign'],
  android:['account-manager-android-universal-release.apk',id.replaceAll('-','_'),'production'],
  extension:['account-manager-browser-extension.zip','browser-extension','unsigned']
}
export const assets = {...packages,...Object.fromEntries(
  ['source.tar.gz','notices.zip','corresponding-source.zip','SHA256SUMS'].map(name=>[name,[name,'source','unsigned']]))}

export function versionOf(version) {
  assert.equal(semver.valid(version),version,'canonical version required')
  assert.match(version,/^\d+\.\d+\.\d+$/)
  assert(version.split('.').every(n=>Number(n)<=65535),'Windows version limit')
  return version
}
export function apple(build) {
  assert(Number.isSafeInteger(build) && build>=10001 && build<=99999999,'build limit')
  return [Math.floor(build/10000),Math.floor(build/100)%100,build%100].join('.')
}
export function history(tip,base=anchor) {
  assert(sha.test(tip) && sha.test(base))
  const chain=git('rev-list','--first-parent',tip).split('\n').reverse()
  const index=chain.indexOf(base)
  assert(index>=0,'missing first-parent anchor')
  return chain.slice(index)
}
export function admit(pr,number,source,chain) {
  assert(pr.merged===true && pr.number===number && Number.isSafeInteger(number) && number>0,
    `expected pr=${number} merged=true actual pr=${Number(pr.number)} merged=${pr.merged===true}. Select a merged PR`)
  assert(pr.base.repo.full_name===repo && pr.base.ref==='main',`expected destination=${repo}/main actual=foreign. Check fork PR`)
  assert(pr.merge_commit_sha===source && sha.test(source) && chain.indexOf(source)>0,`expected merge=${source} actual=${sha.test(pr.merge_commit_sha)?pr.merge_commit_sha:'invalid'} position=${chain.indexOf(source)}. Verify first-parent history`)
}
export function lineAt(chain,source,records) {
  const position=chain.indexOf(source)
  assert(position>0,'unknown merge')
  let version=firstVersion, boundary=0
  for(const r of records) {
    const i=chain.indexOf(r.source)
    assert(i>=0,'foreign tag')
    if(i>=position || r.kind==='rc') continue
    const next=r.kind==='line'?r.version:semver.inc(r.version,'patch')
    if(i>boundary || (i===boundary && semver.gt(next,version))) {
      boundary=i
      version=next
    }
  }
  const build=10000+position
  apple(build)
  versionOf(version)
  return {version,build,source,boundary:chain[boundary],tag:`fork-v${version}-rc.${position-boundary-1}`}
}
export function allocate(chain,source,pr,records) {
  const matches=records.filter(r=>r.kind==='rc' && (r.source===source || r.pr===pr))
  if(!matches.length) return {...lineAt(chain,source,records),pr}
  const [r]=matches
  assert(matches.length===1 && r.source===source && r.pr===pr && r.build===10000+chain.indexOf(source),`conflicting candidate expected pr=${pr} source=${source} actual pr=${r.pr} source=${r.source} matches=${matches.length}. Reconcile existing RC`)
  return {...r,duplicate:true}
}
export function startLine(records,version,tip) {
  versionOf(version)
  assert(semver.gt(version,firstVersion) && records.every(r=>semver.gt(version,r.version) && !(r.kind==='line' && r.source===tip)),'higher unused line required')
  return 'fork-line-v'+version
}
export function promote(records,tag) {
  const rc=records.find(r=>r.kind==='rc' && r.tag===tag)
  assert(rc?.verified && rc.completed,'missing successful producer')
  for(const r of records) {
    assert(!semver.gt(r.version,rc.version),'retired line')
    if(r.kind==='rc' && r.version===rc.version) assert(r.build<=rc.build,`newer candidate=${r.tag} build=${r.build} selected=${tag} build=${rc.build}. Select newest verified candidate`)
    if(r.kind==='stable' && r.tag!==stableTag(rc)) assert(r.build<rc.build && semver.lt(r.version,rc.version),'stable downgrade')
    if(r.tag===stableTag(rc)) assert(r.source===rc.source && r.candidate===tag,'conflicting stable')
  }
  return rc
}
export const stableTag=r=>'fork-v'+r.version
export function inventory(base=upstream,tip='HEAD') {
  // Squash merges omit the upstream parent. Fetch just the pinned comparison
  // commit when absent, without importing tags or moving any checkout refs.
  if(base===upstream && spawnSync('git',['cat-file','-e',base+'^{commit}'],{stdio:'ignore'}).status!==0) {
    git('fetch','--no-tags','--no-write-fetch-head','--no-recurse-submodules',
      'https://github.com/ldjx7/multi-agent-account-manager.git',base)
    assert.equal(git('rev-parse','--verify',base+'^{commit}'),base)
  }
  const changes=git('diff','--no-renames','--name-status',base,tip).split('\n').filter(Boolean)
  const files={}
  for(const row of changes) {
    const [status,path]=row.split('\t')
    if(path==='docs/licensing/clearance.json') continue
    assert(path && /^[AMD]$/.test(status),'unsupported inventory entry')
    if(status==='M') {
      const text=git('show',tip+':'+path)
      const notice=path.endsWith('.json')?JSON.parse(text).description??JSON.parse(text).bundle?.longDescription:
        path.endsWith('.md')?text:text.split('\n').slice(0,3).join('\n')
      assert(/Z-M-Huang/.test(notice),'missing change notice '+path)
    }
    files[path]=status
  }
  const covered=git('ls-tree','-r',tip).split('\n').filter(line=>
    !line.endsWith('\tdocs/licensing/clearance.json') && /	(?:\.github\/|scripts\/|browser-extension\/|src-tauri\/mobile-sing-box\/|docs\/licensing\/|LICENSE|.*(?:\.lock|\.toml|\.json|go\.mod|go\.sum|\.nsi|\.gradle(?:\.kts)?|\.plist|\.swift|\.kt|\.xml|\.rs|\.png|\.ico|\.icns)$)/.test(line))
  return {base,files,revision:digest(covered.join('\n'))}
}
export function clearance(raw,expected,actual,certificate) {
  assert(hash.test(expected) && digest(raw)===expected,'FORK_CLEARANCE_SHA256 mismatch')
  const c=JSON.parse(raw)
  assert.deepEqual(c.inventory,actual,'clearance out of date')
  assert(hash.test(certificate) && certificate===c.certificate,'ANDROID_CERT_SHA256 mismatch')
  for(const key of ['naming','installation','notices','transfer','immutable','protection','devices','combinedWork']) {
    assert.match(c.evidence[key],/^https:\/\/[^/\s]+\/\S+$/,'missing evidence '+key)
  }
  assert.match(c.checked,/^\d{4}-\d\d-\d\d$/)
  for(const key of Object.keys(packages)) {
    const entry=c.packages[key]
    for(const field of ['licenses','dependencies','assets','source','instructions']) assert(entry[field]?.trim(),key+' '+field)
  }
  for(const key of ['texts','source']) {
    assert.match(c[key].url,/^https:\/\/[^/?#@\s]+\/[^?#\s]+$/)
    assert.match(c[key].sha256,hash)
  }
  return c
}
export function signing(env) {
  for(const name of ['ANDROID_KEYSTORE_BASE64','ANDROID_KEYSTORE_PASSWORD','ANDROID_KEY_ALIAS','ANDROID_KEY_PASSWORD'])
    assert(env[name]?.trim(),'missing '+name)
  assert.match(env.ANDROID_CERT_SHA256,hash)
}
export function filesIn(dir) {
  return readdirSync(dir).sort().map(filename=>{
    const path=dir+'/'+filename
    const size=statSync(path).size
    assert(size>0,'empty '+filename)
    return {filename,size,sha256:digest(readFileSync(path))}
  })
}
export function verifySet(actual,expected,partial=false) {
  assert.equal(new Set(actual.map(f=>f.filename)).size,actual.length,'duplicate asset')
  if(!partial) assert.equal(actual.length,expected.length,'incomplete asset set')
  for(const f of actual) {
    const e=expected.find(x=>x.filename===f.filename)
    assert(e && e.size===f.size && e.size>0 && hash.test(f.sha256) && e.sha256===f.sha256,`asset=${e?.filename??'unexpected'} expected_size=${e?.size} actual_size=${f.size} expected_digest=${e?.sha256} actual_digest=${hash.test(f.sha256)?f.sha256:'invalid'}. Verify original bytes`)
  }
}
