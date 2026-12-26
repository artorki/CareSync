// Run with node --test release.test.cjs. All providers and persistence are isolated.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const crypto = require('node:crypto');
const backend = fs.readFileSync(__dirname+'/Code.gs','utf8');
const page = fs.readFileSync(__dirname+'/index.html','utf8');
const frontend = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].at(-1)[1];

function fixture() {
  const cache = new Map(), props = new Map([['SPREADSHEET_ID','test']]);
  let tables, schema, locked = false, failCommit = false;
  let deliver = () => ({});
  const book = {getId:()=>'test',getSheetByName:name => ({
    getSheetId:()=>Object.keys(schema).indexOf(name),
    getLastRow:()=>tables[name].length+1,
    getDataRange:()=>({getValues:()=>[schema[name],...tables[name].map(row=>schema[name].map(k=>row[k] ?? ''))]})
  })};
  const ctx = vm.createContext({
    Utilities:{getUuid:crypto.randomUUID,DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(alg,v)=>crypto.createHash(alg).update(v).digest(),base64EncodeWebSafe:v=>v.toString('base64url')},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:value=>({setMimeType:()=>JSON.parse(value)})},
    CacheService:{getScriptCache:()=>({put:(k,v)=>cache.set(k,v),get:k=>cache.get(k),remove:k=>cache.delete(k)})},
    LockService:{getScriptLock:()=>({tryLock:()=>{assert.equal(locked,false);locked=true;return true;},releaseLock:()=>locked=false})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)})},
    SpreadsheetApp:{openById:()=>book},
    UrlFetchApp:{fetch:(url,opts)=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(deliver(url,opts))})},
    Sheets:{Spreadsheets:{batchUpdate:({requests})=>{
      assert.equal(locked,true);
      if(failCommit) throw Error('mock backend unavailable');
      const copy=structuredClone(tables);
      for(const req of requests) {
        const r=req.appendCells || req.updateCells;
        const name=Object.keys(schema)[r.sheetId ?? r.start.sheetId];
        const row=Object.fromEntries(r.rows[0].values.map((v,i)=>[schema[name][i],Object.values(v.userEnteredValue||{})[0] ?? '']));
        if(req.appendCells) copy[name].push(row);
        else copy[name][r.start.rowIndex-1]=row;
      }
      tables=copy;
    }}}
  });
  vm.runInContext(backend,ctx);
  schema=vm.runInContext('DB_SCHEMA',ctx);
  tables=Object.fromEntries(Object.keys(schema).map(k=>[k,[]]));
  const post=body=>ctx.doPost({postData:{contents:JSON.stringify(body)},parameter:{}});
  function user(id,phone) {
    tables.users.push({id,full_name:id,phone_number:phone,password_hash:'private',is_active:true});
    const token=crypto.randomUUID();
    cache.set('session.'+ctx.digest(token),id);
    return token;
  }
  return {ctx,post,user,props,get tables(){return tables;},setDeliver:fn=>deliver=fn,setFailure:v=>failCommit=v,
    write:(accessToken,action,patientId,payload,operationId=crypto.randomUUID())=>post({accessToken,action,patientId,payload,operationId})};
}

test('OTP is delivered, rate limited, single-use, revocable, and bound to an active user',()=>{
  const f=fixture();f.user('admin','09123456789');let code;
  f.props.set('CARESYNC_OTP_TEMPLATE','otp');f.props.set('KAVENEGAR_API_KEY','test');
  f.setDeliver((url,opts)=>{code=opts.payload.token;return {return:{status:200},entries:[{messageid:1}]};});
  const body={phoneNumber:'09123456789'};
  assert.equal(f.post({...body,action:'requestOtp'}).ok,true);
  assert.equal(f.post({...body,action:'requestOtp'}).statusCode,429);
  assert.equal(f.post({...body,action:'verifyOtp',code:'invalid'}).statusCode,401);
  const login=f.post({...body,action:'verifyOtp',code});
  assert.equal(login.user.id,'admin');assert.equal(login.user.password_hash,undefined);
  assert.equal(f.post({...body,action:'verifyOtp',code}).statusCode,401);
  assert.equal(f.post({accessToken:login.accessToken,action:'logout'}).ok,true);
  assert.equal(f.post({accessToken:login.accessToken,action:'bootstrap'}).statusCode,401);
});

