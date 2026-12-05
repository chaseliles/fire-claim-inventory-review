(function(){
"use strict";
var $=function(s,r){return (r||document).querySelector(s)}, $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
var money=function(v){v=Number(v)||0;return "$"+v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})};
var LOCS=["Alex's storage","Jordan's storage","Carport","Greenhouse"];
var REVIEWERS=["Alex","Jordan"];
var KEYH={"cce7a2cf1ae045989cfc914fb95a41526f167a838b3c7d33745143614abace7c":"Admin","024121b2fe778e98f8583dbc397f564a0507101674879cf830312eb2c5ec4c80":"view"};
var PRIV=localStorage.getItem("fd.p")==="1";
var who=localStorage.getItem("fd.who"); if(REVIEWERS.indexOf(who)<0&&!(PRIV&&(who==="Admin"||who==="view"))) who="";
function viewOnly(){return who==="view"}
var API_V=1;
function isAdmin(){return PRIV&&who==="Admin"}
function canRetake(){return isAdmin()&&API_V>=2}
function canCR(){return API_V>=3}
function sheetCR(i){var t=String(i.tag||"").toUpperCase();return /^CLEAN/.test(t)?"CLEAN":/^REPLACE/.test(t)?"REPLACE":""}
function crOf(i){var r=R[i.n];return (r&&r.cr)||sheetCR(i)}
function crTagHTML(i){var v=crOf(i),ch=R[i.n]&&R[i.n].cr&&R[i.n].cr!==sheetCR(i);return '<span class="tag '+(v||"UNDECIDED")+(ch?" changed":"")+'"'+(ch?' title="Changed on the site. Sheet says '+esc(i.tag||"blank")+'"':'')+'>'+(v==="CLEAN"?"Clean":v==="REPLACE"?"Replace":"Undecided")+(ch?" ✎":"")+'</span>'}
function hidden(i){var r=R[i.n];return !!(r&&r.retake==="yes")}
var filter="remaining", sortBy="unreviewed", locF="", byF="", lastUndo=null;
var API="", all=[], byN={}, groups=[], singles=[], R={}, openRows={}, orderAt={};
var view={items:{}, groups:{}}, blocks=[], shown=0, PAGE=24;

var AGE_CHIPS=[{id:"lt1",label:"<1 yr",y:0},{id:"1-2",label:"1–2",y:2},{id:"3-5",label:"3–5",y:4},{id:"6-10",label:"6–10",y:8},{id:"10+",label:"10+",y:12}];
var CONDS=["New","Above Average","Average","Below Average"];
var COSTS=[
  {id:"replacement",label:"Replacement cost",short:"Replacement",hint:"Today’s cost to replace it. Don’t add sales tax."},
  {id:"amount",label:"Amount of loss",short:"Amount of loss",hint:"Market value on the date of the loss, for things that can’t be replaced."},
  {id:"repair",label:"Repair cost",short:"Repair / clean",hint:"An estimate to clean or repair it."}
];
var NIP="Not in this photo", REASONS=[NIP,"Not ours / remove","Wrong price","Wrong quantity","Wrong description","Can be cleaned","Other"];
var CLIENT_FIELDS=["status","reasons","note","years","months","cond","costType","loc","brand","model","year","paid","where","pnote","editName","editPrice","editDesc","editQty","retake","retakeNote","cr"];

function el(t,c,h){var e=document.createElement(t);if(c)e.className=c;if(h!=null)e.innerHTML=h;return e}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function normLoc(s){
  s=String(s||"").toLowerCase();
  if(/alex/.test(s)) return "Alex's storage";
  if(/jordan/.test(s)) return "Jordan's storage";
  if(/carport/.test(s)) return "Carport";
  if(/greenhouse/.test(s)) return "Greenhouse";
  return "";
}
function defaultCond(loc){return "Above Average"}
function defCost(i){return i.tag==="CLEAN"?"repair":"replacement"}

/* ---------- review record (one per item, same keys as the Site Review tab) ---------- */
function rec(n){
  if(!R[n]){
    var i=byN[n], loc=normLoc(i&&i.loc);
    R[n]={status:"",reasons:"",note:"",years:"",months:"",cond:defaultCond(loc),costType:i?defCost(i):"replacement",loc:loc,
      brand:"",model:"",year:"",paid:"",where:"",pnote:"",editName:"",editPrice:"",editDesc:"",editQty:"",receipts:"",retake:"",retakeNote:"",cr:"",_new:true};
  }
  return R[n];
}
function st(n){var s=R[n]&&R[n].status; return s==="approved"?"ok":s==="flagged"?"flag":""}
function reasonsOf(n){var r=R[n]&&R[n].reasons; return r?String(r).split(/\s*;\s*/).filter(Boolean).map(function(x){return x==="Not ours"?"Not ours / remove":x}):[]}
function notInPhoto(i){return st(i.n)==="flag"&&reasonsOf(i.n).indexOf(NIP)>-1}
function eff(i){
  var r=R[i.n]||{}, p=r.editPrice!==""&&r.editPrice!=null&&isFinite(Number(String(r.editPrice).replace(/[$,]/g,"")))?Number(String(r.editPrice).replace(/[$,]/g,"")):null;
  return {name:r.editName||i.name, desc:r.editDesc||i.desc, qty:(r.editQty!==""&&r.editQty!=null)?r.editQty:i.qty, price:p!=null?p:i.price,
    eName:!!r.editName, eDesc:!!r.editDesc, eQty:(r.editQty!==""&&r.editQty!=null), ePrice:p!=null};
}
function anyEdit(i){var e=eff(i);return e.eName||e.eDesc||e.eQty||e.ePrice}

/* ---------- API ---------- */
function apiGet(q){
  var u=API+(API.indexOf("?")>-1?"&":"?")+Object.keys(q).map(function(k){return k+"="+encodeURIComponent(q[k])}).join("&");
  return fetch(u,{redirect:"follow"}).then(function(r){if(!r.ok) throw new Error("HTTP "+r.status);return r.json()});
}
function apiPost(body){
  return fetch(API,{method:"POST",redirect:"follow",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(body)})
    .then(function(r){if(!r.ok) throw new Error("HTTP "+r.status);return r.json()})
    .then(function(j){if(!j||!j.ok) throw new Error(j&&j.error||"Save failed");return j});
}

/* ---------- saving: one queue per item, full record each time ---------- */
var queues={}, pendingTimers={}, inflight=0, failed={};
function setSaveState(){
  var s=$("#saveState"); if(!s) return;
  var nf=Object.keys(failed).length;
  s.className="save-state"+(nf?" bad":inflight?" busy":" ok");
  s.innerHTML=nf?'Not saved ('+nf+') <button type="button" id="retrySave">Retry</button>':inflight?"Saving…":"All changes saved";
  var b=$("#retrySave"); if(b) b.addEventListener("click",function(){Object.keys(failed).forEach(function(n){saveNow(+n)})});
}
function save(n,delay){
  if(viewOnly()) return;
  if(!who){askWho();}
  clearTimeout(pendingTimers[n]);
  if(delay){pendingTimers[n]=setTimeout(function(){saveNow(n)},delay);return}
  saveNow(n);
}
function saveNow(n){
  if(viewOnly()) return;
  if(!who){failed[n]=1;setSaveState();return}
  var r=rec(n), out={};
  CLIENT_FIELDS.forEach(function(k){out[k]=r[k]==null?"":String(r[k])});
  inflight++; setSaveState();
  queues[n]=(queues[n]||Promise.resolve()).then(function(){
    return apiPost({action:"save",n:n,who:who,record:out});
  }).then(function(j){
    delete failed[n];
    var keep=R[n]; ["reviewedBy","reviewedAt","editedBy","editedAt","savedBy","savedAt","receipts","hiddenAt","crBy","crAt"].forEach(function(k){if(j.record&&k in j.record) keep[k]=j.record[k]});
    delete keep._new;
    refreshMeta(n);
  }).catch(function(e){failed[n]=1; console.warn("save",n,e); toast("Couldn’t save #"+n+". Check the connection and tap Retry.",false)})
  .then(function(){inflight--;setSaveState()});
}
function refreshMeta(n){
  $$('[data-meta="'+n+'"]').forEach(function(m){m.textContent=metaLine(n)});
}
function metaLine(n){
  var r=R[n]||{}, parts=[];
  if(r.reviewedBy&&r.status) parts.push((r.status==="approved"?"Approved":"Flagged")+" by "+r.reviewedBy+(r.reviewedAt?" · "+r.reviewedAt:""));
  if(r.editedBy) parts.push("Edited by "+r.editedBy+(r.editedAt?" · "+r.editedAt:""));
  if(!parts.length && r.savedBy) parts.push("Saved by "+r.savedBy+(r.savedAt?" · "+r.savedAt:""));
  return parts.join(" · ");
}

/* ---------- photos: static copies on this site (photoBase), else Drive thumbnails ---------- */
var PHOTO_BASE="";
function driveThumb(id,sz){return "https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w"+sz}
function photoUrl(id,sz){return PHOTO_BASE?PHOTO_BASE+encodeURIComponent(id)+(sz>1000?"-full":"-800")+".jpg":driveThumb(id,sz)}
var photoCache={};
function photo(id,sz){
  var k=id+":"+sz;
  if(!photoCache[k]) photoCache[k]=new Promise(function(res,rej){
    var urls=[photoUrl(id,sz)]; if(PHOTO_BASE) urls.push(driveThumb(id,sz));
    (function next(){var u=urls.shift(); if(!u){delete photoCache[k];rej(new Error("photo"));return}
      var im=new Image(); im.onload=function(){res(u)}; im.onerror=next; im.src=u;})();
  });
  return photoCache[k];
}
var io=("IntersectionObserver" in window)?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.unobserve(e.target);loadImg(e.target)}})},{rootMargin:"600px 0px"}):null;
var RATIO={};
function loadImg(img){
  var id=img.dataset.photo; if(!id) return;
  img.closest(".photo").classList.add("loading");
  photo(id,800).then(function(u){
    var fig=img.closest(".photo"), hdr=topH(), r0=fig.getBoundingClientRect(), above=r0.bottom<=hdr+1;
    img.addEventListener("load",function(){RATIO[id]=img.naturalWidth/img.naturalHeight;img.style.aspectRatio=img.naturalWidth+"/"+img.naturalHeight;
      if(above){var d=fig.getBoundingClientRect().height-r0.height;if(Math.abs(d)>0.5)window.scrollBy(0,d)} updatePin()},{once:true});
    if(above){fig.classList.remove("loading")} img.src=u; if(!above) fig.classList.remove("loading");
  })
    .catch(function(){var f=img.closest(".photo");f.classList.remove("loading");f.classList.add("failed")});
}
function watchImgs(root){$$("img[data-photo]",root).forEach(function(im){if(im.src) return; if(io) io.observe(im); else loadImg(im)})}
function photoHTML(u){
  if(!u.photos.length) return '<figure class="photo nophoto"><span>No photo linked</span></figure>';
  var cap=u.photos.length>1?u.photos.length+" photos":"1 photo";
  if(!u.single) cap+=" · "+u.items.length+" items";
  return '<figure class="photo" role="button" tabindex="0" aria-label="View photo" data-photos="'+u.photos.join(",")+'"><img data-photo="'+u.photos[0]+'"'+(RATIO[u.photos[0]]?' style="aspect-ratio:'+RATIO[u.photos[0]]+'"':'')+' alt="'+esc(u.alt)+'"><figcaption>'+cap+'</figcaption><span class="photo-zoom" aria-hidden="true"><svg viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5L17 17M8.5 6.5v4M6.5 8.5h4"/></svg></span></figure>';
}

