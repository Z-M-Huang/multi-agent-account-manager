import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {loadConfigFromFile} from 'vite'

test('fork bundle excludes sponsor and thanks content while retaining community and welfare',()=>{
  const files=readdirSync('dist',{recursive:true})
  assert(files.includes('community-qr.jpg'))
  assert(!files.some(path=>/sponsor|thanks/i.test(path)))
  const bundle=files.filter(path=>/\.(js|html)$/.test(path)).map(path=>readFileSync('dist/'+path,'utf8')).join('\n')
  for(const required of ['check_for_updates','download_and_install_update','get_current_lottery','bind_account_email'])
    assert(bundle.includes(required),required)
  assert.doesNotMatch(bundle,/get_sponsors|get_special_thanks|sponsor-btn|topbar-thanks-btn|sponsor-(alipay|wechat|binance)|sp\.imp\.|sponsors?\.(open|proxy_pool_open)|ldjx7\/multi-agent-account-manager\/releases/)
  assert.doesNotMatch(readFileSync('src-tauri/capabilities/manager.json','utf8'),/allow-get-(sponsors|special-thanks)/)
  assert(!existsSync('.github/workflows/sync-sponsors-readme.yml'))
})

// Run the application's actual handlers without booting the webview. Record IPC
// at the Tauri boundary. Native tests verify the signed offers and downloads.
const source=ts.createSourceFile('main.ts',readFileSync('src/main.ts','utf8'),ts.ScriptTarget.Latest)
function handlers(names,state) {
  const code=source.statements.filter(s=>ts.isFunctionDeclaration(s)&&names.includes(s.name?.text))
    .map(s=>s.getText(source)).join('\n')
  const js=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText
  return runInNewContext(js+'\n;({'+names.join(',')+'})',{
    modal:{kind:'none'},rerenderPreservingScroll(){},t:s=>s,...state
  })
}

test('automatic checks throttle, manual checks retry and install forwards the offer',async()=>{
  const calls=[]
  const updateState={lastCheckedAt:0,lastFailedAt:0}
  let offer={hasUpdate:false}
  const app=handlers(['maybeAutoCheckForUpdates','runCheckForUpdates','runDownloadAndInstall'],{
    updateState,lastRenderedUpdateStage:null,
    async invoke(command,args) {
      calls.push([command,args])
      if(!offer) throw Error('offline')
      return offer
    }
  })
  await app.maybeAutoCheckForUpdates()
  await app.maybeAutoCheckForUpdates()
  await app.runDownloadAndInstall()
  assert.deepEqual(calls,[['check_for_updates',undefined]])
  offer=null
  await app.runCheckForUpdates(false)
  assert.match(updateState.error,/offline/)
  const request={version:'1.0.0',downloadUrl:'https://github.com/Z-M-Huang/multi-agent-account-manager/releases/download/fork-v1.0.0/app.exe',sha256:'a'.repeat(64),filename:'app.exe'}
  offer={...request,latestVersion:request.version,hasUpdate:true}
  await app.runCheckForUpdates(false)
  await app.runDownloadAndInstall()
  assert.deepEqual(calls.map(([name])=>name),['check_for_updates','check_for_updates','check_for_updates','download_and_install_update'])
  assert.deepEqual(structuredClone(calls.at(-1)[1]),{request})
})

test('background and forced welfare refresh request only lottery and signed-in wins',async()=>{
  const calls=[]
  const {config}=await loadConfigFromFile({command:'build',mode:'production'})
  const snapshot={cloudAccount:{loggedIn:false}}
  const app=handlers(['refreshWelfareData'],{
    SHOW_SPONSORS:config.define.SHOW_SPONSORS,snapshot,welfareState:{},
    welfareRefreshInFlight:null,welfareRefreshSeq:0,hasTopbarWelfareEntry:()=>false,
    getActiveWelfareSponsors:()=>[],getActiveProxyPoolSponsors:()=>[],getUnclaimedWinsCount:()=>0,
    async invoke(command){calls.push(command)}
  })
  await app.refreshWelfareData()
  snapshot.cloudAccount.loggedIn=true
  await app.refreshWelfareData(true)
  assert.deepEqual(calls,['get_current_lottery','get_current_lottery','get_my_wins'])
})
