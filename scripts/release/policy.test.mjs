import {generateKeyPairSync} from 'node:crypto'
import {publicKeys,authenticate} from './signatures.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync,mkdirSync,copyFileSync,existsSync} from 'node:fs'
import {createServer} from 'node:http'
import {promisify} from 'node:util'
import {execFile,execFileSync,spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {resolve,dirname} from 'node:path'
import {register} from 'node:module'
import {repo,anchor,git,history,admit,allocate,apple,startLine,promote,clearance,signing,inventory,
  digest,packages,filesIn,verifySet,id,versionOf} from './policy.mjs'

function temp(t) {
  const path=mkdtempSync(resolve(tmpdir(),'diehao-'))
  t.after(()=>rmSync(path,{recursive:true}))
  return path
}
const read=p=>readFileSync(p,'utf8')
test('both first-use journeys link to existing guides, pictures, source and fork support',()=>{
  for(const lang of ['', '.zh-CN']) {
    const page='README'+lang+'.md'
    const home=read(page)
    assert(home.split('\n').length<=151)
    for(const term of ['ldjx7','2026','Z-M-Huang','Apache 2.0','LICENSE',repo+'/issues',repo+'/releases','docs/development/'+page,'![',lang?'新增账号':'Add account']) assert(home.includes(term),term)
    for(const file of [page,'README.en.md',...['accounts','computer-use','development','group-chat','installation','licensing','mcp','proxy','releases','sync'].map(k=>'docs/'+k+'/'+page)]) {
      const body=read(file)
      assert.doesNotMatch(body,/ldjx7\/multi-agent-account-manager\/(?:releases|issues)|wechat group|微信群|赞助|donate|t\.me\//i)
      for(const [,link] of body.matchAll(/\]\(([^)]+)\)/g)) {
        if(link.startsWith('https://')) continue
        assert(!link.startsWith('/') && existsSync(resolve(dirname(file),link.split('#')[0])),file+' '+link)
      }
    }
    assert.match(read('docs/development/'+page),/npm run tauri -- dev/)
  }
})
test('workflow parser, pinned actions, trust and permissions',async()=>{
  // The parser's ESM output omits Node's mandatory JSON import attribute.
  register('./schema-loader.mjs',import.meta.url)
  const {parseWorkflow,convertWorkflowTemplate}=await import('@actions/workflow-parser')
  const files={}
  for(const name of readdirSync('.github/workflows')) {
    const content=read('.github/workflows/'+name)
    const {context,value}=parseWorkflow({name,content},{info(){},error(){},verbose(){}})
    if(value) await convertWorkflowTemplate(context,value)
    assert.equal(context.errors.getErrors().length,0,name+' '+context.errors.getErrors().map(e=>e.message))
    assert(value)
    for(const [,action] of content.matchAll(/uses: (\S+)/g)) assert.match(action,/^(\.\/\.github\/workflows\/|[\w/-]+@[0-9a-f]{40}$)/)
    files[name]=content
  }
  for(const name of ['ci.yml','codeql.yml','build-installers.yml']) {
    assert.doesNotMatch(files[name],/contents: write|secrets\.|pull_request_target/)
    assert.match(files[name],/pull_request\.head\.sha/)
  }
  for(const name of ['ci.yml','build-installers.yml']) {
    const refs=[...files[name].matchAll(/^ +ref: (.+)$/gm)]
    assert(refs.length>0 && refs.every(m=>m[1]==='${{ github.sha }}'))
    assert.equal(files[name].split('run: bash scripts/release/select-source.sh').length-1,refs.length)
  }
  const rc=files['release-rc.yml']
  for(const [role,body] of [['candidate',rc],['stable',files['release.yml']]]) {
    assert(body.includes('environment: fork-'+role+'-signing'))
    assert(body.includes('UPDATE_SIGNING_KEY: ${{ secrets.'+role.toUpperCase()+'_ED25519_PRIVATE_KEY }}'))
    assert.equal(body.split('ED25519_PRIVATE_KEY').length,2)
  }
  assert.equal(rc.split('source: ${{ needs.admit.outputs.source }}').length-1,2)
  assert.doesNotMatch(rc.split('  dispatch:')[1].split('  admit:')[0],/checkout|secrets\.|cache:/)
  for(const name of ['release.yml','start-prerelease.yml','release-rc.yml']) {
    assert.match(files[name],/queue: max/)
    assert.doesNotMatch(files[name],/^\s+push:/m)
  }
  assert.equal(files['build-installers.yml'].match(/if: inputs.production && vars.FORK_RELEASES_ENABLED/g).length,5)
  const installers=files['build-installers.yml']
  const [manual,reusable]=installers.split('  workflow_call:')
  assert.match(manual,/workflow_dispatch:\n    inputs:\n      windows_version:/)
  assert.doesNotMatch(reusable.split('permissions:')[0],/windows_version/)
  const windows=installers.split('  windows:\n    name: Windows')[1].split('\n  macos:')[0]
  assert(windows.includes("VERSION: ${{ inputs.windows_version || inputs.version || '1.0.0' }}"))
  const upload=windows.split('      - name: Retain tested Windows installer')[1].split('      - id: upload')[0]
  assert(windows.indexOf('./scripts/release/windows.ps1')>=0 && windows.indexOf('./scripts/release/windows.ps1')<windows.indexOf(upload))
  assert(upload.includes(`if: github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && github.workflow_ref == '${repo}/.github/workflows/build-installers.yml@refs/heads/main' && inputs.windows_version != '' && !inputs.production`))
  assert.match(upload,/path: out\/account-manager-windows-x64-setup\.exe\n          if-no-files-found: error\n          retention-days: 1/)
  assert.match(files['codeql.yml'],/actions, javascript-typescript, rust/)
})
test('merge, squash, rebase and docs-only history including queue recovery',t=>{
  const dir=temp(t)
  const g=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim()
  g('init','-b','main')
  // Import a fixed graph so the disposable repository needs no configured author.
  const parents=[[],[1],[1],[2,3],[4],[5],[6],[7]]
  const stream=parents.map((ids,i)=>[
    'commit refs/heads/'+(i===2?'topic':'main'),
    'mark :'+(i+1),'committer Fixture <fixture@example.invalid> '+(1700000000+i)+' +0000',
    'data 1',String(i),...ids.map((x,j)=>(j?'merge :':'from :')+x),
    'M 100644 inline README.md','data 1',String(i),''
  ].join('\n')).join('\n')
  execFileSync('git',['fast-import','--quiet'],{cwd:dir,input:stream})
  const base=g('rev-parse','main~6')
  const side=g('rev-parse','topic')
  const merged=g('rev-parse','main~4')
  const squash=g('rev-parse','main~3')
  const direct=g('rev-parse','main~2')
  const rebased=g('rev-parse','main')
  const cwd=process.cwd()
  try {
    process.chdir(dir)
    const chain=history(rebased,base)
    assert.deepEqual(chain,[base,g('rev-parse','main~5'),merged,squash,direct,g('rev-parse','main~1'),rebased])
    assert.throws(()=>history(rebased,side))
    const pr={merged:true,number:1,merge_commit_sha:merged,base:{ref:'main',repo:{full_name:repo}}}
    admit(pr,1,merged,chain)
    for(const source of [direct,side,squash]) assert.throws(()=>admit(pr,1,source,chain))
    assert.throws(()=>admit({...pr,merged:false},1,merged,chain))
    const late=allocate(chain,rebased,3,[])
    const one=allocate(chain,merged,1,[])
    const two=allocate(chain,squash,2,[])
    assert.equal(one.tag,'fork-v1.0.0-rc.1')
    assert.equal(two.build,10003)
    assert.equal(late.tag,'fork-v1.0.0-rc.5')
    const records=[late,two,one].map(r=>({...r,kind:'rc',verified:true,completed:true}))
    assert(allocate(chain,squash,2,records).duplicate)
    assert.throws(()=>allocate(chain,squash,1,records))
    assert.equal(promote(records,late.tag).build,10006)
    assert.throws(()=>promote(records,one.tag))
    assert.throws(()=>promote(records,'fork-v1.0.0-rc.7'))
    const stable={...two,kind:'stable',tag:'fork-v1.0.0',candidate:two.tag}
    assert.equal(allocate(chain,rebased,3,[stable]).version,'1.0.1')
    assert.throws(()=>promote([records[2],stable],one.tag))
    assert.throws(()=>startLine(records,'1.0.0',rebased))
    assert.equal(startLine(records,'1.1.0',rebased),'fork-line-v1.1.0')
    const marker={source:direct,kind:'line',version:'1.1.0'}
    assert.throws(()=>promote([...records,marker],late.tag))
    assert.equal(allocate(chain,rebased,3,[marker]).tag,'fork-v1.1.0-rc.1')
    assert.equal(g('rev-parse','HEAD'),rebased)
  } finally {process.chdir(cwd)}
  g('restore','--source=HEAD','--staged','--worktree','README.md')
  const select=(event,sha,source,prHead)=>{
    const env={...process.env,GITHUB_EVENT_NAME:event,GITHUB_SHA:sha,GITHUB_REF:'refs/heads/main',
      PR_HEAD:prHead,ADMITTED_SOURCE:source,GITHUB_WORKFLOW_SHA:rebased,GITHUB_RUN_ID:'1',GITHUB_RUN_ATTEMPT:'1'}
    return spawnSync('bash',[resolve('scripts/release/select-source.sh')],{cwd:dir,env,encoding:'utf8'})
  }
  assert.notEqual(select('workflow_dispatch',rebased,side).status,0)
  assert.equal(g('rev-parse','HEAD'),rebased)
  assert.equal(select('workflow_dispatch',rebased,merged).status,0)
  assert.equal(g('rev-parse','HEAD'),merged)
  assert.notEqual(select('pull_request',merged,'',rebased).status,0)
  assert.equal(select('pull_request',merged,'',side).status,0)
  assert.equal(g('rev-parse','HEAD'),side)
})
const cert='a'.repeat(64)
function approval(actual) {
  const c={inventory:actual,certificate:cert,checked:'2026-01-01',evidence:{},packages:{}}
  for(const field of ['naming','installation','notices','transfer','immutable','protection','devices','combinedWork']) c.evidence[field]='https://example.invalid/fixture'
  for(const p of Object.keys(packages)) c.packages[p]={licenses:'fixture',dependencies:'fixture',assets:'fixture',source:'fixture',instructions:'fixture'}
  c.source=c.texts={url:'https://example.invalid/source',sha256:cert}
  return c
}
test('owner inventory, revision, evidence and signer are mandatory',()=>{
  const actual=inventory(anchor,anchor)
  const c=approval(actual)
  const raw=JSON.stringify(c)
  assert.deepEqual(clearance(raw,digest(raw),actual,cert),c)
  assert.throws(()=>clearance(raw,'',actual,cert))
  assert.throws(()=>clearance(raw,digest(raw),{},cert))
  for(const field of Object.keys(c.evidence)) {
    const invalid=JSON.stringify(c,(k,v)=>k===field?undefined:v)
    assert.throws(()=>clearance(invalid,digest(invalid),actual,cert))
  }
  const env={ANDROID_KEYSTORE_BASE64:'fixture',ANDROID_KEYSTORE_PASSWORD:'fixture',ANDROID_KEY_ALIAS:'fixture',ANDROID_KEY_PASSWORD:'fixture',ANDROID_CERT_SHA256:cert}
  signing(env)
  for(const k of Object.keys(env)) assert.throws(()=>signing({...env,[k]:''}))
})
test('partial draft only admits exact original bytes, retry and corrupt files',t=>{
  const dir=temp(t)
  writeFileSync(dir+'/original','first')
  execFileSync('git',['archive','--format=zip','--output='+dir+'/archive.zip',anchor,'LICENSE'])
  const plan=filesIn(dir)
  verifySet(plan,plan)
  verifySet(plan.slice(0,1),plan,true)
  assert.throws(()=>verifySet(plan.slice(0,1),plan))
  assert.throws(()=>verifySet([plan[0],plan[0]],plan))
  writeFileSync(dir+'/archive.zip','corrupt')
  const damaged=filesIn(dir)
  assert.throws(()=>verifySet(damaged,plan,true))
  assert.deepEqual(filesIn(dir),damaged)
})
for(const version of ['1.0.0','1.0.1','1.0.2','1.0.4']) test(`build stamps ${version} and stale Android project rejection`,t=>{
  assert.equal(apple(10001),'1.0.1')
  assert.throws(()=>apple(100000000))
  assert.throws(()=>versionOf('v1.0.0'))
  const dir=temp(t)
  const copy=path=>{
    mkdirSync(dirname(dir+'/'+path),{recursive:true})
    copyFileSync(path,dir+'/'+path)
  }
  for(const path of ['package.json','package-lock.json','src-tauri/Cargo.toml','src-tauri/Cargo.lock','src-tauri/tauri.conf.json','src-tauri/tauri.windows.conf.json','src-tauri/tauri.desktop.conf.json','scripts/sync-android-resources.mjs','LICENSE',...readdirSync('docs/licensing').map(x=>'docs/licensing/'+x)]) copy(path)
  const env={...process.env,VERSION:version,DIEHAO_BUILD:'10001',PRODUCTION:'false'}
  execFileSync(process.execPath,[resolve('scripts/release/stamp.mjs')],{cwd:dir,env})
  const cfg=JSON.parse(read(dir+'/src-tauri/tauri.conf.json'))
  assert.equal(cfg.version,version)
  assert.equal(JSON.parse(read(dir+'/package.json')).version,cfg.version)
  assert.equal(JSON.parse(read(dir+'/package-lock.json')).packages[''].version,cfg.version)
  for(const file of ['Cargo.toml','Cargo.lock']) {
    assert(read(dir+'/src-tauri/'+file).replaceAll('\r\n','\n').includes(`name = "multi-agent-account-manager"\nversion = "${version}"`))
  }
  assert.equal(cfg.identifier,id)
  assert.equal(cfg.productName,'Diehao')
  assert.equal(cfg.mainBinaryName,'diehao')
  const windows={...cfg,...JSON.parse(read(dir+'/src-tauri/tauri.windows.conf.json'))}
  assert.equal(windows.mainBinaryName,'multi-agent-account-manager')
  assert.equal(windows.identifier,'com.ldjx.accountmanager')
  assert.equal(windows.identifier,packages.windows[1])
  for(const platform of ['macos','dmg','ios']) assert.equal(cfg.identifier,packages[platform][1])
  assert.equal(cfg.bundle.android.versionCode,10001)
  assert.equal(cfg.bundle.iOS.bundleVersion,'1.0.1')
  assert.equal(cfg.identifier.replaceAll('-','_'),packages.android[1])
  assert.match(read(dir+'/src-tauri/Cargo.lock'),/Z-M-Huang/)
  const app=dir+'/src-tauri/gen/android/app'
  mkdirSync(app,{recursive:true})
  writeFileSync(app+'/build.gradle.kts','applicationId = "com.ldjx.accountmanager"')
  const attempt=spawnSync(process.execPath,['scripts/sync-android-resources.mjs'],{cwd:dir,encoding:'utf8'})
  assert.notEqual(attempt.status,0)
  assert.match(attempt.stderr,/Stale Android/)
  writeFileSync(app+'/build.gradle.kts',`applicationId = "${packages.android[1]}"`)
  mkdirSync(dir+'/src-tauri/icons/android',{recursive:true})
  const values=app+'/src/main/res/values'
  mkdirSync(values,{recursive:true})
  writeFileSync(values+'/strings.xml','<resources><string name="app_name">old</string><string name="main_activity_title">old</string></resources>')
  execFileSync(process.execPath,['scripts/sync-android-resources.mjs'],{cwd:dir})
  for(const [suffix,label] of [['','Diehao'],['-zh','叠号']]) {
    const xml=read(values+suffix+'/strings.xml')
    for(const key of ['app_name','main_activity_title']) assert(xml.includes(`<string name="${key}">"${label}"</string>`))
  }
})