/* ---------- view: worked out only when the filter, sort, or location changes ---------- */
function locOf(i){return R[i.n]?R[i.n].loc:normLoc(i.loc)}
function rankState(n){var s=st(n);return s==="ok"?2:s==="flag"?1:0}
function sorter(a,b){
  var ea=eff(a), eb=eff(b);
  if(sortBy==="value-desc") return eb.price-ea.price||a.n-b.n;
  if(sortBy==="value-asc") return ea.price-eb.price||a.n-b.n;
  if(sortBy==="location") return (locOf(a)||"~").localeCompare(locOf(b)||"~")||a.n-b.n;
  if(sortBy==="tag"){var ta=crOf(a),tb=crOf(b);return (ta===tb?0:ta==="REPLACE"?-1:tb==="REPLACE"?1:ta==="CLEAN"?-1:1)||a.n-b.n}
  if(sortBy==="number") return a.n-b.n;
  return rankState(a.n)-rankState(b.n)||a.n-b.n;
}
function captureOrder(){all.slice().sort(sorter).forEach(function(i,idx){orderAt[i.n]=idx})}
function byOrder(a,b){return orderAt[a.n]-orderAt[b.n]}
function computeView(){
  view={items:{},units:{}}; blocks=[];
  groups.concat(singles).forEach(function(u){
    var live=u.items.filter(function(i){return !hidden(i)});
    var base=u.items.filter(function(i){
      if(filter==="retake"?!hidden(i):hidden(i)) return false;
      if(locF && locOf(i)!==locF) return false;
      if(byF && !(R[i.n]&&R[i.n].status&&R[i.n].reviewedBy===byF)) return false;
      return true;
    });
    var show;
    if(filter==="retake") show=canRetake()?base:[];
    else if(filter==="notinphoto") show=isAdmin()?base.filter(notInPhoto):[];
    else if(filter==="remaining") show=live.every(function(i){return st(i.n)==="ok"})?[]:base;
    else if(filter==="approved") show=base.filter(function(i){return st(i.n)==="ok"});
    else if(filter==="flagged") show=base.filter(function(i){return st(i.n)==="flag"});
    else show=base;
    if(!show.length) return;
    show.forEach(function(i){view.items[i.n]=1});
    view.units[u.id]=1;
    blocks.push({u:u,rank:Math.min.apply(null,show.map(function(i){return orderAt[i.n]}))});
  });
  blocks.sort(function(a,b){return a.rank-b.rank});
}

/* ---------- pieces ---------- */
function chipFromAge(r){
  var y=r.years===""||r.years==null?NaN:Number(r.years);
  if(isNaN(y)) return "";
  if(y===0) return "lt1"; if(y<=2) return "1-2"; if(y<=5) return "3-5"; if(y<=10) return "6-10"; return "10+";
}
function ageLabel(r){
  if(r.years===""||r.years==null) return r.months?r.months+" mo":"";
  var y=Number(r.years), m=Number(r.months||0), s=(y===1?"1 yr":y+" yrs"); if(m) s+=" "+m+" mo"; return s;
}
function costMeta(id){for(var i=0;i<COSTS.length;i++) if(COSTS[i].id===id) return COSTS[i]; return null}
function costHeading(id){return id==="repair"?"Repair or clean estimate":id==="amount"?"Amount of loss":id==="replacement"?"Replacement cost":"Reported cost"}
function agePickerHTML(r){
  var chip=chipFromAge(r);
  return '<div class="age-picker"><div class="seg age-chips">'+AGE_CHIPS.map(function(c){return '<button type="button" class="age-chip'+(chip===c.id?" on":"")+'" data-age="'+c.id+'" aria-pressed="'+(chip===c.id)+'">'+c.label+'</button>'}).join("")+'</div>'+
    '<div class="age-exact"><label><input class="yrs" inputmode="numeric" pattern="[0-9]*" maxlength="3" value="'+esc(r.years)+'" aria-label="Years"><span>yr</span></label>'+
    '<label><input class="mos" inputmode="numeric" pattern="[0-9]*" maxlength="2" value="'+esc(r.months)+'" aria-label="Months"><span>mo</span></label></div></div>';
}
function segHTML(cls,attr,list,cur,labelOf){
  return '<div class="seg '+cls+'">'+list.map(function(v){var id=typeof v==="object"?v.id:v;var on=cur===id;return '<button type="button" data-'+attr+'="'+esc(id)+'" class="'+(on?"on":"")+'" aria-pressed="'+on+'">'+esc(labelOf?labelOf(v):v)+'</button>'}).join("")+'</div>';
}
function receiptsHTML(r){
  var ls=String(r.receipts||"").split(/\n+/).filter(Boolean);
  return ls.map(function(l,k){return '<li><a href="'+esc(l)+'" target="_blank" rel="noopener">File '+(k+1)+' ↗</a></li>'}).join("");
}
function crHTML(i){
  if(!canCR()) return "";
  var r=rec(i.n), v=crOf(i), sh=sheetCR(i), ch=r.cr&&r.cr!==sh;
  return '<div class="field cr-field" data-n="'+i.n+'"><span class="label">Clean or replace</span><div class="seg cr-seg">'+
    [["CLEAN","Clean"],["REPLACE","Replace"]].map(function(o){var on=v===o[0];return '<button type="button" data-cr="'+o[0]+'" class="'+(on?"on":"")+'" aria-pressed="'+on+'">'+o[1]+'</button>'}).join("")+'</div>'+
    '<span class="cr-src">'+(r.cr?(ch?'Changed'+(r.crBy?" by "+esc(r.crBy):"")+' · sheet says '+esc(i.tag||"blank")+'. Tap '+(v==="CLEAN"?"Clean":"Replace")+' again to undo.':'Confirmed'+(r.crBy?" by "+esc(r.crBy):"")+' · same as sheet'):'From the sheet: '+esc(i.tag||"not set"))+'</span></div>';
}
function groupCRHTML(u){
  if(!canCR()) return "";
  var vals=u.items.map(crOf), allC=vals.every(function(x){return x==="CLEAN"}), allR=vals.every(function(x){return x==="REPLACE"});
  return '<div class="group-cr"><span class="label">Clean or replace · set all '+u.items.length+'</span><div class="seg cr-seg">'+
    '<button type="button" data-crall="CLEAN" class="'+(allC?"on":"")+'" aria-pressed="'+allC+'">All clean</button>'+
    '<button type="button" data-crall="REPLACE" class="'+(allR?"on":"")+'" aria-pressed="'+allR+'">All replace</button></div>'+
    (u.items.some(function(i){return R[i.n]&&R[i.n].cr})?'<button type="button" class="cr-reset">Back to sheet values</button>':'')+'</div>';
}
function requiredHTML(i){
  var r=rec(i.n), m=costMeta(r.costType);
  var orig=i.loc&&normLoc(i.loc)===""?'<p class="cost-hint-line">Sheet says “'+esc(i.loc)+'”. Pick one of the four.</p>':"";
  return '<div class="required" data-n="'+i.n+'">'+
    '<div class="req-grid"><div class="field"><span class="label">Age</span>'+agePickerHTML(r)+'</div>'+
    '<div class="field"><span class="label">Condition at the time of the loss</span>'+segHTML("conds","cond",CONDS,r.cond)+'</div></div>'+
    '<div class="field"><span class="label">Cost type</span>'+segHTML("costs","cost",COSTS,r.costType,function(c){return c.label})+'<p class="cost-hint-line">'+(m?m.hint:"Choose a cost type.")+'</p></div>'+
    '<div class="field"><span class="label">Room / location</span>'+segHTML("locs","loc",LOCS,r.loc)+orig+'</div>'+
    '<div class="field attach-field"><span class="label">Attachments <span class="opt">(optional)</span></span>'+
    '<label class="upload"><input type="file" accept="image/*,application/pdf" multiple>'+
    '<span class="upload-ico"><svg viewBox="0 0 20 20"><path d="M10 13V4M6.5 7.5L10 4l3.5 3.5M4 16h12"/></svg></span>'+
    '<span><b>Add a photo, receipt, or estimate</b><small>Saved to a Drive folder for this item.</small></span></label>'+
    '<ul class="files">'+receiptsHTML(r)+'</ul></div></div>';
}
function purchaseHTML(i){
  if(!(eff(i).price>100)) return "";
  var r=rec(i.n), yrs='<option value="">Year</option><option'+(r.year==="Not sure"?" selected":"")+'>Not sure</option>';
  for(var y=2026;y>=1950;y--) yrs+='<option'+(String(y)===String(r.year)?' selected':'')+'>'+y+'</option>';
  return '<form class="details extras" data-n="'+i.n+'" novalidate>'+
    '<div class="details-head"><h3 class="details-title">Purchase details</h3><span class="details-why">Asked on items over $100. Skip what you don’t know. Saves as you type.</span></div>'+
    '<div class="grid2"><label class="field"><span class="label">Brand or make <span class="opt">(optional)</span></span><input name="brand" value="'+esc(r.brand)+'" placeholder="e.g. Hallmark"></label>'+
    '<label class="field"><span class="label">Model or serial <span class="opt">(optional)</span></span><input name="model" value="'+esc(r.model)+'" placeholder="If it’s on the item"></label></div>'+
    '<div class="grid2"><label class="field"><span class="label">Year bought <span class="opt">(optional)</span></span><select name="year">'+yrs+'</select></label>'+
    '<label class="field"><span class="label">Price paid <span class="opt">(optional)</span></span><span class="prefix"><span>$</span><input name="paid" inputmode="decimal" value="'+esc(r.paid)+'" placeholder="If you remember"></span></label></div>'+
    '<label class="field"><span class="label">Where it was bought <span class="opt">(optional)</span></span><input name="where" list="stores" value="'+esc(r.where)+'" placeholder="Store, website, or gift from…"></label>'+
    '<label class="field"><span class="label">Anything else</span><textarea name="pnote" placeholder="Optional">'+esc(r.pnote)+'</textarea></label></form>';
}
var EDITS=[
  {f:"editName",k:"name",label:"Item",type:"text"},
  {f:"editPrice",k:"price",label:"Price",type:"price"},
  {f:"editQty",k:"qty",label:"Qty",type:"text"},
  {f:"editDesc",k:"desc",label:"Description",type:"area"}
];
/* Column C is the LINE TOTAL for the whole quantity (C1 sums it directly). Qty text can be "3", "approx. 3", "2+", "1 lot". */
function qtyInfo(q){
  var t=String(q==null?"":q).trim(), m=t.match(/(\d+(?:\.\d+)?)/), n=m?Number(m[1]):NaN;
  var plain=/^\d+(\.0+)?$/.test(t), approx=!plain&&isFinite(n);
  var lot=/\b(lot|bundle|set|pair|box|bag|bin|tub|piece|strand|roll|pack)s?\b/i.test(t);
  return {t:t,n:isFinite(n)?n:null,plain:plain,approx:approx,lot:lot};
}
function priceParts(e){
  var q=qtyInfo(e.qty), tot=money(e.price);
  if(q.n!==null&&q.n<=0) return {big:tot,small:"for this line (qty "+q.t+")",line:tot+" for this line · qty is "+q.t,label:"Price — total for this line",hint:"Enter the total for this line."};
  if(q.plain&&q.n===1) return {big:tot,small:"for 1 item",line:tot+" for 1 item",label:"Price (1 item)",hint:"This item is qty 1, so this is its price."};
  if(q.plain&&q.n>1) return {big:tot,small:"total · "+q.n+" × "+money(e.price/q.n),line:money(e.price/q.n)+" each × "+q.n+" = "+tot+" total",label:"Price — total for all "+q.n,hint:"Enter the total for all "+q.n+", not the price of one."};
  if(q.n===1&&q.lot) return {big:tot,small:"for "+q.t,line:tot+" for "+q.t+" (whole lot)",label:"Price — total for "+q.t,hint:"Enter the total for the whole "+q.t.replace(/^1\s+/,"")+"."};
  return {big:tot,small:"total for all"+(q.t?" ("+q.t+")":""),line:tot+" total for all"+(q.t?" (qty "+q.t+")":"")+(q.approx&&q.n>1?" · about "+money(e.price/q.n)+" each":""),label:"Price — total for all"+(q.t?" ("+q.t+")":""),hint:"Enter the total for everything in this line, not the price of one."};
}
function shownVal(e,i,k){return k==="price"?priceParts(e).line:String(e[k]==null?"":e[k])}
function origVal(i,k){return k==="price"?money(i.price):String(i[k]==null?"":i[k])}
function editBlockHTML(i){
  var e=eff(i), r=rec(i.n);
  return '<div class="edits" data-n="'+i.n+'">'+EDITS.map(function(x){
    var edited=!!(r[x.f]!==""&&r[x.f]!=null);
    return '<div class="ef ef-'+x.k+(edited?" is-edited":"")+'" data-f="'+x.f+'"><span class="ef-k">'+(x.k==="price"?esc(priceParts(e).label):x.label)+'</span>'+
      '<button type="button" class="ef-v" aria-label="Edit '+x.label.toLowerCase()+'"><span class="ef-text">'+esc(shownVal(e,i,x.k))+'</span><svg class="ef-pen" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16l1-4 8-8 3 3-8 8-4 1zM11.5 5.5l3 3"/></svg></button>'+
      (edited?'<div class="ef-orig"><span class="edited-pill">edited</span><span class="ef-was">Original: '+esc(origVal(i,x.k))+'</span><button type="button" class="ef-revert">Revert</button></div>':'')+
      '</div>';
  }).join("")+'</div>';
}
function retakeHTML(i){
  if(!canRetake()) return "";
  var r=rec(i.n), on=r.retake==="yes";
  return '<div class="retake'+(on?" on":"")+'" data-n="'+i.n+'"><button type="button" class="retake-btn" aria-pressed="'+on+'">'+(on?"Hidden for retake · tap to unhide":"Hide for retake")+'</button>'+
    (on?'<input class="retake-note" maxlength="200" placeholder="What to reshoot (optional)" value="'+esc(r.retakeNote)+'">':'')+'</div>';
}
function detailHTML(i){
  var r=rec(i.n), e=eff(i);
  var h=crHTML(i)+retakeHTML(i)+editBlockHTML(i)+'<dl class="facts"><div><dt>Location</dt><dd>'+esc(r.loc||i.loc||"—")+'</dd></div><div><dt>Damage</dt><dd>'+esc(i.damage)+'</dd></div><div><dt>Item #</dt><dd>'+i.n+'</dd></div></dl>';
  var pp=priceParts(e);
  h+='<div class="buy"><div><div class="k">'+costHeading(r.costType)+'</div><div class="v">'+pp.big+(e.ePrice?' <span class="edited-pill">edited</span>':'')+'</div><div class="price-line">'+esc(pp.line)+'</div><div class="tax-note">Before sales tax</div></div>'+(i.buy?'<a href="'+esc(i.buy)+'" target="_blank" rel="noopener">Buy again ↗</a>':'<span class="none">Priced from a comparable item</span>')+'</div>';
  return h+requiredHTML(i)+purchaseHTML(i);
}
function flagHTML(i){
  var f=reasonsOf(i.n), r=rec(i.n);
  return '<div class="reasons" data-n="'+i.n+'"><p>What’s off?</p><div class="reason-list">'+REASONS.map(function(x,k){var on=f.indexOf(x)>-1;return '<button type="button" class="'+(k<2?"key ":"")+(on?"on":"")+'" aria-pressed="'+on+'">'+x+'</button>'}).join("")+'</div><textarea placeholder="Tell Admin what to change (optional)">'+esc(r.note)+'</textarea></div>';
}
function summaryLine(i){
  var r=rec(i.n), a=ageLabel(r), m=costMeta(r.costType);
  return (a||"Age needed")+" · "+(r.cond||"Condition needed")+" · "+(m?m.short:"Cost type needed");
}