test('patient creation, isolation and restricted finance reads use the authenticated principal',()=>{
  const f=fixture(), a=f.user('alice','09123456789'), b=f.user('bob','09123456780');
  const pid=f.write(a,'createPatient','',{fullName:'Patient'}).createdPatientId;
  assert.ok(pid);
  assert.equal(f.post({action:'bootstrap',patientId:pid,userId:'alice'}).statusCode,401);
  assert.equal(f.post({action:'bootstrap',accessToken:b,userId:'alice',patientId:pid}).statusCode,403);
  assert.deepEqual(f.post({action:'bootstrap',accessToken:b}).patients,[]);
  assert.equal(f.post({action:'bootstrap',accessToken:a}).patients[0].id,pid);
  f.tables.care_circle_members.push({patient_id:pid,user_id:'bob',role:'NURSE',permissions:'{}'});
  f.tables.financial_invoices.push({patient_id:pid,amount:99});
  assert.equal(f.post({action:'invoicesSummary',accessToken:b,patientId:pid}).statusCode,403);
  assert.deepEqual(f.post({action:'bootstrap',accessToken:b,patientId:pid}).financialInvoices,[]);
  assert.equal(f.ctx.doGet({parameter:{action:'bootstrap'}}).ok,false);
  assert.equal(f.write(a,'setupDatabase',pid,{seedDemo:true}).ok,false);
  assert.equal(f.tables.users.length,2);
});

test('stock, dose log, procurement and receipt commit together and replay once',()=>{
  const f=fixture(), token=f.user('admin','09123456789');
  const pid=f.write(token,'createPatient','',{fullName:'P'}).createdPatientId;
  const {item}=f.write(token,'createInventoryItem',pid,{name:'Medicine',currentStockQuantity:3,dailyConsumptionRate:1});
  const id=crypto.randomUUID(),p={itemId:item.id,quantityUsed:1,status:'TAKEN'};
  const consume=()=>f.write(token,'consumeInventoryItem',pid,p,id);
  f.setFailure(true);assert.equal(consume().ok,false);f.setFailure(false);
  assert.equal(f.tables.inventory_items[0].current_stock_quantity,3);
  assert.equal(consume().ok,true);assert.equal(consume().replayed,true);
  assert.equal(f.tables.inventory_items[0].current_stock_quantity,2);
  assert.equal(f.tables.medication_consumption_logs.length,1);
  assert.equal(f.tables.procurement_orders.length,1);
  for (const status of ['REFUSED_BY_PATIENT','DELAYED']) assert.equal(f.write(token,'consumeInventoryItem',pid,{...p,status}).ok,true);
  assert.equal(f.tables.inventory_items[0].current_stock_quantity,2);
  assert.equal(f.write(token,'consumeInventoryItem',pid,{...p,quantityUsed:2},id).statusCode,409);
  assert.equal(f.write(token,'consumeInventoryItem',pid,{...p,quantityUsed:3}).statusCode,409);
});

test('SOS records provider responses per recipient and replay never resends',()=>{
  const f=fixture(), token=f.user('admin','09123456789');
  const pid=f.write(token,'createPatient','',{fullName:'P'}).createdPatientId;
  for(const k of ['KAVENEGAR_API_KEY','CARESYNC_SOS_TEMPLATE','MELIPAYAMAK_USERNAME','MELIPAYAMAK_API_KEY','MELIPAYAMAK_BODY_ID','TELEGRAM_BOT_TOKEN'])f.props.set(k,'test');
  f.tables.users[0].telegram_chat_id='123';
  const calls=[];f.setDeliver(url=>{calls.push(url);return url.includes('payamak-panel')?{RetStatus:1,Value:'123456789'}:{ok:false};});
  const id=crypto.randomUUID(),send=()=>f.write(token,'triggerEmergencySos',pid,{reasonTitle:'Reason'},id);
  const res=send();assert.equal(res.ok,true);
  assert.equal(JSON.parse(res.alert.sms_delivery_report).recipients[0].status,'ACCEPTED_BACKUP');
  assert.equal(JSON.parse(res.alert.telegram_delivery_report).recipients[0].status,'UNCONFIRMED');
  assert.equal(send().replayed,true);assert.equal(calls.length,3);
});

