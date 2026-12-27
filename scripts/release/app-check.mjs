import {createHash} from "node:crypto"
import {loadChatOrder,loadFilterIds,preferenceId,reorderChats,saveFilterIds} from "../../src/chat_preferences.ts"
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
  assert.doesNotMatch(bundle,/data-sponsor-|sp\.(?:\w+\.)?(?:clk|cpy|imp)\.|hotdist|apply_frontend_hot_update/)
  assert.doesNotMatch(readFileSync('src-tauri/capabilities/manager.json','utf8'),/allow-get-(sponsors|special-thanks)/)
  assert.doesNotMatch(readFileSync('src-tauri/capabilities/manager.json','utf8'),/frontend-hot-update/)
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

test('GitHub releases show the platform installer or the release page in the update dialog',async()=>{
  const filename='Diehao-1.0.2-b745c87-windows-x64-setup.exe'
  const releases='https://github.com/Z-M-Huang/multi-agent-account-manager/releases'
  const request={version:'1.0.2',downloadUrl:releases+'/download/v1.0.2/'+filename,sha256:'a'.repeat(64),filename}
  const result={...request,currentVersion:'1.0.1',latestVersion:'1.0.2',hasUpdate:true,
    releasePageUrl:releases+'/tag/v1.0.2',releaseNotes:'Windows release notes',size:24599950}
  const calls=[]
  const app=handlers(['renderUpdateModal','runDownloadAndInstall'],{
    updateState:{result},snapshot:{platform:'windows'},lastRenderedUpdateStage:null,
    modalOverlayClass:()=>'',escapeHtml:s=>s,formatBytes:String,
    t:(s,v)=>s.replace('{0}',v),tHtml:(s,v)=>s.replace('{0}',v),
    async invoke(command,args){calls.push([command,args]);return {}}
  })
  const html=app.renderUpdateModal()
  assert.match(html,/v1\.0\.1/)
  assert.match(html,/v1\.0\.2/)
  assert.match(html,/Windows release notes/)
  assert.match(html,/id="update-install-btn"/)
  await app.runDownloadAndInstall()
  assert.deepEqual(structuredClone(calls),[['download_and_install_update',{request}]])
  result.hasUpdate=false
  assert.doesNotMatch(app.renderUpdateModal(),/id="update-install-btn"/)
  Object.assign(result,{hasUpdate:true,downloadUrl:null,filename:null,sha256:null,size:null})
  const manual=app.renderUpdateModal()
  assert.match(manual,/id="update-open-page-btn"/)
  assert.doesNotMatch(manual,/id="update-install-btn"/)
  await app.runDownloadAndInstall()
  assert.equal(calls.length,1)
})