/* ---------- cards ---------- */
var ICON_OK='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>';
var ICON_FLAG='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 17V3.5h8.5l-1.5 3.5 1.5 3.5H5"/></svg>';
function rowNode(i,u){
  var s=st(i.n), r=rec(i.n), e=eff(i);
  var li=el("li","row"+(s==="ok"?" is-ok":s==="flag"?" is-flag":"")+(hidden(i)?" is-retake":"")); li.dataset.n=i.n; li.tabIndex=-1;
  li.innerHTML='<div class="swipe-bg" aria-hidden="true"><span class="sw-l">'+ICON_OK+'<b>'+(s==="ok"?"Unapprove":"Approve")+'</b></span><span class="sw-r"><b>'+(s==="flag"?"Unflag":"Flag")+'</b>'+ICON_FLAG+'</span></div>'+
    '<div class="row-swipe"><div class="row-main">'+
      '<div class="marks"><button type="button" class="mark mark-ok" aria-pressed="'+(s==="ok")+'" aria-label="'+(s==="ok"?"Unapprove":"Approve")+' #'+i.n+'">'+ICON_OK+'</button>'+
      '<button type="button" class="mark mark-flag" aria-pressed="'+(s==="flag")+'" aria-label="'+(s==="flag"?"Unflag":"Flag")+' #'+i.n+'">'+ICON_FLAG+'</button></div>'+
      '<button type="button" class="row-open" aria-expanded="'+(!!openRows[i.n])+'"><span class="row-text"><span class="row-name">'+esc(e.name)+(anyEdit(i)?' <span class="edited-pill">edited</span>':'')+'</span>'+
      '<span class="row-sub">'+crTagHTML(i)+'<span class="qty">Qty '+esc(e.qty)+'</span><span class="state">'+(s?(s==="ok"?"Approved":"Flagged")+(r.reviewedBy?" · "+esc(r.reviewedBy):""):"")+'</span>'+
      '<span class="req-sum'+(ageLabel(r)?"":" missing")+'">'+esc(summaryLine(i))+'</span>'+(hidden(i)?'<span class="retake-tag">Retake'+(r.retakeNote?": "+esc(r.retakeNote):"")+'</span>':'')+'</span></span>'+
      '<span class="row-price">'+money(e.price)+'<small class="row-price-sub">'+esc(priceParts(e).small)+'</small></span><svg class="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 8l4 4 4-4"/></svg></button>'+
    '</div></div>';
  var det=el("div","row-detail"); det.hidden=!(openRows[i.n]||s==="flag");
  if(openRows[i.n]) det.innerHTML=detailHTML(i)+(s==="flag"?flagHTML(i):"")+'<p class="meta" data-meta="'+i.n+'">'+esc(metaLine(i.n))+'</p>';
  else if(s==="flag") det.innerHTML=flagHTML(i);
  li.appendChild(det);
  $(".row-open",li).addEventListener("click",function(){toggleRow(i,u,li)});
  $(".mark-ok",li).addEventListener("click",function(){toggleState([i.n],"ok")});
  $(".mark-flag",li).addEventListener("click",function(){toggleState([i.n],"flag")});
  swipe($(".row-main",li),li,[i.n]);
  return li;
}
function groupSummary(u){
  var ok=u.items.filter(function(i){return st(i.n)==="ok"}), fl=u.items.filter(function(i){return st(i.n)==="flag"});
  var left=u.items.length-ok.length-fl.length;
  if(ok.length===u.items.length) return '<p class="group-status all-ok">All '+u.items.length+' approved. This lot drops off Remaining the next time the list refreshes.</p>';
  if(!ok.length&&!fl.length) return "";
  var names=function(a){var n=a.map(function(i){return eff(i).name.split(/[,(]/)[0].trim()});return n.slice(0,4).join(", ")+(n.length>4?" +"+(n.length-4)+" more":"")};
  var parts=[];
  if(ok.length) parts.push('<span class="gs-ok"><b>'+ok.length+' approved</b>'+(ok.length<=4?": "+esc(names(ok)):"")+'</span>');
  if(fl.length) parts.push('<span class="gs-flag"><b>'+fl.length+' flagged</b>: '+esc(names(fl))+'</span>');
  if(left) parts.push('<span class="gs-left">'+left+' not reviewed</span>');
  return '<p class="group-status">'+parts.join('<span class="gs-dot"> · </span>')+'</p>';
}
function groupApplyHTML(u){
  return '<div class="group-apply"><div class="details-head"><h3 class="details-title">Set age and condition for all</h3><span class="details-why">You can change any one item afterward.</span></div>'+
    '<div class="req-grid"><div class="field"><span class="label">Age for this lot</span>'+agePickerHTML(u.tmp)+'</div>'+
    '<div class="field"><span class="label">Condition for this lot</span>'+segHTML("conds","cond",CONDS,u.tmp.cond)+'</div></div>'+
    '<button type="button" class="btn btn-quiet apply-all">Apply to all '+u.items.length+'</button></div>';
}
function groupRetakeHTML(u){
  if(!canRetake()) return "";
  var allH=u.items.every(hidden), some=u.items.some(hidden);
  var note=allH?(rec(u.items[0].n).retakeNote||""):"";
  return '<div class="retake group-retake'+(allH?" on":"")+'"><button type="button" class="retake-group-btn" aria-pressed="'+allH+'">'+(allH?"Whole group hidden for retake · tap to unhide":"Hide whole group for retake")+'</button>'+
    (some&&!allH?'<span class="retake-some">'+u.items.filter(hidden).length+' of '+u.items.length+' hidden</span>':'')+
    (allH?'<input class="retake-group-note" maxlength="200" placeholder="What to reshoot (optional)" value="'+esc(note)+'">':'')+'</div>';
}
function groupCard(u){
  var dk=deckOn(), solo=u.items.length===1;
  var items=u.items.filter(function(i){return view.items[i.n]}).sort(byOrder);
  var counted=u.items.filter(function(i){return filter==="retake"||!hidden(i)}), nLines=counted.length, total=counted.reduce(function(a,i){return a+eff(i).price},0), done=u.items.filter(function(i){return st(i.n)}).length;
  var allFlag=dk&&!solo&&items.length>1&&items.every(function(i){return st(i.n)==="flag"});
  var c=el("article","card group"+(u.items.every(hidden)?" is-retake":"")+(dk?" in-deck":"")+(dk&&solo?" solo":"")+(allFlag?" all-flag":"")); c.id=u.id;
  if(!u.tmp) u.tmp={cond:defaultCond(u.loc),years:"",months:""};
  var approvable=items.filter(function(i){return st(i.n)!=="flag"});
  var allApproved=approvable.length&&approvable.every(function(i){return st(i.n)==="ok"});
  var setAll=groupCRHTML(u)+groupApplyHTML(u)+groupRetakeHTML(u);
  var media='<div class="card-media">'+photoHTML(u)+
   '<div class="card-head"><p class="eyebrow">'+esc(u.loc||"Location needed")+' · #'+u.items[0].n+(u.items.length>1?"–"+u.items[u.items.length-1].n:"")+'</p><h2 class="card-title">'+esc(u.title)+'</h2><div class="group-state">'+done+' of '+u.items.length+' reviewed</div>'+
   '<div class="group-sum"><div><span class="k">'+(solo?"Total":"Group total")+'</span><span class="v">'+money(total)+'</span><span class="gs-note">'+(solo?"":"All "+nLines+" lines added up. ")+'Each line’s price already covers its qty.</span></div>'+(solo?'':'<div><span class="k">Lines</span><span class="v">'+nLines+'</span></div>')+'</div>'+
   (dk?(solo?'':'<details class="gset"><summary>Set for all '+u.items.length+': clean or replace, age, condition</summary>'+setAll+'</details>'):setAll)+'</div></div>';
  if(dk){var ok=allApproved?"Unapprove all":(solo?"Approve":"Approve all"), fl=allFlag||(solo&&st(u.items[0].n)==="flag")?"Unflag":(solo?"Flag":"Flag all");
    media='<div class="gswipe"><div class="swipe-bg" aria-hidden="true"><span class="sw-l">'+ICON_OK+'<b>'+ok+'</b></span><span class="sw-r"><b>'+fl+'</b>'+ICON_FLAG+'</span></div>'+media+'</div>';}
  c.innerHTML=media+(allFlag?groupFlagHTML(u):'');
  var ul=el("ul","rows"); items.forEach(function(i){ul.appendChild(rowNode(i,u))}); c.appendChild(ul);
  if(items.length<u.items.length) c.appendChild(el("p","group-hidden",(u.items.length-items.length)+" more in this lot are outside this view."));
  if(!(dk&&solo)) c.insertAdjacentHTML("beforeend",groupSummary(u));
  var ids=function(a){return a.map(function(i){return i.n})};
  var approveAll=function(){if(allApproved){clearState(ids(approvable));return} setState(ids(approvable),"ok"); if(dk&&!unitLeft(u)) setTimeout(deckAdvance,260)};
  var flagAll=function(){var a=ids(items); if(a.every(function(n){return st(n)==="flag"})) clearState(a); else {setState(a,"flag"); if(dk) setTimeout(function(){var r=$("#dkStage .group-reasons, #dkStage .row.is-flag .reasons");if(r)r.scrollIntoView({block:"center",behavior:REDUCED?"auto":"smooth"})},60)}};
  var foot=el("div","card-foot",'<button type="button" class="btn btn-ghost">'+(dk?(solo?(st(u.items[0].n)==="flag"?"Unflag":"Flag"):(allFlag?"Unflag all":"Flag all")):"Flag some")+'</button><button type="button" class="btn btn-primary'+(allApproved?" on":"")+'"'+(approvable.length?"":" disabled")+'>'+(allApproved?(dk&&solo?"Undo approval":"Undo all approvals"):(dk&&solo?"Approve":"Approve all "+approvable.length))+'</button>');
  foot.children[0].addEventListener("click",dk?flagAll:function(){toast("Tap the flag next to anything that’s off. Tap it again to unflag.",false)});
  foot.children[1].addEventListener("click",approveAll);
  c.appendChild(foot); c.appendChild(el("p","swipe-hint",dk?"Swipe the photo to approve or flag everything in it, or swipe one item. Right approves, left flags. Tap an item for details.":"Swipe an item right to approve, left to flag. Tap it for details."));
  wireUnit(c,u);
  if(dk){wireGroupFlag(c,u); var gs=$(".gswipe",c); swipe($(".card-media",gs),gs,ids(items),{ok:approveAll,flag:flagAll})}
  return c;
}
function singleCard(u){
  var i=u.items[0], s=st(i.n), r=rec(i.n), e=eff(i), m=costMeta(r.costType);
  var c=el("article","card single"+(s==="ok"?" is-ok":s==="flag"?" is-flag":"")+(hidden(i)?" is-retake":"")); c.id=u.id; c.dataset.n=i.n;
  c.innerHTML='<div class="card-media">'+photoHTML(u)+'<div>'+
   '<div class="card-head"><p class="eyebrow">'+esc(r.loc||"Location needed")+' · #'+i.n+'</p><h2 class="card-title">'+esc(e.name)+(anyEdit(i)?' <span class="edited-pill">edited</span>':'')+'</h2><div class="card-meta">'+crTagHTML(i)+'<span>Qty '+esc(e.qty)+'</span>'+(m?'<span class="cost-pill">'+m.short+'</span>':'')+'<span class="card-state">'+(s?(s==="ok"?"Approved":"Flagged")+(r.reviewedBy?" · "+esc(r.reviewedBy):""):"")+'</span></div></div>'+
   '<div class="body">'+detailHTML(i)+(s==="flag"?flagHTML(i):"")+'<p class="meta" data-meta="'+i.n+'">'+esc(metaLine(i.n))+'</p></div></div></div>';
  var foot=el("div","card-foot",'<button type="button" class="btn btn-ghost'+(s==="flag"?" on":"")+'" aria-pressed="'+(s==="flag")+'">'+ICON_FLAG+'<span>'+(s==="flag"?"Flagged":"Flag")+'</span></button><button type="button" class="btn btn-primary'+(s==="ok"?" on":"")+'" aria-pressed="'+(s==="ok")+'">'+ICON_OK+'<span>'+(s==="ok"?"Approved":"Approve")+'</span></button>');
  foot.children[0].addEventListener("click",function(){toggleState([i.n],"flag")});
  foot.children[1].addEventListener("click",function(){toggleState([i.n],"ok")});
  c.appendChild(foot);
  wireUnit(c,u);
  return c;
}
function cardFor(u){return (u.single&&!deckOn())?singleCard(u):groupCard(u)}
var lastTapN=null;
document.addEventListener("pointerdown",function(e){var r=e.target&&e.target.closest&&e.target.closest("[data-n]");lastTapN=r?r.dataset.n:null},true);
function anchorOf(card){
  var a=document.activeElement, r=a&&card.contains(a)&&a.closest("[data-n]");
  var n=r?r.dataset.n:lastTapN, el=n&&card.querySelector('.row[data-n="'+n+'"]');
  if(el){var t=el.getBoundingClientRect().top; if(t>-el.offsetHeight&&t<innerHeight) return {n:n,top:t}}
  return {n:null,top:card.getBoundingClientRect().top};
}
function refreshUnit(u){
  var old=document.getElementById(u.id); if(!old) return;
  var an=anchorOf(old), oldFig=$(".photo[data-photos]",old), oldImg=oldFig&&$("img",oldFig);
  var nu=cardFor(u), nf=$(".photo[data-photos]",nu);
  if(oldImg&&oldImg.src&&nf&&nf.dataset.photos===oldFig.dataset.photos){var cap=$("figcaption",nf); if(cap) $("figcaption",oldFig).textContent=cap.textContent; nf.replaceWith(oldFig)}
  old.replaceWith(nu); watchImgs(nu); bindPhotos(nu);
  var t=an.n&&nu.querySelector('.row[data-n="'+an.n+'"]'), now=(t||nu).getBoundingClientRect().top, d=now-an.top;
  if(Math.abs(d)>0.5){if(deckOn()) $("#dkStage").scrollTop+=d; else window.scrollBy(0,d)}
  if(deckOn()) deckHeader(); else updatePin();
}
/* expand / collapse one row in place: no re-render, no reorder, row stays put, slides open */
var REDUCED=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
function slideTo(det,mutate,done){
  var h0=det.hidden?0:det.offsetHeight; mutate(); var h1=det.hidden?0:det.scrollHeight;
  if(REDUCED||h0===h1){done&&done();return}
  var hide=false; if(det.hidden){det.hidden=false;hide=true}
  det.style.overflow="hidden"; det.style.height=h0+"px"; det.offsetHeight;
  det.style.transition="height .2s ease"; det.style.height=h1+"px";
  var fin=function(){det.removeEventListener("transitionend",fin);clearTimeout(tm);det.style.transition="";det.style.height="";det.style.overflow="";if(hide)det.hidden=true;done&&done();updatePin()};
  var tm=setTimeout(fin,260); det.addEventListener("transitionend",fin);
}
function detailFor(i){var s=st(i.n);return detailHTML(i)+(s==="flag"?flagHTML(i):"")+'<p class="meta" data-meta="'+i.n+'">'+esc(metaLine(i.n))+'</p>'}
function toggleRow(i,u,li){
  var open=!openRows[i.n]; openRows[i.n]=open;
  var det=$(".row-detail",li); $(".row-open",li).setAttribute("aria-expanded",open);
  var flagged=st(i.n)==="flag";
  if(open){slideTo(det,function(){det.innerHTML=detailFor(i);wireUnit(det,u);watchImgs(det);det.hidden=false})}
  else if(flagged){slideTo(det,function(){det.innerHTML=flagHTML(i);wireUnit(det,u)})}
  else {var h=det.offsetHeight;det.style.overflow="hidden";det.style.height=h+"px";det.offsetHeight;
    if(REDUCED){det.hidden=true;det.innerHTML="";det.style.height="";det.style.overflow="";updatePin();return}
    det.style.transition="height .2s ease";det.style.height="0px";
    var fin=function(){det.removeEventListener("transitionend",fin);clearTimeout(tm);det.hidden=true;det.innerHTML="";det.style.transition="";det.style.height="";det.style.overflow="";updatePin()};
    var tm=setTimeout(fin,260);det.addEventListener("transitionend",fin)}
}
/* pinned photo: while a group (with a row open) or a single item scrolls past, keep its photo at the top */
function topH(){var t=document.getElementById("top");return t?Math.max(0,t.getBoundingClientRect().bottom):0}
var pinEl=null, pinFor=null, pinQ=false;
function updatePin(){if(pinQ) return; pinQ=true; requestAnimationFrame(function(){pinQ=false;doPin()})}
function doPin(){
  if(!pinEl){pinEl=el("div","pin");pinEl.setAttribute("role","button");pinEl.tabIndex=0;pinEl.setAttribute("aria-label","View photo");pinEl.hidden=true;
    pinEl.innerHTML='<img alt=""><span class="pin-cap"></span>';document.body.appendChild(pinEl);
    var go=function(e){e.preventDefault();var c=pinFor&&document.getElementById(pinFor),f=c&&$(".photo[data-photos]",c);if(f)f.click()};
    pinEl.addEventListener("click",go);pinEl.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" ")go(e)})}
  var hdr=topH(), ph=Math.round(Math.min(innerHeight*(innerWidth<=860?0.32:0.36),innerWidth<=860?300:340)), hit=null;
  $$("#feed > .card").some(function(c){var r=c.getBoundingClientRect(); if(r.bottom<hdr) return false; if(r.top>hdr) return true;
    var f=$(".photo[data-photos]",c), im=f&&$("img",f); if(!im||!im.src) return true;
    var fr=f.getBoundingClientRect(), single=c.classList.contains("single"), anyOpen=single||!!$(".row-open[aria-expanded=true]",c);
    if(anyOpen&&fr.bottom<hdr+40&&r.bottom>hdr+ph+60) hit={c:c,r:r,im:im,f:f}; return true});
  if(!hit){if(!pinEl.hidden){pinEl.hidden=true;pinFor=null}return}
  if(innerWidth>860&&hit.c.classList.contains("single")){pinEl.hidden=true;return}  /* desktop singles already keep their photo beside the details */
  var pi=$("img",pinEl); if(pi.getAttribute("src")!==hit.im.src) pi.src=hit.im.src;
  $(".pin-cap",pinEl).textContent=($("figcaption",hit.f)||{}).textContent||"";
  pinEl.style.top=hdr+"px"; pinEl.style.left=hit.r.left+"px"; pinEl.style.width=hit.r.width+"px"; pinEl.style.height=ph+"px";
  pinFor=hit.c.id; pinEl.hidden=false;
}
window.addEventListener("scroll",updatePin,{passive:true}); window.addEventListener("resize",updatePin);
function unitOf(n){return byN[n]&&byN[n].unit}