function browser() {
  const localStorage={};
  Object.defineProperties(localStorage,{
    getItem:{value:k=>localStorage[k] ?? null},setItem:{value:(k,v)=>localStorage[k]=v},removeItem:{value:k=>delete localStorage[k]}
  });
  const ctx=vm.createContext({localStorage,crypto,window:{addEventListener(){}},document:{documentElement:{classList:{toggle(){}}},querySelectorAll:()=>[],addEventListener(){},getElementById:()=>null},
    navigator:{onLine:true},setTimeout(){},Intl,console});
  const run=s=>vm.runInContext(s,ctx);
  run(frontend);
  return {ctx,run,localStorage};
}
test('browser queue is endpoint/actor scoped, retains ambiguous writes and confirms original patient',async()=>{
  const {ctx,run}=browser();const f=fixture(),token=f.user('admin','09123456789');
  const pid=f.write(token,'createPatient','',{fullName:'P'}).createdPatientId;
  Object.assign(ctx,{pid,token});
  run("appState=connectedState('https://script.google.com/macros/s/test/exec');accessToken=token;appState.activeUserId='admin';appState.activePatientId=pid");
  const vitals={systolicBp:175,diastolicBp:97,heartRate:81,spo2:98,bloodGlucose:140,bodyTemperature:37,respiratoryRate:18,painLevel:0,clinicalNotes:'a & b'};
  ctx.vitals=vitals;
  run("var item=queueOperation('logVitalSigns',vitals)");
  let loseResponse=true;
  ctx.fetch=async(url,opts)=>{
    const response=f.post(JSON.parse(opts.body));
    if(loseResponse) {loseResponse=false;throw Error('disconnected after commit');}
    return {ok:true,json:async()=>response};
  };
  await assert.rejects(run('sendEntry(item)'));
  assert.equal(run('getOfflineQueue().length'),1);
  run("appState.activeUserId='other'");assert.equal(run('getOfflineQueue().length'),0);
  run("appState.activeUserId='admin'");await run('sendEntry(item)');
  assert.equal(run('getOfflineQueue().length'),0);
  assert.equal(f.tables.vital_sign_logs.length,1);
  const row=f.tables.vital_sign_logs[0];
  assert.deepEqual([row.systolic_bp,row.diastolic_bp,row.heart_rate,row.blood_glucose,row.body_temperature,row.respiratory_rate,row.pain_level,row.clinical_notes,row.abnormality_status],[175,97,81,140,37,18,0,'a & b','CRITICAL']);
});
test('browser rendering encodes patient names and distributed sources match',()=>{
  const {run}=browser();
  run("appState.patients=[{id:'p',full_name:'<b>example</b>',current_health_status:'STABLE',chronic_conditions:[],allergies:[]}];appState.activePatientId='p'");
  const html=run('renderDashboardView()');
  assert.ok(html.includes('&lt;b&gt;example&lt;/b&gt;'));assert.ok(!html.includes('<b>example</b>'));
  assert.equal(run("EMBEDDED_PROJECT_FILES['Code.gs']").trim(),backend.trim());
  for(const name of ['appsscript.json','sw.js','manifest.json'])assert.equal(run('EMBEDDED_PROJECT_FILES['+JSON.stringify(name)+']').trim(),fs.readFileSync(__dirname+'/'+name,'utf8').trim());
});