test('background and forced welfare refresh request only lottery and signed-in wins',async()=>{
  const calls=[]
  const {config}=await loadConfigFromFile({command:'build',mode:'production'})
  const snapshot={cloudAccount:{loggedIn:false}}
  const app=handlers(['syncWelfareAccount','refreshWelfareData','maybeTriggerGlobalAlert',
    'getSeenWinsSet','getMyWinsList','getSeenAnnouncementsSet','loadStringSetStorage'],{
    SEEN_WINS_KEY:'wins',SEEN_ANNOUNCEMENTS_KEY:'announcements',
    welfareOwner:'',welfareSession:0,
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

test('opening notices fetches them on demand and discards replies after an account switch',async()=>{
  const calls=[]
  const snapshot={cloudAccount:{loggedIn:true,userId:'first'}}
  const welfareState={}
  const modal={kind:'none'}
  const pending=Promise.withResolvers()
  const app=handlers(['openAnnouncementsModal','syncWelfareAccount','markAllAnnouncementsSeen',
    'getSeenAnnouncementsSet','loadStringSetStorage','saveStringSetStorage','announcementToken'],{
    snapshot,welfareState,modal,welfareSession:0,welfareOwner:'',welfareRefreshSeq:0,
    welfareRefreshInFlight:null,SEEN_ANNOUNCEMENTS_KEY:'announcements',
    async setModal(next){Object.assign(modal,next)},
    async invoke(command){calls.push(command);return pending.promise}
  })
  const opening=app.openAnnouncementsModal()
  await Promise.resolve()
  snapshot.cloudAccount.userId='second'
  pending.resolve({items:[{id:'first-only'}]})
  await opening
  assert.deepEqual(calls,['get_announcements'])
  assert.equal(welfareState.announcements,null)
})

test('embedded protocol action preserves the draft and disappears without hosts',()=>{
  const rust=readFileSync('src-tauri/src/desktop_tools.rs','utf8')
  // Exercise the embedded bridge functions after unescaping Rust format braces.
  const section=(start,end)=>rust.slice(rust.indexOf(start),rust.indexOf(end,rust.indexOf(start)))
    .replaceAll('{{','{').replaceAll('}}','}')
  const bridge=section('function findChatInput()', 'function findSendButton')+
    section('function refreshProtocolButton()', 'function start()')
  let button
  class TextArea {
    tagName='TEXTAREA'
    value='draft'
    getBoundingClientRect(){return {width:200,height:60,bottom:80,top:20}}
    focus(){}
    dispatchEvent(){}
  }
  const input=new TextArea()
  const window={HTMLTextAreaElement:TextArea,__diehaoDesktopHosts:[{}],__diehaoDesktopProtocolHint:'protocol'}
  const document={
    querySelectorAll:selector=>selector==='[data-dh-pill]'?(button?[button]:[]):[input],
    createElement:()=>({style:{},setAttribute(){},remove(){button=null}}),
    body:{appendChild:el=>{button=el}}
  }
  runInNewContext(bridge+';refreshProtocolButton()',{window,document,Event,scanAll(){}})
  button.onclick()
  button.onclick()
  assert.equal(input.value,'protocol\n\n我的指令：draft')
  window.__diehaoUpdateHosts([], '')
  assert.equal(button,null)
})

test('logout clears prizes immediately and late refresh and claim results cannot cross sessions',async()=>{
  const snapshot={cloudAccount:{loggedIn:true,userId:'first'}}
  const welfareState={}
  const delayed=Promise.withResolvers()
  const app=handlers(['syncWelfareAccount','refreshWelfareData','claimWelfareWin'],{
    snapshot,welfareState,welfareOwner:'',welfareSession:0,SHOW_SPONSORS:false,
    welfareRefreshInFlight:null,welfareRefreshSeq:0,hasTopbarWelfareEntry:()=>false,
    getActiveWelfareSponsors:()=>[],getActiveProxyPoolSponsors:()=>[],getUnclaimedWinsCount:()=>0,
    async invoke(command){
      await delayed.promise
      if(command==='claim_lottery_win') return {id:'old'}
      return {loggedIn:true,items:[{id:'old'}],unclaimedCount:1}
    }
  })
  app.syncWelfareAccount()
  welfareState.myWins=[{id:'old'}]
  welfareState.lottery={myWin:{id:'old'}}
  const refresh=app.refreshWelfareData()
  const claim=app.claimWelfareWin('old')
  snapshot.cloudAccount={loggedIn:false}
  app.syncWelfareAccount()
  assert.equal(welfareState.myWins.length,0)
  assert.equal(welfareState.lottery,null)
  snapshot.cloudAccount={loggedIn:true,userId:'second'}
  app.syncWelfareAccount()
  delayed.resolve()
  await refresh
  assert.equal(await claim,null)
  assert.equal(welfareState.myWins.length,0)
  assert.equal(welfareState.lottery,null)
})

test('chat preference migration preserves hidden providers and filtered order without raw IDs',t=>{
  const filters='maam_chat_filter_prefs_v1'
  const order='maam.desktop.chatOrder'
  const ids=['group:private-group','ext:hidden-agent','acc:provider:private-user']
  const prefs={order:['custom-私人','group'],hidden:['custom-私人']}
  const storage=new Map([[filters,JSON.stringify(prefs)],[order,JSON.stringify(ids)]])
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)
  }})
  t.after(()=>{
    if(original) Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  })
  const digest=id=>createHash('sha256').update(id).digest('hex')
  const chatFilterPrefs=loadFilterIds()
  assert.deepEqual(chatFilterPrefs,{order:prefs.order.map(digest),hidden:prefs.hidden.map(digest)})
  assert.deepEqual(loadChatOrder(),ids.map(digest))
  const migrated=new Map(storage)
  assert.deepEqual(loadFilterIds(),chatFilterPrefs)
  assert.deepEqual(loadChatOrder(),ids.map(digest))
  assert.deepEqual(storage,migrated)
  const pills=handlers(['buildAllChatPlatformFilterPills','buildChatPlatformFilterPills'],{
    chatFilterPrefs,preferenceId,
    buildDefaultChatPlatformFilterPills:()=>['all','group','custom-私人'].map(id=>({id}))
  })
  assert.deepEqual(Array.from(pills.buildAllChatPlatformFilterPills({}),p=>p.id),['all',...prefs.order])
  assert.deepEqual(Array.from(pills.buildChatPlatformFilterPills({}),p=>p.id),['all','group'])
  saveFilterIds({order:['all','group','custom-私人'],hidden:['group']})
  assert.deepEqual(loadFilterIds(),{order:['group','custom-私人'].map(digest),hidden:[digest('group')]})
  reorderChats(loadChatOrder(),ids,[ids[0],ids[2]],[ids[2],ids[0]])
  assert.deepEqual(loadChatOrder(),[...ids].reverse().map(digest))
  const entries=ids.map(id=>({id,pinned:false,orderRank:0}))
  handlers(['sortChatEntries'],{desktopChatOrder:loadChatOrder(),desktopChatSortMode:'manual',preferenceId})
    .sortChatEntries(entries)
  assert.deepEqual(entries.map(e=>e.id),[...ids].reverse())
  for(const value of [...migrated.values(),...storage.values()]) {
    for(const id of [...ids,...prefs.order]) assert(!value.includes(id))
  }
  storage.set(filters,'{')
  assert.deepEqual(loadFilterIds(),{order:[],hidden:[]})
  globalThis.localStorage.setItem=()=>{throw Error('quota')}
  storage.set(order,JSON.stringify(ids))
  assert.deepEqual(loadChatOrder(),ids.map(digest))
  assert.equal(storage.get(order),JSON.stringify(ids))
})