/* ---------- approve / flag ---------- */
function snapshot(ns){var p={};ns.forEach(function(n){p[n]={status:rec(n).status}});return p}
function applyStatus(ns,status){
  var touched={};
  ns.forEach(function(n){var r=rec(n); r.status=status; if(status) r.reviewedBy=who; save(n); touched[unitOf(n).id]=unitOf(n)});
  Object.keys(touched).forEach(function(k){refreshUnit(touched[k])});
  updateCounts();
}
function setState(ns,s){
  if(!ns.length||viewOnly()) return; if(!who){askWho(function(){setState(ns,s)});return}
  lastUndo=snapshot(ns); applyStatus(ns,s==="ok"?"approved":"flagged");
  toast((s==="ok"?"Approved ":"Flagged ")+(ns.length>1?ns.length+" items":"#"+ns[0]),true);
}
function clearState(ns){
  if(!ns.length||viewOnly()) return; if(!who){askWho(function(){clearState(ns)});return}
  var was=st(ns[0]);
  lastUndo=snapshot(ns); applyStatus(ns,"");
  toast(ns.length>1?"Approvals cleared":(was==="flag"?"Unflagged #":"Unapproved #")+ns[0],true);
}
function toggleState(ns,s){if(ns.length&&ns.every(function(n){return st(n)===s})) clearState(ns); else setState(ns,s)}
var tt, toastFn=null; function toast(msg,undo,act){var t=$("#toast");$("#toastMsg").textContent=msg;$("#undo").hidden=!undo;var a=$("#toastAct");toastFn=act?act.fn:null;a.hidden=!act;if(act)a.textContent=act.label;t.hidden=false;clearTimeout(tt);tt=setTimeout(function(){t.hidden=true},act?6000:4000)}
$("#toastAct").addEventListener("click",function(){var f=toastFn;toastFn=null;$("#toast").hidden=true;if(f)f()});
$("#undo").addEventListener("click",function(){
  if(!lastUndo||viewOnly()) return; var u=lastUndo; lastUndo=null; $("#toast").hidden=true;
  var touched={}; Object.keys(u).forEach(function(n){rec(n).status=u[n].status; save(+n); touched[unitOf(+n).id]=unitOf(+n)});
  Object.keys(touched).forEach(function(k){refreshUnit(touched[k])}); updateCounts();
  if(deckOn()){var ns=Object.keys(u).map(Number); if(ns.length) deckTo(ns[0],"back")}
});

