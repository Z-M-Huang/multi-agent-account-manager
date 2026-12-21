import {publicKeys,signer,authenticate} from './signatures.mjs'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {appendFileSync,readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {repo,sha,hash,git,history,admit,allocate,startLine,promote,stableTag,versionOf,assets,
  packages,digest,filesIn,verifySet,inventory,clearance} from './policy.mjs'

const env=process.env
const {GITHUB_SHA:workflow,GITHUB_RUN_ID:run,GITHUB_RUN_ATTEMPT:attempt,PR,MERGE,MODE}=env
const root='https://github.com/'+repo+'/releases'
let selection=MODE==='stable' ? `candidate=${/^fork-v\d+\.\d+\.\d+-rc\.\d+$/.test(env.RC)?env.RC:'invalid'}` :
  MODE==='line' ? 'line selection' : `pr=${Number(PR)} merge=${sha.test(MERGE)?MERGE:'invalid'}`
function log(...args) {
  const level=['WARN','ERROR'].includes(args[0])?args.shift():'INFO'
  console.log(`release ${level} fork=${repo} ${selection} workflow=${workflow} run=${run} attempt=${attempt} phase=${MODE}`,...args)
}
const output=(k,v)=>appendFileSync(env.GITHUB_OUTPUT,k+'='+v+'\n')
const start=Date.now()
async function request(path,method='GET',body,binary=false) {
  const upload=Buffer.isBuffer(body)
  const url='https://'+(upload?'uploads':'api')+'.github.com/repos/'+repo+path
  log(method,path,'start deadline=120s headers,redirect,body omitted')
  const response=await fetch(url,{method,headers:{
    authorization:'Bearer '+env.GH_TOKEN,'X-GitHub-Api-Version':'2026-03-10',
    accept:binary?'application/octet-stream':'application/vnd.github+json',
    'content-type':upload?'application/octet-stream':'application/json'
  },body:upload?body:JSON.stringify(body),signal:AbortSignal.timeout(120000)})
  log(method,path,response.status,'ms='+ (Date.now()-start))
  assert(response.ok,'GitHub HTTP '+response.status+' '+path+' reconcile before retry')
  return binary?Buffer.from(await response.arrayBuffer()):response.json()
}
async function pages(path,key) {
  const result=[]
  for(let i=1;i<=100;i++){
    const data=await request(path+(path.includes('?')?'&':'?')+'per_page=100&page='+i)
    const entries=key?data[key]:data
    result.push(...entries)
    if(entries.length<100) return result
  }
  throw Error('pagination limit')
}
async function maintain() {
  for(const actor of new Set([env.GITHUB_ACTOR,env.GITHUB_TRIGGERING_ACTOR])) {
    const user=await request('/collaborators/'+encodeURIComponent(actor)+'/permission')
    log('actor',actor,user.role_name)
    assert(['maintain','admin'].includes(user.role_name),'maintainer required')
  }
}
const getAsset=a=>request('/releases/assets/'+a.id,'GET',undefined,true)
const metadata=a=>({filename:a.name,size:a.size,sha256:a.digest?.replace(/^sha256:/,'')})
async function readAsset(a) {
  const data=await getAsset(a)
  verifySet([{filename:a.name,size:data.length,sha256:digest(data)}],[metadata(a)])
  log(a.name,a.size,a.digest)
  return data
}
function checkReceipt(r,chain) {
  assert(r.repository===repo && r.verified===true && r.certificate===env.ANDROID_CERT_SHA256 && hash.test(r.certificate))
  assert(sha.test(r.source) && sha.test(r.workflow) && chain.indexOf(r.source)>0 && r.build===10000+chain.indexOf(r.source))
  assert(Number.isSafeInteger(r.pr) && r.pr>0 && /^\d+$/.test(r.run) && /^\d+$/.test(r.attempt))
  assert(r.tag.startsWith('fork-v'+versionOf(r.version)+'-rc.') && /-rc\.(0|[1-9]\d*)$/.test(r.tag))
  assert.equal(r.files.length,Object.keys(assets).length)
  for(const [platform,[name,id,status]] of Object.entries(assets)) {
    const file=r.files.find(f=>f.filename===name)
    assert(file?.platform===platform && file.id===id && file.signing===status && file.size>0 && hash.test(file.sha256),'receipt '+name)
  }
}
const pinPath='scripts/release/update-keys.json'
function keysFor(source) {
  const pins=git('show',workflow+':'+pinPath)
  assert(pins===git('show',source+':'+pinPath),'Update key mismatch between source and workflow')
  return publicKeys(pins)
}
async function signedAsset(release,name,role,key) {
  const unique=file=>{
    const matches=release.assets.filter(a=>a.name===file)
    assert(matches.length===1,'Expected one '+role+' '+file+'. Restore authenticated release metadata')
    return matches[0]
  }
  const bytes=await readAsset(unique(name))
  authenticate(key,bytes,await readAsset(unique(name+'.sig')),role,name)
  log('verified signature',role,name,release.tag_name)
  return bytes
}
async function catalog(chain,allowDraft) {
  const tags=new Map((await pages('/tags')).filter(x=>/^fork-(line-)?v/.test(x.name)).map(t=>[t.name,t.commit.sha]))
  const records=[]
  let draft
  for(const release of await pages('/releases')) {
    const tag=release.tag_name
    if(!tag.startsWith('fork-v')) continue
    if(release.draft) {
      assert(!draft && allowDraft(release),'conflicting draft '+tag)
      draft=release
      continue
    }
    const rc=release.prerelease
    assert(release.immutable && tags.has(tag),'mutable or missing tag '+tag)
    const keys=keysFor(workflow)
    const bytes=await signedAsset(release,'receipt.json','candidate',keys.candidate)
    const r=JSON.parse(bytes)
    checkReceipt(r,chain)
    assert(tags.get(tag)===r.source && tag===(rc?r.tag:stableTag(r)),'tag conflict '+tag)
    tags.delete(tag)
    const metadataNames=['receipt.json','receipt.json.sig']
    if(!rc) {
      const latest=JSON.parse(await signedAsset(release,'latest.json','stable',keys.stable))
      assert(latest.tag===tag && latest.candidate===r.tag && latest.receipt_sha256===digest(bytes),'Stable receipt mismatch')
      metadataNames.push('latest.json','latest.json.sig')
    }
    verifySet(release.assets.filter(a=>!metadataNames.includes(a.name)).map(metadata),r.files)
    const producer=await request('/actions/runs/'+r.run)
    assert(producer.path==='.github/workflows/release-rc.yml' && producer.head_sha===r.workflow &&
      producer.event==='workflow_dispatch' && producer.head_branch==='main','unexpected producer')
    const completed=producer.status==='completed' && producer.conclusion==='success'
    assert(completed || (String(r.run)===run && MODE==='admit'),'unverified producer '+r.run)
    records.push({...r,tag,release,completed,kind:rc?'rc':'stable',candidate:r.tag})
    log('verified',tag,r.source,r.build,r.pr,r.run,r.attempt)
  }
  for(const [tag,source] of tags) {
    assert(tag.startsWith('fork-line-v') && chain.includes(source),'orphan tag '+tag)
    records.push({kind:'line',source,version:versionOf(tag.slice('fork-line-v'.length)),tag})
  }
  return {records,draft}
}
async function gates(source) {
  const deadline=Date.now()+28*60000
  while(Date.now()<deadline) {
    const checks=await pages('/commits/'+source+'/check-runs?filter=latest','check_runs')
    const runs=await pages('/actions/workflows/codeql.yml/runs?event=push&head_sha='+source,'workflow_runs')
    const scan=runs.find(r=>r.head_branch==='main' && r.head_sha===source)
    const check=checks.find(c=>c.name==='CodeQL' && c.head_sha===source && c.app.slug==='github-code-scanning')
    log('codeql',source,scan?.id,scan?.conclusion,check?.id,check?.conclusion)
    if(scan?.status==='completed' && check?.status==='completed') {
      assert(scan.conclusion==='success' && check.conclusion==='success','CodeQL failed')
      const jobs=await pages('/actions/runs/'+scan.id+'/jobs','jobs')
      for(const lang of ['actions','javascript-typescript','rust'])
        assert(jobs.some(j=>j.name==='Analyze ('+lang+')' && j.conclusion==='success'),'missing CodeQL '+lang)
      return
    }
    await delay(20000)
  }
  throw Error('missing merged CodeQL result after 28 minutes')
}
function cleared(source) {
  assert.equal(env.ENABLED,'true','publishing disabled')
  return clearance(git('show',source+':docs/licensing/clearance.json')+'\n',env.CLEARANCE,inventory(undefined,source),env.ANDROID_CERT_SHA256)
}
async function writeRelease(candidate,stable,files,draft,notes,recheck) {
  const tag=stable?stableTag(candidate):candidate.tag
  const name=stable?'v'+candidate.version:tag
  if(draft) {
    assert.equal(draft.name,name,'draft title changed')
    assert(draft.tag_name===tag && draft.target_commitish===candidate.source && draft.prerelease===!stable,'draft conflict')
    assert.equal(draft.body,notes,'draft notes changed')
    assert(draft.assets.length>0,'missing original proof')
  }
  const expected=filesIn(files).sort((a,b)=>Number(b.filename==='receipt.json')-Number(a.filename==='receipt.json'))
  for(const f of expected) log('planned',tag,f.filename,f.size,f.sha256)
  const rel=draft??await request('/releases','POST',{tag_name:tag,target_commitish:candidate.source,name,
    draft:true,prerelease:!stable,body:notes,make_latest:'false'})
  log('draft',rel.id,tag,candidate.source)
  verifySet(rel.assets.map(metadata),expected,true)
  for(const f of expected) {
    const asset=rel.assets.find(a=>a.name===f.filename)??await request('/releases/'+rel.id+'/assets?name='+f.filename,'POST',readFileSync(files+'/'+f.filename))
    assert.equal(digest(await readAsset(asset)),f.sha256,'readback '+f.filename)
  }
  const observed=await request('/releases/'+rel.id)
  assert(observed.draft && observed.name===name && observed.tag_name===tag && observed.target_commitish===candidate.source)
  for(const a of observed.assets) log('observed',rel.id,tag,a.name,a.size,a.digest)
  verifySet(observed.assets.map(metadata),expected)
  await recheck(rel.id)
  const result=await request('/releases/'+rel.id,'PATCH',{draft:false,prerelease:!stable,make_latest:stable?'true':'false'})
  const final=await request('/releases/'+result.id)
  assert(final.name===name && final.immutable && !final.draft && final.prerelease===!stable,'reconcile immutable state')
  assert.equal((await request('/git/ref/tags/'+tag)).object.sha,candidate.source)
  verifySet(final.assets.map(metadata),expected)
  if(stable) assert.equal((await request('/releases/latest')).id,result.id,'reconcile Latest')
}
function changes(records,r,stable) {
  const prior=records.filter(x=>(stable?x.kind==='stable':x.kind==='rc') && x.build<r.build).sort((a,b)=>b.build-a.build)[0]
  return git('log','--first-parent','--format=- %h %s',(prior?.source??'905958de8cf912c2f9562014c703c93cf1cd481e')+'..'+r.source)
}
async function main() {
  assert(env.GITHUB_REPOSITORY===repo && env.GITHUB_REF==='refs/heads/main' && git('rev-parse','HEAD')===workflow)
  const tip=async()=>(await request('/git/ref/heads/main')).object.sha
  const chain=history(workflow)
  log('start',env.ENABLED,'deadline=30m')
  if(MODE==='line' || MODE==='stable') await maintain()
  if(MODE==='admit' || MODE==='publish') {
    assert(/^[1-9]\d*$/.test(PR) && sha.test(MERGE))
    const pr=await request('/pulls/'+PR)
    admit(pr,Number(PR),MERGE,chain)
    log('admitted',pr.merged,pr.base.ref,git('show','-s','--format=%P',MERGE))
    if(MODE==='admit') await gates(MERGE)
  }
  const production=env.ENABLED==='true'
  assert(production || MODE==='admit','publication disabled')
  if(production && MODE!=='stable') {
    cleared(MERGE || workflow)
    keysFor(MERGE || workflow)
  }
  const signCandidate=MODE==='publish' && signer(keysFor(MERGE).candidate,env.UPDATE_SIGNING_KEY,'candidate')
  const allowDraft=d=>MODE==='line'?false:MODE==='stable'?d.tag_name===env.RC.split('-rc.')[0]:d.target_commitish===MERGE && d.prerelease
  const {records,draft}=await catalog(chain,allowDraft)
  if(MODE==='line') {
    const tag=startLine(records,env.BASE,workflow)
    assert.equal(await tip(),workflow,'main moved')
    await request('/git/refs','POST',{ref:'refs/tags/'+tag,sha:workflow})
    return
  }
  if(MODE==='stable') {
    const selected=records.find(x=>x.kind==='rc' && x.tag===env.RC)
    if(selected) selection+=` pr=${selected.pr} merge=${selected.source} build=${selected.build} producer_run=${selected.run} producer_attempt=${selected.attempt}`
    log('promotion eligibility')
    const r=promote(records,env.RC)
    cleared(r.source)
    const signStable=signer(keysFor(r.source).stable,env.UPDATE_SIGNING_KEY,'stable')
    const tag=stableTag(r)
    const existing=records.find(x=>x.tag===tag)
    if(existing) {
      assert.equal((await request('/releases/latest')).id,existing.release.id)
      return log('already stable',tag)
    }
    for(const a of r.release.assets) writeFileSync('out/'+a.name,await readAsset(a))
    const notes='Promoted from '+root+'/tag/'+r.tag+'\n\n'+changes(records,r,true)
    const platforms=Object.fromEntries(r.files.filter(f=>Object.hasOwn(packages,f.platform)).map(f=>
      [f.platform,{...f,url:root+'/download/'+tag+'/'+f.filename}]))
    writeFileSync('out/latest.json',JSON.stringify({tag,receipt_sha256:digest(readFileSync('out/receipt.json')),candidate:r.tag,version:r.version,build:r.build,source:r.source,
      notes,pub_date:r.release.published_at,release_page_url:root+'/tag/'+tag,platforms}))
    writeFileSync('out/latest.json.sig',signStable(readFileSync('out/latest.json')))
    return writeRelease(r,true,'out',draft,notes,async id=>{
      const fresh=await catalog(chain,d=>d.id===id)
      assert.equal(promote(fresh.records,r.tag).source,r.source)
    })
  }
  const r=allocate(chain,MERGE,Number(PR),records)
  log('allocation',r.tag,r.version,r.build,r.boundary??'pinned')
  if(r.duplicate) log('WARN','duplicate',r.tag,'reuse original run',r.run)
  if(MODE==='admit') {
    if(draft) assert.equal(draft.tag_name,r.tag)
    for(const [k,v] of Object.entries({source:r.source,tag:r.tag,version:r.version,build:r.build,production:production&&!r.duplicate,duplicate:!!r.duplicate})) output(k,v)
    if(!production) log('WARN','verification only, no uploads')
    return
  }
  assert(MODE==='publish' && !r.duplicate && r.tag===env.TAG && r.build===Number(env.DIEHAO_BUILD))
  execFileSync('git',['archive','--format=tar.gz','--output=out/source.tar.gz',MERGE])
  const list=filesIn('out')
  assert.equal(list.length,9)
  writeFileSync('out/SHA256SUMS',list.map(f=>f.sha256+'  '+f.filename+'\n').join(''))
  const files=filesIn('out').map(f=>{
    const [platform,[,id,signing]]=Object.entries(assets).find(([,a])=>a[0]===f.filename)
    return {...f,platform,id,signing}
  })
  const receipt={...r,repository:repo,workflow,run,attempt,verified:true,certificate:env.ANDROID_CERT_SHA256,files}
  if(draft) {
    const original=JSON.parse(await readAsset(draft.assets.find(a=>a.name==='receipt.json')))
    checkReceipt(original,chain)
    assert.deepEqual({...original,attempt},receipt,'original producer and files required')
    receipt.attempt=original.attempt
  }
  checkReceipt(receipt,chain)
  writeFileSync('out/receipt.json',JSON.stringify(receipt))
  writeFileSync('out/receipt.json.sig',signCandidate(readFileSync('out/receipt.json')))
  const notes='Testing build\n\n'+changes(records,r,false)
  await writeRelease(r,false,'out',draft,notes,async id=>{
    const fresh=await catalog(chain,d=>d.id===id)
    assert.deepEqual(allocate(chain,MERGE,Number(PR),fresh.records),r)
  })
}
main().then(()=>log('success ms='+ (Date.now()-start))).catch(error=>{
  log('ERROR',error.name,error instanceof assert.AssertionError && !error.generatedMessage ? error.message.split('\n')[0].replace(/https?:\S+/g,'[omitted]') : 'invalid response or operation. Check previous stage', 'Reconcile before retry.','ms='+ (Date.now()-start))
  process.exitCode=1
})