test('real admission, release and promotion over loopback with disposable history',async t=>{
  const dir=temp(t)
  const cwd=dir+'/repo'
  const tool=name=>resolve('scripts/release/'+name+'.mjs')
  execFileSync('git',['clone','-q','--no-checkout','--shared',process.cwd(),cwd])
  const g=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
  const commit=(parent,entries,clear=false)=>{
    const data=['commit refs/heads/fixture','committer Fixture <fixture@example.invalid> 1700000001 +0000',
      'data 4','test','from '+parent,...(clear?['deleteall']:[])]
    for(const [file,body] of Object.entries(entries)) data.push('M 100644 inline '+file,'data '+Buffer.byteLength(body),body)
    execFileSync('git',['fast-import','--quiet'],{cwd,input:data.join('\n')+'\n\n'})
    g('symbolic-ref','HEAD','refs/heads/fixture')
    return g('rev-parse','HEAD')
  }
  const inspect=()=>JSON.parse(execFileSync(process.execPath,[tool('prepare'),'inventory'],{cwd}))
  const paths=['src-tauri/plugins/account-session/android/build.gradle.kts','src-tauri/mobile-sing-box/build.sh',
    'src-tauri/mobile-sing-box/fixture.go','browser-extension/fixture.js']
  const pins={},secrets={}
  for(const role of ['candidate','stable']) {
    const pair=generateKeyPairSync('ed25519')
    pins[role]=pair.publicKey.export({format:'jwk'}).x
    secrets[role]=pair.privateKey.export({format:'pem',type:'pkcs8'})
  }
  const keys=publicKeys(JSON.stringify(pins))
  assert.throws(()=>publicKeys('{"candidate":"","stable":""}'))
  assert.throws(()=>publicKeys(JSON.stringify({...pins,stable:pins.candidate})))
  let head=commit(anchor,{'scripts/release/update-keys.json':JSON.stringify(pins),
    ...Object.fromEntries(paths.map(p=>[p,'// Modified by Z-M-Huang']))},true)
  let inv=inspect()
  for(const path of paths) {
    const previous=JSON.stringify(approval(inv))
    head=commit(head,{[path]:'// Modified by Z-M-Huang for a second time'})
    const changed=inspect()
    assert.deepEqual(inv.files,changed.files)
    assert.notEqual(changed.revision,inv.revision,path)
    assert.throws(()=>clearance(previous,digest(previous),changed,cert),/out of date/)
    inv=changed
  }
  const raw=JSON.stringify(approval(inv))+'\n'
  const source=commit(head,{'docs/licensing/clearance.json':raw})
  const marker='excluded-request-marker'
  const tag='fork-v1.0.0-rc.5'
  const pr={number:7,merged:false,merge_commit_sha:source,body:marker,base:{repo:{full_name:repo},ref:'main'}}
  const releases=[], tags=[], blobs=new Map(), writes=[]
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost')
    const path=url.pathname.slice(('/repos/'+repo).length)
    const send=obj=>{
      res.setHeader('X-Content-Type-Options','nosniff')
      if(Buffer.isBuffer(obj)) {
        res.setHeader('Content-Type','application/octet-stream')
        res.end(obj)
      } else {
        res.setHeader('Content-Type','application/json')
        res.end(JSON.stringify(obj))
      }
    }
    const parts=[]
    for await (const chunk of req) parts.push(chunk)
    const bytes=Buffer.concat(parts)
    if(req.method!=='GET') writes.push([req.method,path])
    if(path==='/pulls/7') return send(pr)
    if(path.endsWith('/check-runs')) return send({check_runs:[{name:'CodeQL',id:1,head_sha:source,app:{slug:'github-code-scanning'},status:'completed',conclusion:'success'}]})
    if(path.endsWith('/codeql.yml/runs')) return send({workflow_runs:[{id:2,head_sha:source,head_branch:'main',status:'completed',conclusion:'success'}]})
    if(path.endsWith('/jobs')) return send({jobs:['actions','javascript-typescript','rust'].map(l=>({name:'Analyze ('+l+')',conclusion:'success'}))})
    if(path.endsWith('/permission')) return send({role_name:'maintain'})
    if(path==='/actions/runs/42') return send({path:'.github/workflows/release-rc.yml',head_sha:source,head_branch:'main',event:'workflow_dispatch',status:'completed',conclusion:'success'})
    if(path==='/tags') return send(tags)
    if(path.startsWith('/git/ref/tags/')) return send({object:{sha:source}})
    if(path==='/releases/latest') return send(releases.at(-1))
    if(path==='/releases') {
      if(req.method==='GET') return send(releases)
      releases.push({...JSON.parse(bytes),assets:[],id:releases.length+1})
      return send(releases.at(-1))
    }
    if(path.startsWith('/releases/assets/')) return send(blobs.get(Number(path.split('/').pop())))
    const release=releases[Number(path.split('/')[2])-1]
    if(!release) { res.statusCode=404; return send({message:marker}) }
    if(path.endsWith('/assets')) {
      const asset={id:blobs.size+1,name:url.searchParams.get('name'),size:bytes.length,digest:'sha256:'+digest(bytes)}
      blobs.set(asset.id,bytes)
      release.assets.push(asset)
      return send(asset)
    }
    if(req.method==='PATCH') {
      Object.assign(release,JSON.parse(bytes),{immutable:true,published_at:'2026-01-01T00:00:00Z'})
      tags.push({name:release.tag_name,commit:{sha:release.target_commitish}})
    }
    send(release)
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  // Redirect only this child process's transport. No configurable endpoint in the publisher.
  const transport=dir+'/transport.mjs'
  writeFileSync(transport,`
    const original=globalThis.fetch
    globalThis.fetch=(input,options)=>{
      const url=new URL(input)
      return original('http://127.0.0.1:${server.address().port}'+url.pathname+url.search,options)
    }`)
  const out=cwd+'/out'
  const call=async(mode,extra={},reject=false)=>{
    const before=writes.length
    const env={PATH:process.env.PATH,GH_TOKEN:marker,MODE:mode,GITHUB_RUN_ID:'42',GITHUB_RUN_ATTEMPT:'1',
      GITHUB_OUTPUT:dir+'/output',GITHUB_ACTOR:'owner',GITHUB_TRIGGERING_ACTOR:'owner',GITHUB_REPOSITORY:repo,
      GITHUB_REF:'refs/heads/main',GITHUB_SHA:source,ENABLED:'true',ANDROID_CERT_SHA256:cert,CLEARANCE:digest(raw),
      UPDATE_SIGNING_KEY:mode==='stable'?secrets.stable:mode==='publish'?secrets.candidate:'',
      ...(mode==='stable'?{RC:tag}:{MERGE:source,PR:'7',TAG:tag,DIEHAO_BUILD:'10006'}),...extra}
    const result=await promisify(execFile)(process.execPath,['--import',transport,tool('github')],{env,cwd,timeout:30000}).catch(e=>e)
    const logs=result.stdout+result.stderr
    assert(!logs.includes(marker))
    for(const pem of Object.values(secrets)) assert(!logs.includes(pem.split('\n')[1]))
    assert.equal(result instanceof Error,reject,logs)
    if(reject || mode==='admit') assert.equal(writes.length,before)
    for(const part of ['release INFO','workflow='+source,'run=42 attempt=1','phase='+mode,'ms=']) assert(logs.includes(part),part)
    if(reject) assert.match(logs,/release ERROR .*Reconcile before retry/)
    return logs
  }
  const refused=await call('admit',{},true)
  assert.match(refused,/GET \/pulls\/7 200/)
  assert.match(refused,/expected pr=7 merged=true actual pr=7 merged=false. Select a merged PR/)
  pr.merged=true
  pr.merge_commit_sha=head
  assert((await call('admit',{},true)).includes('expected merge='+source+' actual='+head))
  pr.merge_commit_sha=source
  assert.match(await call('admit',{ENABLED:'false'}),/release WARN .*verification only/)
  assert(read(dir+'/output').includes('source='+source+'\n'))
  await call('publish',{CLEARANCE:''},true)
  mkdirSync(out)
  for(const name of [...Object.values(packages).map(([n])=>n),'notices.zip','corresponding-source.zip'])
    writeFileSync(out+'/'+name,Buffer.from(name))
  for(const key of ['',marker,secrets.stable]) await call('publish',{UPDATE_SIGNING_KEY:key},true)
  const published=await call('publish')
  assert.match(published,/planned .*SHA256SUMS/)
  assert.match(published,/observed .*SHA256SUMS/)
  const candidate=releases[0]
  assert.equal(candidate.tag_name,tag)
  assert.equal(candidate.prerelease,true)
  assert.equal(candidate.make_latest,'false')
  const content=(r,name)=>blobs.get(r.assets.find(a=>a.name===name).id)
  authenticate(keys.candidate,content(candidate,'receipt.json'),content(candidate,'receipt.json.sig'),'candidate','receipt.json')
  const sums=content(candidate,'SHA256SUMS').toString().trim().split('\n')
  assert.equal(sums.length,9)
  for(const line of sums) {
    const [sum,name]=line.split('  ')
    assert.equal(sum,digest(content(candidate,name)))
    assert.deepEqual(content(candidate,name),readFileSync(out+'/'+name))
  }
  assert.match(await call('admit'),/release WARN .*duplicate/)
  await call('stable',{RC:'fork-v1.0.0-rc.4'},true)
  rmSync(out,{recursive:true})
  mkdirSync(out)
  for(const key of ['',marker,secrets.candidate]) await call('stable',{UPDATE_SIGNING_KEY:key},true)
  const sig=candidate.assets.splice(candidate.assets.findIndex(a=>a.name==='receipt.json.sig'),1)[0]
  assert.match(await call('stable',{},true),/Expected one candidate receipt.json.sig/)
  candidate.assets.push(sig)
  const receipt=candidate.assets.find(a=>a.name==='receipt.json')
  const originalReceipt=blobs.get(receipt.id)
  const changed=Buffer.concat([originalReceipt,Buffer.from(' ')])
  for(const bytes of [changed,originalReceipt]) {
    blobs.set(receipt.id,bytes)
    receipt.size=bytes.length
    receipt.digest='sha256:'+digest(bytes)
    if(bytes===changed) assert.match(await call('stable',{},true),/Invalid candidate signature for receipt.json/)
  }
  const apk=candidate.assets.find(a=>a.name.endsWith('.apk'))
  const original=blobs.get(apk.id)
  blobs.set(apk.id,Buffer.from('damaged'))
  assert.match(await call('stable',{},true),/actual_digest=.*Verify original bytes/)
  blobs.set(apk.id,original)
  const stable=await call('stable')
  assert(stable.includes('candidate='+tag+' pr=7 merge='+source+' build=10006 producer_run=42'))
  for(const a of candidate.assets) assert.deepEqual(content(releases[1],a.name),content(candidate,a.name))
  assert.equal(releases[1].name,'v1.0.0')
  assert.equal(releases[1].tag_name,'fork-v1.0.0')
  assert.equal(releases[1].prerelease,false)
  assert.equal(releases[1].make_latest,'true')
  const latest=content(releases[1],'latest.json')
  authenticate(keys.stable,latest,content(releases[1],'latest.json.sig'),'stable','latest.json')
  assert.equal(JSON.parse(latest).candidate,tag)
  assert.equal(JSON.parse(latest).receipt_sha256,digest(originalReceipt))
  const before=writes.length
  await call('stable')
  assert.equal(writes.length,before)
})