/* ---------- swipe with a label in the space behind the row ---------- */
function swipe(handle,row,ns,cb){
  if(viewOnly()) return;
  var x0=null,y0=0,dx=0,lock=null,TH=90,bg=$(".swipe-bg",row);
  handle.addEventListener("touchstart",function(e){x0=e.touches[0].clientX;y0=e.touches[0].clientY;dx=0;lock=null;handle.style.transition="none"},{passive:true});
  handle.addEventListener("touchmove",function(e){
    if(x0===null) return;
    var mx=e.touches[0].clientX-x0,my=e.touches[0].clientY-y0;
    if(lock===null&&(Math.abs(mx)>8||Math.abs(my)>8)) lock=Math.abs(mx)>Math.abs(my)?"x":"y";
    if(lock!=="x") return;
    dx=mx; handle.style.transform="translateX("+dx+"px)";
    var p=Math.min(1,Math.abs(dx)/TH);
    row.classList.toggle("sw-ok",dx>0); row.classList.toggle("sw-flag",dx<0); row.classList.toggle("sw-armed",Math.abs(dx)>=TH);
    if(bg){bg.style.setProperty("--sw",p.toFixed(2));}
  },{passive:true});
  handle.addEventListener("touchend",function(){
    handle.style.transition="";handle.style.transform="";row.classList.remove("sw-ok","sw-flag","sw-armed"); if(bg) bg.style.removeProperty("--sw");
    if(lock==="x"){if(dx>=TH){if(cb)cb.ok();else toggleState(ns,"ok")} else if(dx<=-TH){if(cb)cb.flag();else toggleState(ns,"flag")}}
    x0=null;
  });
}

