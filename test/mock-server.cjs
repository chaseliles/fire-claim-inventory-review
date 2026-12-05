// Runs the REAL apps-script/Code.gs inside Node with fake Google services, and serves the site.
const http=require('http'), fs=require('fs'), path=require('path'), vm=require('vm'), crypto=require('crypto');
const SITE=path.resolve(__dirname,'../site'), PHOTOS=path.resolve(__dirname,'photos');  // run tools/make_sample_data.py first
const PORT=+process.env.PORT||8787;
const main=JSON.parse(fs.readFileSync(path.join(__dirname,'sample-sheet.json')));
const mainBefore=JSON.stringify(main);
function fmtDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+' '+((d.getHours()%12)||12)+':'+String(d.getMinutes()).padStart(2,'0')+' '+(d.getHours()<12?'am':'pm')}
function disp(v){if(v instanceof Date) return fmtDate(v); if(typeof v==='number'&&Number.isInteger(v)) return String(v); return v===''||v==null?'':String(v)}
const log={reads:[],writes:[]};
function Sheet(name,data){this.name=name;this.data=data;}
Sheet.prototype.getLastRow=function(){let n=this.data.length;while(n&&this.data[n-1].every(v=>v===''||v==null))n--;return n};
Sheet.prototype.setFrozenRows=function(){};
Sheet.prototype.maxCols=26;Sheet.prototype.getMaxColumns=function(){return this.maxCols};Sheet.prototype.insertColumnsAfter=function(a,n){this.maxCols+=n};
Sheet.prototype.getRange=function(r,c,nr,nc){return new Range(this,r,c,nr||1,nc||1)};
function Range(sh,r,c,nr,nc){this.sh=sh;this.r=r;this.c=c;this.nr=nr;this.nc=nc}
Range.prototype._get=function(f){if(this.sh.name==='Site Review'&&this.c+this.nc-1>this.sh.maxCols)throw new Error('Range out of bounds');log.reads.push([this.sh.name,this.r,this.c,this.nr,this.nc]);const out=[];for(let i=0;i<this.nr;i++){const row=[];for(let j=0;j<this.nc;j++){const v=(this.sh.data[this.r-1+i]||[])[this.c-1+j];row.push(f(v===undefined?'':v))}out.push(row)}return out};
Range.prototype.getValues=function(){return this._get(v=>v)};
Range.prototype.getDisplayValues=function(){return this._get(disp)};
Range.prototype.getValue=function(){return this.getValues()[0][0]};
Range.prototype.setValues=function(vals){if(this.sh.name==='Site Review'&&this.c+this.nc-1>this.sh.maxCols)throw new Error('Range out of bounds');log.writes.push([this.sh.name,this.r,this.c,this.nr,this.nc]);for(let i=0;i<this.nr;i++){while(this.sh.data.length<this.r+i)this.sh.data.push([]);let row=this.sh.data[this.r-1+i];if(!row)row=this.sh.data[this.r-1+i]=[];for(let j=0;j<this.nc;j++)row[this.c-1+j]=vals[i][j]}return this};
Range.prototype.setValue=function(v){return this.setValues([[v]])};
Range.prototype.setNumberFormats=function(){return this};Range.prototype.setNumberFormat=function(){return this};Range.prototype.setFontWeight=function(){return this};
const sheets={'Fire Damage Inventory - Items':new Sheet('Fire Damage Inventory - Items',main)};
const ss={getSheetByName:n=>sheets[n]||null,insertSheet:n=>(sheets[n]=new Sheet(n,[]))};
const drive={files:[]};
let seq=0;
const Drive={Files:{
  create:(res,blob,opts)=>{const id='drv'+(++seq)+crypto.randomBytes(4).toString('hex');
    if(res.parents) res.parents.forEach(p=>{if(!drive.files.find(f=>f.id===p)) throw new Error('drive.file: no access to parent '+p)});
    drive.files.push({id,name:res.name,mimeType:res.mimeType||(blob&&blob.mime),parents:res.parents||['root'],size:blob?blob.bytes.length:0});
    return {id,webViewLink:'https://drive.google.com/'+(res.mimeType==='application/vnd.google-apps.folder'?'drive/folders/':'file/d/')+id+'/view'}},
  get:(id)=>{const f=drive.files.find(f=>f.id===id);if(!f)throw new Error('File not found');return {id:f.id,trashed:false}}
}};
const props={};
const ctx={
  SpreadsheetApp:{getActiveSpreadsheet:()=>Object.assign(ss,{getId:()=> 'SAMPLE_SHEET_ID'}),flush:()=>{}},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:t=>({t,setMimeType(){return this}})},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=String(v)}})},
  Drive,
  Utilities:{base64Decode:s=>Buffer.from(s,'base64'),base64Encode:b=>Buffer.from(b).toString('base64'),newBlob:(bytes,mime,name)=>({bytes,mime,name}),formatDate:d=>fmtDate(d).replace(/[: ]/g,m=>m===':'?'':' ')},
  Logger:{log:console.log},console,JSON,Date,Math,Number,String,Object,Array,RegExp,isFinite
  // deliberately NO UrlFetchApp, DriveApp, CacheService, ScriptApp: any use throws ReferenceError
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../apps-script/Code.gs'),'utf8'),ctx);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.txt':'text/plain'};
const delay=+process.env.DELAY||0;
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/api'){
    const send=o=>setTimeout(()=>{res.writeHead(200,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'});res.end(o.t)},delay);
    if(req.method==='GET'){const p={};u.searchParams.forEach((v,k)=>p[k]=v);return send(ctx.doGet({parameter:p}))}
    let b='';req.on('data',d=>b+=d);req.on('end',()=>send(ctx.doPost({postData:{contents:b}})));return;
  }
  if(u.pathname==='/__state'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({review:sheets['Site Review']?sheets['Site Review'].data:null,mainUnchanged:JSON.stringify(main)===mainBefore,mainWrites:log.writes.filter(w=>w[0]!=='Site Review'),kReads:log.reads.filter(r=>r[0]!=='Site Review'&&r[2]+r[4]-1>=11),drive}))}
  if(u.pathname==='/__clear'){const sh=sheets['Site Review'];if(sh)sh.data.length=1;drive.files.length=0;for(const k in props)delete props[k];res.end('ok');return}
  let p=u.pathname.replace(/^\/firedamage/,'');if(p===''||p.endsWith('/'))p+='index.html';
  if(p==='/config.json'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({apiUrl:'/api',photoBase:'photos/'}))}
  if(p.startsWith('/photos/')){const f=path.join(PHOTOS,path.basename(p));if(fs.existsSync(f)){res.writeHead(200,{'Content-Type':'image/jpeg'});return fs.createReadStream(f).pipe(res)}res.writeHead(404);return res.end()}
  const f=path.join(SITE,p);if(!f.startsWith(SITE)||!fs.existsSync(f)){res.writeHead(404);return res.end('nf')}
  res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
}).listen(PORT,()=>console.log('Demo running: http://localhost:'+PORT+'/  (access keys: ?k=demo-admin or ?k=demo-view)'));