test('schema upgrade preserves populated sheets, adds missing columns, and can run twice',()=>{
  const f=fixture(),schema=vm.runInContext('DB_SCHEMA',f.ctx),sheets=new Map();
  function sheet(initial) {
    const grid=initial;
    return {grid,getLastRow:()=>grid.length,getLastColumn:()=>grid[0]?.length||0,
      getRange:(row,col,rows,cols)=>{
        const range={setValues(values){for(let r=0;r<rows;r++){grid[row+r-1]??=[];for(let c=0;c<cols;c++)grid[row+r-1][col+c-1]=values[r][c];}return range;},
          getValues:()=>grid.slice(row-1,row-1+rows).map(r=>r.slice(col-1,col-1+cols)),setFontWeight:()=>range,setBackground:()=>range,setFontColor:()=>range};
        return range;
      },setFrozenRows(){},getDataRange:()=>({getValues:()=>grid})};
  }
  const users=sheet([Array.from(schema.users),['u1','Existing user','09123456789'],['u2','Second user','09123456780']]);
  sheets.set('users',users);
  const oldColumns=Array.from(schema.patients).slice(0,-1);
  sheets.set('patients',sheet([oldColumns,['existing-patient']]));
  const book={getSheetByName:name=>sheets.get(name),insertSheet:name=>{const s=sheet([]);sheets.set(name,s);return s;}};
  f.ctx.SpreadsheetApp.openById=()=>book;
  f.props.set('INITIAL_ADMIN_PHONE','09123456788');
  const before=JSON.stringify(users.grid);
  assert.equal(f.ctx.setupDatabase().ok,true);assert.equal(f.ctx.setupDatabase().ok,true);
  assert.equal(JSON.stringify(users.grid),before);
  assert.equal(sheets.get('patients').grid[0].at(-1),'age');
  assert.equal(sheets.get('patients').grid[1][0],'existing-patient');
  assert.deepEqual(sheets.get('operations').grid[0],Array.from(schema.operations));
});

test('five incorrect OTP attempts invalidate a challenge and disabled users lose live sessions',()=>{
  const f=fixture(), token=f.user('alice','09123456789');let code;
  f.props.set('CARESYNC_OTP_TEMPLATE','otp');f.props.set('KAVENEGAR_API_KEY','test');
  f.setDeliver((_,opts)=>{code=opts.payload.token;return {return:{status:200},entries:[{messageid:1}]};});
  const phoneNumber='09123456789';
  f.post({action:'requestOtp',phoneNumber});
  for(let i=0;i<5;i++)assert.equal(f.post({action:'verifyOtp',phoneNumber,code:'invalid'}).statusCode,401);
  assert.equal(f.post({action:'verifyOtp',phoneNumber,code}).statusCode,401);
  f.tables.users[0].is_active=false;
  assert.equal(f.post({action:'bootstrap',accessToken:token}).statusCode,401);
});

test('provider-free SOS stays unconfirmed and a missing alert cannot resolve an active emergency',()=>{
  const f=fixture(), t=f.user('alice','09123456789');
  const pid=f.write(t,'createPatient','',{fullName:'P'}).createdPatientId;
  const {alert}=f.write(t,'triggerEmergencySos',pid,{reasonTitle:'Test'});
  assert.equal(JSON.parse(alert.sms_delivery_report).recipients[0].status,'UNAVAILABLE');
  assert.equal(JSON.parse(alert.telegram_delivery_report).recipients[0].status,'UNAVAILABLE');
  assert.equal(f.write(t,'resolveEmergencySos',pid,{alertId:'absent'}).statusCode,404);
  assert.equal(f.tables.emergency_alerts[0].status,'ACTIVE_EMERGENCY');
});

test('English renders application labels, dates and percentages while preserving patient text',()=>{
  const {run}=browser();
  run("uiLanguage='en';initializeLabels();appState.patients=[{id:'p',full_name:'بیمار',current_health_status:'STABLE',chronic_conditions:[],allergies:[]}];appState.activePatientId='p'");
  const dashboard=run('renderDashboardView()');
  assert.ok(dashboard.includes('Latest readings'));
  assert.ok(dashboard.includes('بیمار'));
  assert.equal(run("displayPercent(98)"),'98%');
  assert.ok(run("formatJalaliDate('2025-12-21T12:00:00Z',false)").includes('2025'));
  assert.equal(run("ROLE_LABELS.NURSE"),'Resident nurse (NURSE)');
  run("uiLanguage='fa';initializeLabels()");
  assert.ok(run('renderDashboardView()').includes('آخرین علائم حیاتی'));
  assert.equal(run("getActivePatient().full_name"),'بیمار');
});

test('API language changes error copy without changing error codes or authorization',()=>{
  const f=fixture();
  const en=f.post({language:'en',action:'bootstrap'});
  const fa=f.post({language:'fa',action:'bootstrap'});
  assert.equal(en.statusCode,401);
  assert.equal(fa.statusCode,401);
  assert.equal(en.error,'Please sign in again.');
  assert.match(fa.error,/ورود/);
});