/* ---------- wiring inside one card ---------- */
function bindAgeTo(root,r,onChange,onType){
  $$(".age-chip",root).forEach(function(b){b.addEventListener("click",function(){
    var c=AGE_CHIPS.filter(function(x){return x.id===b.dataset.age})[0], on=chipFromAge(r)===c.id;
    if(on){r.years="";r.months=""} else {r.years=String(c.y)}
    onChange();
  })});
  var yrs=$(".age-exact .yrs",root), mos=$(".age-exact .mos",root);
  if(yrs) yrs.addEventListener("input",function(){r.years=yrs.value.replace(/\D/g,"");var ch=chipFromAge(r);$$(".age-chip",root).forEach(function(x){x.classList.toggle("on",x.dataset.age===ch)});onType&&onType()});
  if(mos) mos.addEventListener("input",function(){r.months=mos.value.replace(/\D/g,"");onType&&onType()});
}
function segToggle(root,sel,attr,r,key,after){
  $$(sel+" button",root).forEach(function(b){b.addEventListener("click",function(){var v=b.dataset[attr]; r[key]=(r[key]===v)?"":v; after()})});
}
function wireUnit(c,u){
  if(viewOnly()){
    $$(".dk-actions button,.group-cr button,.cr-seg button,.retake button,.retake input,.required button,.required input,.required textarea,.reasons button,.reasons textarea,.details input,.details select,.details textarea,.group-apply button,.group-apply input,.ef-v,.ef-revert,.card-foot button,.mark",c).forEach(function(x){x.disabled=true;x.setAttribute("aria-disabled","true")});
    return;
  }
  if(isAdmin()){
    $$(".retake[data-n]",c).forEach(function(box){var n=+box.dataset.n, r=rec(n);
      $(".retake-btn",box).addEventListener("click",function(){r.retake=r.retake==="yes"?"":"yes";save(n);refreshUnit(u);updateCounts();toast(r.retake?"Hidden for retake. Alex and Jordan won’t see #"+n+".":"Unhidden #"+n,false)});
      var ni=$(".retake-note",box); if(ni) ni.addEventListener("input",function(){r.retakeNote=ni.value;save(n,900)});
    });
    $$(".group-retake",c).forEach(function(box){
      $(".retake-group-btn",box).addEventListener("click",function(){var allH=u.items.every(hidden);u.items.forEach(function(i){var r=rec(i.n);r.retake=allH?"":"yes";save(i.n)});refreshUnit(u);updateCounts();toast(allH?"Group unhidden":"Group hidden for retake. Alex and Jordan won’t see these "+u.items.length+" items.",false)});
      var gi=$(".retake-group-note",box); if(gi) gi.addEventListener("input",function(){u.items.forEach(function(i){rec(i.n).retakeNote=gi.value;save(i.n,900)})});
    });
  }
  $$(".required",c).forEach(function(box){
    var n=+box.dataset.n, r=rec(n);
    var grid=$(".req-grid",box);
    bindAgeTo(grid,r,function(){save(n);refreshUnit(u)},function(){save(n,900)});
    segToggle(box,".conds","cond",r,"cond",function(){save(n);refreshUnit(u)});
    segToggle(box,".costs","cost",r,"costType",function(){save(n);refreshUnit(u)});
    segToggle(box,".locs","loc",r,"loc",function(){save(n);refreshUnit(u)});

    var file=$("input[type=file]",box);
    if(file) file.addEventListener("change",function(e){uploadFiles(n,u,Array.prototype.slice.call(e.target.files),box)});
  });
  $$(".cr-field[data-n]",c).forEach(function(box){var n=+box.dataset.n, r=rec(n);
    $$(".cr-seg button",box).forEach(function(b){b.addEventListener("click",function(){var v=b.dataset.cr,i=byN[n];
      if(crOf(i)===v&&r.cr){r.cr="";toast("#"+n+" back to the sheet value ("+(i.tag||"not set")+").",false)} else if(crOf(i)!==v){r.cr=v} else return;
      save(n);refreshUnit(u)})});
  });
  $$(".group-cr",c).forEach(function(box){
    $$("[data-crall]",box).forEach(function(b){b.addEventListener("click",function(){var v=b.dataset.crall, allOn=u.items.every(function(i){return crOf(i)===v});
      u.items.forEach(function(i){var r=rec(i.n),nv=allOn?"":v; if(nv&&nv===sheetCR(i)&&!r.cr) return; if((r.cr||"")!==nv){r.cr=nv;save(i.n)}});
      refreshUnit(u);toast(allOn?"Group back to the sheet values.":"All "+u.items.length+" set to "+(v==="CLEAN"?"clean":"replace")+".",false)})});
    var rs=$(".cr-reset",box); if(rs) rs.addEventListener("click",function(){u.items.forEach(function(i){var r=rec(i.n);if(r.cr){r.cr="";save(i.n)}});refreshUnit(u);toast("Group back to the sheet values.",false)});
  });
  $$(".group-apply",c).forEach(function(box){
    bindAgeTo(box,u.tmp,function(){refreshUnit(u)});
    segToggle(box,".conds","cond",u.tmp,"cond",function(){refreshUnit(u)});
    $(".apply-all",box).addEventListener("click",function(){
      if(!who){askWho();return}
      u.items.forEach(function(i){var r=rec(i.n); r.cond=u.tmp.cond; r.years=u.tmp.years; r.months=u.tmp.months; save(i.n)});
      refreshUnit(u); toast("Age and condition applied to all "+u.items.length+" items.",false);
    });
  });
  $$(".details.extras",c).forEach(function(f){var n=+f.dataset.n, r=rec(n);
    f.addEventListener("submit",function(e){e.preventDefault()});
    ["brand","model","paid","where","pnote"].forEach(function(k){if(f[k]) f[k].addEventListener("input",function(){r[k]=f[k].value;save(n,900)})});
    if(f.year) f.year.addEventListener("change",function(){r.year=f.year.value;save(n)});
  });
  $$(".reasons[data-n]",c).forEach(function(box){var n=+box.dataset.n, r=rec(n);
    $$(".reason-list button",box).forEach(function(b){b.addEventListener("click",function(){
      var a=reasonsOf(n), k=a.indexOf(b.textContent); if(k>-1) a.splice(k,1); else a.push(b.textContent);
      r.reasons=a.join("; "); var on=k<0; b.classList.toggle("on",on); b.setAttribute("aria-pressed",on); save(n);
    })});
    $("textarea",box).addEventListener("input",function(e){r.note=e.target.value;save(n,900)});
  });
  $$(".edits",c).forEach(function(box){var n=+box.dataset.n, i=byN[n], r=rec(n);
    $$(".ef",box).forEach(function(ef){
      var f=ef.dataset.f, x=EDITS.filter(function(z){return z.f===f})[0];
      var rv=$(".ef-revert",ef); if(rv) rv.addEventListener("click",function(){r[f]="";save(n);refreshUnit(u);toast("Reverted to the original "+x.label.toLowerCase()+".",false)});
      $(".ef-v",ef).addEventListener("click",function(){
        var e=eff(i), cur=x.k==="price"?String(e.price):String(e[x.k]);
        var inp=x.type==="area"?el("textarea","ef-in"):el("input","ef-in");
        if(x.type==="price"){inp.inputMode="decimal"} inp.value=cur;
        var wrap=el("div","ef-edit"); wrap.appendChild(inp);
        if(x.type==="price"){var pp=priceParts(e),qi=qtyInfo(e.qty),hint=el("p","ef-hint",esc(pp.hint)); wrap.appendChild(hint);
          if(qi.n>1) inp.addEventListener("input",function(){var v=Number(inp.value.replace(/[$,\s]/g,""));hint.textContent=pp.hint+(isFinite(v)&&v>0?" That’s "+(qi.plain?"":"about ")+money(v/qi.n)+" each.":"")});
          inp.setAttribute("aria-label",pp.label);}
        if(x.k==="qty"){wrap.appendChild(el("p","ef-hint","The price is the total for all of them. If the count changes, update the price too."))}
        var bar=el("div","ef-btns",'<button type="button" class="btn btn-quiet ef-save">Save</button><button type="button" class="btn btn-ghost ef-cancel">Cancel</button>'); wrap.appendChild(bar);
        $(".ef-v",ef).replaceWith(wrap); inp.focus(); if(inp.select) inp.select();
        var done=false;
        function commit(){
          if(done) return; done=true;
          var v=inp.value.trim(), orig=x.k==="price"?i.price:String(i[x.k]==null?"":i[x.k]);
          if(x.type==="price"){
            if(v===""){r[f]=""} else {var num=Number(v.replace(/[$,\s]/g,"")); if(!isFinite(num)||num<0){done=false;toast("Enter a price like 24.95",false);inp.focus();return} num=Math.round(num*100)/100; r[f]=(num===orig)?"":num.toFixed(2)}
          } else { r[f]=(v===""||v===orig)?"":v }
          save(n); refreshUnit(u);
        }
        function cancel(){if(done) return; done=true; refreshUnit(u)}
        inp.addEventListener("keydown",function(e){if(e.key==="Escape"){e.preventDefault();cancel()} else if(e.key==="Enter"&&(x.type!=="area"||e.metaKey||e.ctrlKey)){e.preventDefault();commit()}});
        $(".ef-save",bar).addEventListener("mousedown",function(e){e.preventDefault()});
        $(".ef-cancel",bar).addEventListener("mousedown",function(e){e.preventDefault()});
        $(".ef-save",bar).addEventListener("click",commit);
        $(".ef-cancel",bar).addEventListener("click",cancel);
        inp.addEventListener("blur",function(){setTimeout(commit,120)});
      });
    });
  });
}

/* ---------- receipts ---------- */
function fileToB64(file){
  return new Promise(function(res,rej){
    if(/^image\//.test(file.type)&&!/gif|svg/.test(file.type)){
      var img=new Image(), url=URL.createObjectURL(file);
      img.onload=function(){var m=2400,s=Math.min(1,m/Math.max(img.width,img.height)),cv=document.createElement("canvas");cv.width=Math.round(img.width*s);cv.height=Math.round(img.height*s);cv.getContext("2d").drawImage(img,0,0,cv.width,cv.height);URL.revokeObjectURL(url);res({b64:cv.toDataURL("image/jpeg",.85).split(",")[1],mime:"image/jpeg",name:file.name.replace(/\.[^.]+$/,"")+".jpg"})};
      img.onerror=function(){URL.revokeObjectURL(url);plain()};
      img.src=url;
    } else plain();
    function plain(){var fr=new FileReader();fr.onload=function(){res({b64:String(fr.result).split(",")[1],mime:file.type||"application/octet-stream",name:file.name})};fr.onerror=rej;fr.readAsDataURL(file)}
  });
}
function uploadFiles(n,u,files,box){
  if(viewOnly()) return;
  if(!who){askWho();return}
  var list=$(".files",box);
  files.reduce(function(p,file){
    return p.then(function(){
      var li=el("li","uploading","Uploading "+esc(file.name)+"…"); list.appendChild(li); inflight++; setSaveState();
      return fileToB64(file).then(function(f){return apiPost({action:"upload",n:n,who:who,name:f.name,mime:f.mime,b64:f.b64})})
        .then(function(j){rec(n).receipts=j.receipts; li.remove()})
        .catch(function(e){li.className="upload-failed";li.textContent="Couldn’t upload "+file.name+": "+e.message})
        .then(function(){inflight--;setSaveState()});
    });
  },Promise.resolve()).then(function(){refreshUnit(u)});
}

/* ---------- list rendering (in pages, so 1,500 items stay fast) ---------- */
var sentinel=null;
function render(){
  var feed=$("#feed"); feed.innerHTML=""; shown=0;
  if(deckOn()){updateCounts();deckBuild();return}
  if(!blocks.length){
    var m={remaining:["All caught up","Everything in this view has been reviewed. Switch to All to look again."],approved:["Nothing approved yet","Approved items show up here."],flagged:["Nothing flagged","Items you flag show up here so Admin can fix them."],retake:["Nothing hidden","Items you hide for a retake show up here."],notinphoto:["Nothing flagged as not in the photo","Items flagged “Not in this photo” show up here."],all:["No items","Try a different location."]}[filter||"all"];
    feed.appendChild(el("div","empty","<h3>"+m[0]+"</h3><p>"+m[1]+"</p>"));
  }
  more();
  updateCounts();
}
function more(){
  var feed=$("#feed"); if(sentinel) sentinel.remove();
  var end=Math.min(blocks.length,shown+PAGE);
  for(;shown<end;shown++){var c=cardFor(blocks[shown].u); feed.appendChild(c); watchImgs(c); bindPhotos(c)}
  if(shown<blocks.length){
    sentinel=el("div","more",'<button type="button" class="btn btn-ghost">Show more ('+(blocks.length-shown)+' left in this view)</button>');
    feed.appendChild(sentinel); $("button",sentinel).addEventListener("click",more);
    if(io){var so=new IntersectionObserver(function(es){if(es[0].isIntersecting){so.disconnect();more()}},{rootMargin:"900px 0px"}); so.observe(sentinel)}
  }
}
function updateCounts(){
  var pool=all.filter(function(i){return !hidden(i)});
  var c={remaining:0,approved:0,flagged:0,all:pool.length,retake:all.length-pool.length,notinphoto:pool.filter(notInPhoto).length},t={ok:0,flag:0,left:0,all:0};
  pool.forEach(function(i){var s=st(i.n),p=eff(i).price;t.all+=p;if(s==="ok"){c.approved++;t.ok+=p}else if(s==="flag"){c.flagged++;t.flag+=p}else{c.remaining++;t.left+=p}});
  $$("[data-c]").forEach(function(e){e.textContent=c[e.dataset.c]});
  $("#leftCount").textContent=c.remaining;$("#dockLeft").textContent=c.remaining;$("#totalCount").textContent=pool.length;
  var p=pool.length?Math.floor((pool.length-c.remaining)/pool.length*100):0;$("#pct").textContent=p+"% done";$("#bar").style.width=p+"%";
  $("#tApproved").textContent=money(t.ok);$("#tFlagged").textContent=money(t.flag);$("#tLeft").textContent=money(t.left);$("#tAll").textContent=money(t.all);
  $("#tAllLabel").textContent="All "+pool.length.toLocaleString()+" items";
  var rc=$('.chip[data-filter="retake"]'); if(rc) rc.hidden=!canRetake();
  var nc=$('.chip[data-filter="notinphoto"]'); if(nc) nc.hidden=!isAdmin();
  if(typeof deckOn==="function"&&deckOn()) deckHeader();
}
function reView(){computeView();render();window.scrollTo(0,0)}
/* ---------- phones: one photo group at a time ("deck") ---------- */
var MQ=window.matchMedia?matchMedia("(max-width:600px)"):{matches:false,addListener:function(){}};
var DK={seq:[],pos:0};
function deckOn(){return MQ.matches&&localStorage.getItem("fd.mode")!=="list"}
function applyMode(){
  var on=deckOn(); document.body.classList.toggle("deck-mode",on); $("#deck").hidden=!on;
  if(!on) document.body.classList.remove("deck-menu");
  $("#modeToggle").textContent=on?"Show as a list":"Show one photo at a time";
  if(!all.length) return;
  if(on){$("#feed").innerHTML="";deckBuild()} else if(!$("#feed .card")) render();
}
function deckBuild(){
  DK.seq=blocks.map(function(b){return b.u}); var want=localStorage.getItem("fd.deckU"), k=-1;
  DK.seq.some(function(u,j){if(u.id===want){k=j;return true}});
  DK.pos=k>=0?k:Math.min(DK.pos,Math.max(0,DK.seq.length-1)); deckRender(false);
}
function unitLeft(u){return u.items.filter(function(i){return view.items[i.n]&&!hidden(i)&&!st(i.n)}).length}
function deckHeader(){
  if(!$("#deck")) return;
  var n=DK.seq.length, pool=all.filter(function(i){return !hidden(i)}), done=pool.filter(function(i){return st(i.n)}).length;
  $("#dkCount").innerHTML=n?'Photo '+(DK.pos+1).toLocaleString()+' of '+n.toLocaleString()+' <span class="dk-sub">· '+done.toLocaleString()+' of '+pool.length.toLocaleString()+' items done</span>':"Nothing in this view";
  $("#dkBar").style.width=(pool.length?done/pool.length*100:0)+"%";
  $("#dkWho").textContent=who==="view"?"View only":(who||"Who?");
  $("#dkPrev").disabled=DK.pos<=0; $("#dkSkip").disabled=$("#dkNext").disabled=DK.pos>=n-1;
}
function deckRender(keep){
  var stg=$("#dkStage"); if(!stg) return;
  var u=DK.seq[DK.pos];
  if(!u){stg.innerHTML='<div class="empty"><h3>Nothing here</h3><p>Nothing in this view. Open the menu to change what’s shown.</p></div>';deckHeader();return}
  var top=stg.scrollTop, old=$(".card",stg), oldFig=old&&old.id===u.id&&$(".photo[data-photos]",old), oldImg=oldFig&&$("img",oldFig);
  var c=cardFor(u), nf=$(".photo[data-photos]",c);
  if(oldImg&&oldImg.src&&nf){nf.replaceWith(oldFig)}
  stg.innerHTML=""; stg.appendChild(c); watchImgs(c); bindPhotos(c);
  stg.scrollTop=keep?top:0; localStorage.setItem("fd.deckU",u.id); deckHeader();
}
function deckGo(k,how){
  if(k<0||k>=DK.seq.length) return false;
  DK.pos=k; deckRender(false);
  var c=$("#dkStage .card"); if(c&&!REDUCED&&how){c.classList.add(how==="back"?"in-back":"in-next");setTimeout(function(){c.classList.remove("in-back","in-next")},260)}
  return true;
}
function deckNextUnreviewed(){for(var k=DK.pos+1;k<DK.seq.length;k++) if(unitLeft(DK.seq[k])) return deckGo(k,"next"); return false}
function deckAdvance(){if(!deckNextUnreviewed())deckGo(DK.pos+1,"next")}
function deckTo(n,how){var u=unitOf(n),k=DK.seq.indexOf(u);if(k<0)return false;if(k===DK.pos){deckRender(true);return true}return deckGo(k,how)}
$("#dkPrev").addEventListener("click",function(){if(!deckGo(DK.pos-1,"back"))toast("This is the first photo in this view.",false)});
$("#dkSkip").addEventListener("click",function(){var u=DK.seq[DK.pos],l=u?unitLeft(u):0; if(deckGo(DK.pos+1,"next")&&l) toast("Skipped. "+(l===1?"That item stays":"Those "+l+" items stay")+" in Remaining.",false)});
$("#dkNext").addEventListener("click",function(){if(!deckNextUnreviewed()){if(!deckGo(DK.pos+1,"next"))toast("That’s the last photo in this view.",false)}});
$("#dkMenu").addEventListener("click",function(){var o=!document.body.classList.contains("deck-menu");document.body.classList.toggle("deck-menu",o);this.setAttribute("aria-expanded",o);this.textContent=o?"Close":"Menu"});
$("#menuDone").addEventListener("click",function(){document.body.classList.remove("deck-menu");$("#dkMenu").setAttribute("aria-expanded","false");$("#dkMenu").textContent="Menu"});
$("#dkWho").addEventListener("click",function(){if(PRIV){$("#switchWho").click()}else{whoThen=null;$("#whoModal").hidden=false}});
$("#modeToggle").addEventListener("click",function(){localStorage.setItem("fd.mode",deckOn()?"list":"deck");$("#menuDone").click();applyMode();window.scrollTo(0,0)});
/* group flag form, shown in the orange area when every item in the photo is flagged */
function groupFlagHTML(u){
  var its=u.items, has=function(x){return its.every(function(i){return reasonsOf(i.n).indexOf(x)>-1})};
  var notes=its.map(function(i){return rec(i.n).note||""}), same=notes.every(function(x){return x===notes[0]});
  return '<div class="reasons group-reasons"><p>What’s off with this photo? <span class="opt">Applies to all '+its.length+'</span></p><div class="reason-list">'+REASONS.map(function(x,k){var on=has(x);return '<button type="button" class="'+(k<2?"key ":"")+(on?"on":"")+'" aria-pressed="'+on+'">'+x+'</button>'}).join("")+'</div><textarea placeholder="Short note for Admin (optional)">'+esc(same?notes[0]:"")+'</textarea></div>';
}
function wireGroupFlag(c,u){
  var box=$(".group-reasons",c); if(!box||viewOnly()) return;
  $$(".reason-list button",box).forEach(function(b){b.addEventListener("click",function(){var x=b.textContent,on=!b.classList.contains("on");
    u.items.forEach(function(i){var a=reasonsOf(i.n),k=a.indexOf(x);if(on&&k<0)a.push(x);if(!on&&k>-1)a.splice(k,1);rec(i.n).reasons=a.join("; ");save(i.n)});
    b.classList.toggle("on",on);b.setAttribute("aria-pressed",on)})});
  $("textarea",box).addEventListener("input",function(e){var v=e.target.value;u.items.forEach(function(i){rec(i.n).note=v;save(i.n,900)})});
}
(MQ.addEventListener?function(f){MQ.addEventListener("change",f)}:function(f){MQ.addListener(f)})(function(){applyMode()});


/* ---------- controls ---------- */
$$(".chip").forEach(function(b){b.addEventListener("click",function(){
  if(b.classList.contains("on")){filter="";$$(".chip").forEach(function(x){x.classList.remove("on");x.setAttribute("aria-selected","false")})}
  else {filter=b.dataset.filter;$$(".chip").forEach(function(x){x.classList.toggle("on",x===b);x.setAttribute("aria-selected",x===b)})}
  reView();
})});
$("#sort").addEventListener("change",function(e){sortBy=e.target.value;captureOrder();reView()});
$("#loc").addEventListener("change",function(e){locF=e.target.value;reView()});
$("#by").addEventListener("change",function(e){byF=e.target.value;reView()});
function setWho(w){
  who=w; localStorage.setItem("fd.who",w);
  $$(".who button").forEach(function(x){var on=x.dataset.who===w;x.classList.toggle("on",on);x.setAttribute("aria-checked",on)});
  var priv=PRIV&&(w==="Admin"||w==="view");
  $(".who").hidden=priv; $("#whoPriv").hidden=!priv;
  if(priv){$("#whoPrivName").textContent=w==="view"?"View only":"Admin";}
  document.body.classList.toggle("view-only",viewOnly());
  $$("#whoModal [data-priv]").forEach(function(x){x.hidden=!PRIV});
  if(!viewOnly()) Object.keys(failed).forEach(function(n){saveNow(+n)});
  if($("#dkWho")) $("#dkWho").textContent=w==="view"?"View only":(w||"Who?");
}
$$(".who button").forEach(function(b){b.addEventListener("click",function(){var was=viewOnly();setWho(b.dataset.who);if(was&&all.length)render()})});
var whoThen=null;
function askWho(then){if(viewOnly())return;whoThen=then||null;$("#whoModal").hidden=false}
$$("#whoModal [data-pick]").forEach(function(b){b.addEventListener("click",function(){setWho(b.dataset.pick);$("#whoModal").hidden=true;if((filter==="retake"||filter==="notinphoto")&&!isAdmin()){filter="remaining";$$(".chip").forEach(function(x){var on=x.dataset.filter==="remaining";x.classList.toggle("on",on);x.setAttribute("aria-selected",on)})}if(all.length){computeView();render()}var t=whoThen;whoThen=null;if(t)t()})});
$("#switchWho").addEventListener("click",function(){whoThen=null;$$("#whoModal [data-priv]").forEach(function(x){x.hidden=!PRIV});$("#whoModal").hidden=false});
function checkKey(){
  var q=new URLSearchParams(location.search), k=q.get("k");
  if(!k||!(window.crypto&&crypto.subtle)) return Promise.resolve();
  q.delete("k"); history.replaceState(null,"",location.pathname+(q.toString()?"?"+q:"")+location.hash);
  return crypto.subtle.digest("SHA-256",new TextEncoder().encode(k)).then(function(buf){
    var hex=Array.prototype.map.call(new Uint8Array(buf),function(x){return("0"+x.toString(16)).slice(-2)}).join("");
    if(KEYH[hex]){PRIV=true;localStorage.setItem("fd.p","1");who=KEYH[hex];localStorage.setItem("fd.who",who)}
  }).catch(function(){});
}
$("#nextBtn").addEventListener("click",function go(){
  var r=$$(".row:not(.is-ok):not(.is-flag), .single:not(.is-ok):not(.is-flag)")[0];
  if(r){r.scrollIntoView({behavior:"smooth",block:"center"});return}
  if(shown<blocks.length){more();go()} else toast("Nothing unreviewed in this view.",false);
});
var dl=el("datalist");dl.id="stores";["Hallmark store","Amazon","Walmart","Target","Party City","Hobby Lobby","Home Depot","Pottery Barn","Kohl’s","Gift","Estate sale or antique shop"].forEach(function(s){var o=document.createElement("option");o.value=s;dl.appendChild(o)});document.body.appendChild(dl);
window.addEventListener("beforeunload",function(e){if(inflight||Object.keys(failed).length||Object.keys(pendingTimers).some(function(k){return pendingTimers[k]})){e.preventDefault();e.returnValue=""}});

/* ---------- load ---------- */
function buildUnits(items){
  all=items; byN={}; groups=[]; singles=[];
  var by={}, order=[];
  items.forEach(function(i){byN[i.n]=i; var k=i.photos[0]||("n"+i.n); if(!by[k]){by[k]=[];order.push(k)} by[k].push(i)});
  order.forEach(function(k){
    var its=by[k].sort(function(a,b){return a.n-b.n}), ph=[];
    its.forEach(function(i){i.photos.forEach(function(p){if(ph.indexOf(p)<0) ph.push(p)})});
    var lc={}; its.forEach(function(i){var l=normLoc(i.loc); if(l) lc[l]=(lc[l]||0)+1});
    var loc=Object.keys(lc).sort(function(a,b){return lc[b]-lc[a]})[0]||"";
    var u={id:"u-"+its[0].n,items:its,photos:ph,loc:loc,single:its.length===1,alt:its[0].name,
      title:its.length===1?its[0].name:its.length+" items in this photo"};
    its.forEach(function(i){i.unit=u});
    (u.single?singles:groups).push(u);
  });
}
function load(){
  var q=new URLSearchParams(location.search);
  return checkKey().then(function(){ setWho(who||""); if(!who) localStorage.removeItem("fd.who"); return fetch("config.json",{cache:"no-store"}).then(function(r){return r.ok?r.json():{}}).catch(function(){return {}})}).then(function(cfg){
    API=q.get("api")||cfg.apiUrl||"";
    PHOTO_BASE=cfg.photoBase||"";
    if(!API) throw new Error("not-connected");
    return apiGet({action:"data"});
  }).then(function(d){
    if(!d.ok) throw new Error(d.error||"Couldn’t read the sheet");
    API_V=d.version||1;
    buildUnits(d.items);
    R={}; Object.keys(d.review||{}).forEach(function(n){var r=d.review[n]; if(byN[n]) R[n]=r});
    $("#loadNote").innerHTML='Live from the inventory sheet · '+all.length.toLocaleString()+' items · read '+new Date(d.generatedAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+' · <span id="saveState" class="save-state ok">All changes saved</span>';
    applyMode(); captureOrder(); computeView(); render();
    if(!who) askWho();
  }).catch(function(e){
    var msg=e.message==="not-connected"?"The review site isn’t connected to the sheet yet. Admin needs to finish the one-time Google setup.":"Couldn’t load the inventory: "+esc(e.message)+". Reload to try again.";
    $("#loadNote").textContent=msg; $("#feed").innerHTML='<div class="empty"><h3>Not loaded</h3><p>'+msg+'</p></div>';
  });
}

/* Photo lightbox: pinch / wheel / buttons / drag / double-tap, close with X, Esc, or swipe down. */
/* Photo lightbox: pinch / wheel / buttons / drag / double-tap, close with X, Esc, or swipe down. */
(function photoViewer(){
  var root=$("#lightbox"), stage=$(".lb-stage",root), img=$("img",stage);
  var zLabel=$(".lb-zoom-label",root);
  var MIN=1, MAX=5, scale=1, tx=0, ty=0;
  var pts={}, lastTap=0, lastTapX=0, lastTapY=0, pinch0=null, swipeY0=null, moved=false;

  function apply(){ img.style.transform="translate("+tx+"px,"+ty+"px) scale("+scale+")"; if(zLabel) zLabel.textContent=Math.round(scale*10)/10+"×"; }
  function reset(){ scale=1; tx=0; ty=0; apply(); stage.style.transform=""; stage.style.opacity=""; }
  function zoomAt(ns, cx, cy){
    ns=Math.max(MIN, Math.min(MAX, ns));
    var k=ns/scale;
    tx=cx-k*(cx-tx);
    ty=cy-k*(cy-ty);
    scale=ns;
    if(scale===MIN){ tx=0; ty=0; }
    apply();
  }
  function stagePt(e){
    var r=stage.getBoundingClientRect();
    return {x:e.clientX-r.left-r.width/2, y:e.clientY-r.top-r.height/2};
  }
  var list=[], idx=0;
  function show(k){
    idx=(k+list.length)%list.length; reset();
    var id=list[idx]; img.removeAttribute("src");
    var small=photoCache[id+":800"];
    if(small) small.then(function(u){ if(list[idx]===id && !img.dataset.full) img.src=u; });
    img.dataset.full="";
    photo(id,2000).then(function(u){ if(list[idx]===id){ img.src=u; img.dataset.full="1"; } }).catch(function(){});
    var c=$(".lb-count",root); if(c) c.textContent=list.length>1?(idx+1)+" / "+list.length:"";
    $$(".lb-nav",root).forEach(function(b){b.hidden=list.length<2});
  }
  function openFrom(fig){
    list=(fig.dataset.photos||"").split(",").filter(Boolean); if(!list.length) return;
    var im=$("img",fig); img.alt=im&&im.alt||"";
    root.hidden=false;
    document.body.classList.add("lb-open");
    show(0);
    $(".lb-close",root).focus();
  }
  function close(){
    root.hidden=true;
    document.body.classList.remove("lb-open");
    img.removeAttribute("src");
    pts={}; pinch0=null; swipeY0=null;
  }
  window.bindPhotos=function(scope){
    $$(".photo[data-photos]",scope).forEach(function(fig){
      if(fig.dataset.bound) return; fig.dataset.bound="1";
      var go=function(e){ e.preventDefault(); openFrom(fig); };
      fig.addEventListener("click",go);
      fig.addEventListener("keydown",function(e){ if(e.key==="Enter"||e.key===" ") go(e); });
    });
  };
  $(".lb-close",root).addEventListener("click",close);
  $(".lb-prev",root).addEventListener("click",function(){show(idx-1)});
  $(".lb-next",root).addEventListener("click",function(){show(idx+1)});
  document.addEventListener("keydown",function(e){ if(root.hidden||list.length<2) return; if(e.key==="ArrowLeft") show(idx-1); if(e.key==="ArrowRight") show(idx+1); });
  root.addEventListener("click",function(e){ if(e.target===root) close(); });
  document.addEventListener("keydown",function(e){ if(!root.hidden && e.key==="Escape"){ e.preventDefault(); close(); } });
  $(".lb-zoom-in",root).addEventListener("click",function(){ zoomAt(scale*1.4,0,0); });
  $(".lb-zoom-out",root).addEventListener("click",function(){ zoomAt(scale/1.4,0,0); });
  stage.addEventListener("wheel",function(e){
    if(root.hidden) return;
    e.preventDefault();
    var p=stagePt(e);
    zoomAt(scale*(e.deltaY<0?1.12:1/1.12), p.x, p.y);
  },{passive:false});
  function ptrCount(){ return Object.keys(pts).length; }
  function dist(a,b){ var dx=a.x-b.x, dy=a.y-b.y; return Math.sqrt(dx*dx+dy*dy); }
  function mid(a,b){ return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}; }
  stage.addEventListener("pointerdown",function(e){
    if(root.hidden) return;
    stage.setPointerCapture(e.pointerId);
    pts[e.pointerId]={x:e.clientX,y:e.clientY};
    moved=false;
    if(ptrCount()===1){
      swipeY0=scale<=1.02?e.clientY:null;
      var now=Date.now();
      if(now-lastTap<300 && Math.abs(e.clientX-lastTapX)<24 && Math.abs(e.clientY-lastTapY)<24){
        var p=stagePt(e);
        if(scale>1.05) zoomAt(1,0,0); else zoomAt(Math.min(MAX,2.5), p.x, p.y);
        lastTap=0;
      } else { lastTap=now; lastTapX=e.clientX; lastTapY=e.clientY; }
    } else {
      swipeY0=null;
      var ids=Object.keys(pts);
      var a=pts[ids[0]], b=pts[ids[1]];
      var m=mid(a,b), r=stage.getBoundingClientRect();
      pinch0={d:dist(a,b), s:scale, x:m.x-r.left-r.width/2, y:m.y-r.top-r.height/2, tx:tx, ty:ty};
    }
  });
  stage.addEventListener("pointermove",function(e){
    if(root.hidden || !pts[e.pointerId]) return;
    var prev=pts[e.pointerId];
    pts[e.pointerId]={x:e.clientX,y:e.clientY};
    if(ptrCount()>=2 && pinch0){
      var ids=Object.keys(pts);
      var a=pts[ids[0]], b=pts[ids[1]];
      var d=dist(a,b);
      if(pinch0.d>0) zoomAt(pinch0.s*(d/pinch0.d), pinch0.x, pinch0.y);
      e.preventDefault();
      moved=true;
      return;
    }
    var dx=e.clientX-prev.x, dy=e.clientY-prev.y;
    if(Math.abs(dx)+Math.abs(dy)>3) moved=true;
    if(scale>1.02){
      tx+=dx; ty+=dy; apply();
    } else if(swipeY0!=null){
      var pull=e.clientY-swipeY0;
      if(pull>0){ stage.style.transform="translateY("+pull+"px)"; stage.style.opacity=String(Math.max(.35,1-pull/400)); }
    }
  });
  function endPtr(e){
    if(!pts[e.pointerId]) return;
    delete pts[e.pointerId];
    if(ptrCount()<2) pinch0=null;
    if(ptrCount()===0){
      var pull=0;
      if(swipeY0!=null) pull=(e.clientY||0)-swipeY0;
      stage.style.transform=""; stage.style.opacity="";
      if(swipeY0!=null && pull>110) close();
      swipeY0=null;
    }
  }
  stage.addEventListener("pointerup",endPtr);
  stage.addEventListener("pointercancel",endPtr);
  stage.addEventListener("pointerdown",function(){ stage.style.cursor="grabbing"; });
  stage.addEventListener("pointerup",function(){ stage.style.cursor=""; });
})();

load();
})();
