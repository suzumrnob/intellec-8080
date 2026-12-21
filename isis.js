// ISIS-II 互換レイヤ（オリジナル実装）
// プログラムが 0040H を CALL したときに、C=機能番号・DE=パラメータ表 を受け取り JavaScript で処理する。
// ISIS-II 本体（Intel 社のコード）は含まない。
function makeIsis(env){
const {mem,cpu,term,kbd,wr}=env;
const H=Asm8080.hex;
const say=s=>{for(const ch of s)term.put(ch.charCodeAt(0)&127)};
const sayln=s=>say(s+'\r\n');
const $=i=>document.getElementById(i);
// ===== 仮想ディスク =====
const DRV=[{label:':F0:',kind:'ハードディスク 10MB',en:'10MB HARD DISK',blocks:81920},{label:':F1:',kind:'8インチ倍密度フロッピー',en:'8" DD FLOPPY',blocks:4004},{label:':F2:',kind:'8インチ倍密度フロッピー',en:'8" DD FLOPPY',blocks:4004}];
const MAXFILES=200;
let disks=DRV.map(()=>new Map());
const blk=n=>Math.ceil(n/128)+1;
function used(d){let u=0;for(const f of disks[d].values())u+=blk(f.data.length);return u}
// IndexedDB に保存（ブラウザを閉じても残る）
let db=null;const saveT={};
function idbOpen(){return new Promise((res,rej)=>{const r=indexedDB.open('intellec-8080',1);r.onupgradeneeded=()=>r.result.createObjectStore('disks');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function idbGet(k){return new Promise(res=>{try{const q=db.transaction('disks').objectStore('disks').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>res(undefined)}catch(e){res(undefined)}})}
function idbPut(k,v){try{db.transaction('disks','readwrite').objectStore('disks').put(v,k)}catch(e){}}
function save(d){clearTimeout(saveT[d]);saveT[d]=setTimeout(()=>{if(db)idbPut(d,[...disks[d]].map(([n,f])=>({n,d:f.data,a:f.attr})))},300);renderDisk()}
async function loadDisks(){let seeded=false;
try{db=await idbOpen();for(let d=0;d<DRV.length;d++){const v=await idbGet(d);if(v)disks[d]=new Map(v.map(f=>[f.n,{data:new Uint8Array(f.d),attr:f.a||{}}]))}seeded=(await idbGet('seeded'))===2}catch(e){db=null}
if(!seeded){seed();if(db)idbPut('seeded',2)}
renderDisk()}
// ===== ファイル名 =====
const SPECIAL=['CI','CO','TI','TO','VI','VO','LP','BB','HP','HR'];
function parsePath(s){let i=0,dev=0;s=s||'';
const m=/^:([A-Za-z0-9]{2}):/.exec(s);
if(m){const d=m[1].toUpperCase();i=m[0].length;
if(/^F[0-9]$/.test(d)){dev=+d[1];if(dev>=DRV.length)return{err:5}}
else if(SPECIAL.includes(d))return{special:d,len:i};else return{err:5}}
const r=/^([A-Za-z0-9]{1,6})(?:\.([A-Za-z0-9]{0,3}))?/.exec(s.slice(i));
if(!r)return{err:i?23:4};
const nx=s[i+r[0].length];if(nx&&/[A-Za-z0-9.]/.test(nx))return{err:4};
const name=r[1].toUpperCase(),ext=(r[2]||'').toUpperCase();
return{dev,name,ext,key:name+(ext?'.'+ext:''),len:i+r[0].length}}
function memStr(a,n=40){let s='';for(let i=0;i<n;i++){const c=mem[(a+i)&0xffff];if(c===0)break;s+=String.fromCharCode(c&127)}return s}
const fullName=p=>p.special?':'+p.special+':':DRV[p.dev].label+p.key;
// ===== エラー =====
const EMSG={1:'NO FREE BUFFER',2:'AFTN DOES NOT SPECIFY OPEN FILE',3:'TOO MANY OPEN FILES',4:'INCORRECTLY SPECIFIED FILE',5:'UNRECOGNIZED DEVICE NAME',6:'ATTEMPT TO WRITE TO INPUT FILE',7:'DISK FULL',8:'ATTEMPT TO READ FROM OUTPUT FILE',9:'DIRECTORY FULL',10:'NOT ON SAME DISK',11:'FILE ALREADY EXISTS',12:'FILE IS ALREADY OPEN',13:'NO SUCH FILE',14:'WRITE PROTECTED',16:'BAD LOAD FORMAT',17:'NOT A DISK FILE',18:'ILLEGAL ISIS COMMAND',19:'SEEK ON NON-DISK FILE',20:'BACK SEEK TOO FAR',21:'CAN NOT RESCAN',22:'ILLEGAL ACCESS MODE',23:'MISSING FILENAME',27:'ILLEGAL SEEK MODE',32:'CAN NOT DELETE OPEN FILE',33:'ILLEGAL SYSTEM CALL',35:'SEEK PAST EOF'};
const emsg=n=>'ERROR '+n+(EMSG[n]?': '+EMSG[n]:'');
// ===== 状態 =====
let state='off';// off / cli / prog
let files={};// aftn -> {dev,key,f,pos,mode,special}
const ci={line:'',pos:0};let edit='';let confirmFn=null;
let consIn=null,consOut=null;// CONSOL の切り替え先
function closeAll(){files={};consIn=null;consOut=null}
// ===== 1行入力（行編集つき）=====
function pollLine(){
while(kbd.length){const c=kbd.shift();
if(c===13){say('\r\n');const l=edit;edit='';return l}
if(c===8||c===127){if(edit.length){edit=edit.slice(0,-1);say('\b \b')}continue}
if(c===0x18){while(edit.length){edit=edit.slice(0,-1);say('\b \b')}continue}
if(c===3&&state==='prog'){say('^C');abort();return null}
if(c>=32&&c<127&&edit.length<120){edit+=String.fromCharCode(c);term.put(c)}}
return null}
// コンソール入力 (AFTN 1) の1行を用意する
function ciReady(){if(ci.pos<ci.line.length)return true;
if(consIn){if(consIn.pos<consIn.data.length){let e=consIn.data.indexOf(10,consIn.pos);if(e<0)e=consIn.data.length-1;ci.line=String.fromCharCode(...consIn.data.subarray(consIn.pos,e+1));consIn.pos=e+1;ci.pos=0;say(ci.line.replace(/\r?\n$/,'')+'\r\n');return true}consIn=null}
const l=pollLine();if(l===null)return false;ci.line=l+'\r\n';ci.pos=0;return true}
function conOut(bytes){if(consOut&&consOut.f){appendFile(consOut,bytes);return}for(const b of bytes)term.put(b)}
function appendFile(o,bytes){const f=o.f;const nd=new Uint8Array(Math.max(f.data.length,o.pos+bytes.length));nd.set(f.data);nd.set(bytes,o.pos);f.data=nd;o.pos+=bytes.length;save(o.dev)}
// ===== メモリ読み込み（OMF-80 絶対形式 / Intel HEX）=====
function parseHex(text){const out=new Map();let entry=null;for(const line of text.split(/\r?\n/)){const l=line.trim();if(!l.startsWith(':'))continue;
const n=parseInt(l.substr(1,2),16),a=parseInt(l.substr(3,4),16),t=parseInt(l.substr(7,2),16);if(isNaN(n)||isNaN(a))return null;
if(t===1){if(a)entry=a;break}if(t!==0)continue;for(let i=0;i<n;i++){const v=parseInt(l.substr(9+i*2,2),16);if(isNaN(v))return null;out.set((a+i)&0xffff,v)}}
return{bytes:out,entry}}
function parseObj(data){const out=new Map();let entry=null,i=0,ok=false;
while(i+3<=data.length){const t=data[i],len=data[i+1]|data[i+2]<<8;if(len<1||i+3+len>data.length)return null;
let s=0;for(let k=i;k<i+3+len;k++)s+=data[k];if(s&255)return null;
const r=data.subarray(i+3,i+3+len-1);
if(t===0x06){const off=r[1]|r[2]<<8;for(let k=3;k<r.length;k++)out.set((off+k-3)&0xffff,r[k]);ok=true}
else if(t===0x04){if(r.length>=4)entry=r[2]|r[3]<<8;ok=true}
else if(t===0x0e)break;
i+=3+len}
return ok?{bytes:out,entry}:null}
function loadImage(data,bias){let img=null;
if(data[0]===0x3a)img=parseHex(new TextDecoder('latin1').decode(data));else img=parseObj(data);
if(!img)return{err:16};
for(const[a,b]of img.bytes)wr((a+bias)&0xffff,b);
return{entry:img.entry===null?null:(img.entry+bias)&0xffff,bytes:img.bytes}}
function makeObj(bytes,entry,name){const rec=(t,body)=>{const len=body.length+1;const r=[t,len&255,len>>8,...body];let s=0;r.forEach(b=>s+=b);r.push((-s)&255);return r};
const out=[];const nm=[...(name||'MODULE').slice(0,31)].map(c=>c.charCodeAt(0));
out.push(...rec(0x02,[nm.length,...nm,0,0]));
const addrs=[...bytes.keys()].sort((a,b)=>a-b);let i=0;
while(i<addrs.length){const st=addrs[i];const d=[bytes.get(st)];i++;while(i<addrs.length&&addrs[i]===st+d.length&&d.length<1000){d.push(bytes.get(addrs[i]));i++}out.push(...rec(0x06,[0,st&255,st>>8,...d]))}
const e=(entry||0)&0xffff;out.push(...rec(0x04,[1,0,e&255,e>>8]));out.push(...rec(0x0e,[]));
return new Uint8Array(out)}
// ===== ファイル操作（共通）=====
function getFile(p){return disks[p.dev].get(p.key)}
function putFile(p,data,attr){const d=disks[p.dev];const old=d.get(p.key);
if(old&&old.attr.W)return 14;
if(!old&&d.size>=MAXFILES)return 9;
if(used(p.dev)-(old?blk(old.data.length):0)+blk(data.length)>DRV[p.dev].blocks)return 7;
d.set(p.key,{data,attr:old?old.attr:(attr||{})});save(p.dev);return 0}
function isOpen(p){return Object.values(files).some(o=>!o.special&&o.dev===p.dev&&o.key===p.key)}
// ===== システムコール =====
const w=a=>mem[a&0xffff]|mem[(a+1)&0xffff]<<8;
const sw=(a,v)=>{if(!a)return;wr(a&0xffff,v&255);wr((a+1)&0xffff,(v>>8)&255)};
function syscall(){const fn=cpu.c,p=cpu.de,P=i=>w(p+i*2);let st=0,statPtr=0;
switch(fn){
case 0:{// OPEN aftn$p, file$p, access, echo, status$p
statPtr=P(4);const acc=P(2),pa=parsePath(memStr(P(1)));
if(pa.err){st=pa.err;break}if(acc<1||acc>3){st=22;break}
if(pa.special){const d=pa.special;
if(['CI','TI','VI','HR'].includes(d)&&acc!==1){st=6;break}
if(['CO','TO','VO','LP','HP'].includes(d)&&acc===1){st=8;break}
if(d==='CI'||d==='TI'||d==='VI'){sw(P(0),1);break}if(d==='CO'||d==='TO'||d==='VO'){sw(P(0),0);break}}
let n=2;while(files[n])n++;if(n>7){st=3;break}
if(pa.special){files[n]={special:pa.special,mode:acc};sw(P(0),n);break}
if(isOpen(pa)){st=12;break}
let f=getFile(pa);
if(acc===1&&!f){st=13;break}
if(acc!==1&&f&&f.attr.W){st=14;break}
if(acc===2||!f){const e=putFile(pa,new Uint8Array(0));if(e){st=e;break}f=getFile(pa)}
files[n]={dev:pa.dev,key:pa.key,f,pos:0,mode:acc};sw(P(0),n);break}
case 1:{// CLOSE aftn, status$p
statPtr=P(1);const a=P(0);if(a===0||a===1)break;if(!files[a]){st=2;break}delete files[a];break}
case 2:{// DELETE file$p, status$p
statPtr=P(1);const pa=parsePath(memStr(P(0)));if(pa.err){st=pa.err;break}if(pa.special){st=17;break}
const f=getFile(pa);if(!f){st=13;break}if(f.attr.W){st=14;break}if(isOpen(pa)){st=32;break}disks[pa.dev].delete(pa.key);save(pa.dev);break}
case 3:{// READ aftn, buffer$p, count, actual$p, status$p
statPtr=P(4);const a=P(0),buf=P(1),cnt=P(2);
if(a===1){if(!ciReady())return'wait';const n=Math.min(cnt,ci.line.length-ci.pos);for(let i=0;i<n;i++)wr((buf+i)&0xffff,ci.line.charCodeAt(ci.pos+i));ci.pos+=n;sw(P(3),n);break}
const o=files[a];if(a===0||!o){st=a===0?8:2;sw(P(3),0);break}
if(o.special){if(o.special==='HR'){let n=0;while(n<cnt&&env.reader.length){wr((buf+n)&0xffff,env.reader.shift());n++}sw(P(3),n)}else sw(P(3),0);if(!['BB','HR'].includes(o.special))st=8;break}
if(o.mode===2){st=8;sw(P(3),0);break}
const d=o.f.data,n=Math.max(0,Math.min(cnt,d.length-o.pos));for(let i=0;i<n;i++)wr((buf+i)&0xffff,d[o.pos+i]);o.pos+=n;sw(P(3),n);break}
case 4:{// WRITE aftn, buffer$p, count, status$p
statPtr=P(3);const a=P(0),buf=P(1),cnt=P(2);const bytes=Uint8Array.from({length:cnt},(_,i)=>mem[(buf+i)&0xffff]);
if(a===0){conOut(bytes);break}if(a===1){st=6;break}
const o=files[a];if(!o){st=2;break}
if(o.special){if(o.special==='LP')env.lp(bytes);else if(o.special==='HP')env.punch(bytes);else if(o.special==='BB'){}else if(['CO','TO','VO'].includes(o.special))conOut(bytes);else st=6;break}
if(o.mode===1){st=6;break}
if(used(o.dev)+blk(o.pos+cnt)-blk(o.f.data.length)>DRV[o.dev].blocks){st=7;break}
appendFile(o,bytes);break}
case 5:{// SEEK aftn, mode, block$p, byte$p, status$p
statPtr=P(4);const o=files[P(0)];const m=P(1),bp=P(2),yp=P(3);
if(!o){st=P(0)<2?19:2;break}if(o.special){st=19;break}
const off=w(bp)*128+w(yp),len=o.f.data.length;let np=o.pos;
if(m===0){sw(bp,o.pos>>7);sw(yp,o.pos&127);break}
else if(m===1){np=o.pos-off;if(np<0){np=0;st=20}}
else if(m===2)np=off;else if(m===3)np=o.pos+off;else if(m===4)np=len;else{st=27;break}
if(np>len){if(o.mode===1){np=len;st=35}else{const nd=new Uint8Array(np);nd.set(o.f.data);o.f.data=nd;save(o.dev)}}
o.pos=np;break}
case 6:{// LOAD file$p, bias, switch, entry$p, status$p
statPtr=P(4);const pa=parsePath(memStr(P(0)));if(pa.err){st=pa.err;break}if(pa.special){st=17;break}
const f=getFile(pa);if(!f){st=13;break}const r=loadImage(f.data,P(1));if(r.err){st=r.err;break}
sw(P(3),r.entry||0);
if(P(2)===1&&r.entry!==null){sw(statPtr,0);cpu.pc=r.entry;return'jump'}break}
case 7:{// RENAME old$p, new$p, status$p
statPtr=P(2);const a=parsePath(memStr(P(0))),b=parsePath(memStr(P(1)));
if(a.err||b.err){st=a.err||b.err;break}if(a.special||b.special){st=17;break}if(a.dev!==b.dev){st=10;break}
const f=getFile(a);if(!f){st=13;break}if(f.attr.W){st=14;break}if(getFile(b)){st=11;break}if(isOpen(a)){st=12;break}
disks[a.dev].delete(a.key);disks[b.dev].set(b.key,f);save(a.dev);break}
case 8:{// CONSOL ci$p, co$p, status$p
statPtr=P(2);const a=parsePath(memStr(P(0))),b=parsePath(memStr(P(1)));if(a.err||b.err){st=a.err||b.err;break}
if(a.special)consIn=null;else{const f=getFile(a);if(!f){st=13;break}consIn={data:f.data,pos:0};ci.line='';ci.pos=0}
if(b.special)consOut=null;else{let f=getFile(b);if(!f){const e=putFile(b,new Uint8Array(0));if(e){st=e;break}f=getFile(b)}else f.data=new Uint8Array(0);consOut={dev:b.dev,f,pos:0}}break}
case 9:exitProg();return'exit';
case 10:{// ATTRIB file$p, attrib, on/off, status$p
statPtr=P(3);const pa=parsePath(memStr(P(0)));if(pa.err){st=pa.err;break}if(pa.special){st=17;break}
const f=getFile(pa);if(!f){st=13;break}const k='ISWF'[P(1)];if(!k){st=33;break}f.attr[k]=P(2)?1:0;save(pa.dev);break}
case 11:{// RESCAN aftn, status$p
statPtr=P(1);if(P(0)===1)ci.pos=0;else st=21;break}
case 12:{// ERROR errnum, status$p
statPtr=P(1);sayln('');sayln(emsg(P(0))+'  USER PC '+H(w(cpu.sp)-3&0xffff,4));break}
case 13:{// WHOCON aftn, buffer$p
const s=P(0)===0?':CO: ':':CI: ';for(let i=0;i<5;i++)wr((P(1)+i)&0xffff,s.charCodeAt(i));break}
case 14:{// SPATH file$p, info$p, status$p
statPtr=P(2);const pa=parsePath(memStr(P(0)));if(pa.err){st=pa.err;break}const b=P(1);
for(let i=0;i<12;i++)wr((b+i)&0xffff,0);
if(pa.special){wr(b,SPECIAL.indexOf(pa.special)+10);break}
wr(b,pa.dev);[...pa.name].forEach((c,i)=>wr((b+1+i)&0xffff,c.charCodeAt(0)));[...pa.ext].forEach((c,i)=>wr((b+7+i)&0xffff,c.charCodeAt(0)));wr((b+10)&0xffff,3);wr((b+11)&0xffff,pa.dev===0?4:3);break}
default:st=33}
sw(statPtr,st);cpu.pc=cpu.pop();cpu.cycles+=60;return'ok'}
// ===== プログラムの開始と終了 =====
function startProg(entry,line,tailPos){ci.line=line;ci.pos=tailPos;cpu.halt=false;cpu.sp=0xf780;cpu.push(0);cpu.pc=entry;state='prog';env.status('ISIS-II: プログラム実行中 ('+H(entry,4)+'H)  Ctrl+C で中断')}
function exitProg(){closeAll();state='cli';cpu.halt=false;say('\r\n');prompt();env.status('ISIS-II: コマンド待ち')}
function abort(){closeAll();state='cli';say('\r\n');prompt();env.status('ISIS-II: 中断しました')}
function prompt(){say('-')}
function boot(){closeAll();state='cli';edit='';ci.line='';ci.pos=0;confirmFn=null;
for(let a=0xf7e0;a<=0xf7ff;a++)wr(a,0);wr(0xf7e2,0x80);wr(0xf7e3,0xf7);
if(env.monSym()){const b=env.monSym().get('BRKENT');wr(0x38,0xc3);wr(0x39,b&255);wr(0x3a,b>>8)}
wr(0,0xc3);wr(1,0);wr(2,0);wr(0x40,0xc9);
term.clear();sayln('ISIS-II COMPATIBLE CLI V1.0  (ORIGINAL, NOT INTEL CODE)');
sayln(':F0: 10MB HARD DISK  :F1: :F2: 8" DD FLOPPY   TYPE HELP');sayln('');prompt();env.status('ISIS-II: コマンド待ち')}
// ===== CLI =====
function cliTick(){if(state!=='cli')return;const line=pollLine();if(line===null)return;
if(confirmFn){const f=confirmFn;confirmFn=null;f(line.trim().toUpperCase());if(state==='cli'&&!confirmFn)prompt();return}
try{runCommand(line)}catch(e){const m=String(e);sayln(/^(ERROR|USAGE)/.test(m)?m:'ERROR: '+m)}if(state==='cli'&&!confirmFn)prompt()}
function toks(s){return s.trim().toUpperCase().split(/\s+/).filter(Boolean)}
function needPath(s){const p=parsePath(s);if(p.err)throw emsg(p.err)+(s?' ('+s+')':'');return p}
function txt(f){return new TextDecoder().decode(f.data)}
function printBytes(d){for(const b of d)term.put(b)}
// アセンブラのエラー文をコンソール用の英語にする
function enMsg(m){const t=[['不明な命令','UNKNOWN INSTRUCTION'],['オペランド数','WRONG NUMBER OF OPERANDS'],['未定義のシンボル','UNDEFINED SYMBOL'],['シンボルの二重定義','DUPLICATE SYMBOL'],['8ビット','VALUE OUT OF RANGE'],['レジスタ','BAD REGISTER'],['前方参照','FORWARD REFERENCE NOT ALLOWED'],['文字定数','BAD CHARACTER CONSTANT'],['数値','BAD NUMBER'],['括弧','MISSING PARENTHESIS'],['RST','RST MUST BE 0-7'],['EQU','EQU NEEDS A LABEL']];const h=t.find(x=>m.includes(x[0]));const tail=(/: ([\x20-\x7e]+)$/.exec(m)||[])[1];return(h?h[1]:'SYNTAX ERROR')+(tail?': '+tail:'')}
const CMDS={
HELP(){['DIR [n|:Fn:] [I]        LIST FILES','COPY a TO b             COPY FILE (b MAY BE :Fn:, :CO:, :LP:)','TYPE f                  SHOW TEXT FILE','DELETE f [f...]         DELETE FILES','RENAME a TO b           RENAME FILE','ATTRIB f [I1|S1|W1|F1|..0]  SHOW/SET ATTRIBUTES','FORMAT :Fn:             ERASE ALL FILES ON DRIVE','ASM f.ASM               ASSEMBLE -> f.HEX f.LST','PLM80 f.PLM             COMPILE PL/M-80 -> f (PROGRAM) f.LST','HEXOBJ a.HEX TO b [START(addr)]  HEX -> LOADABLE OBJECT','OBJHEX a TO b.HEX       OBJECT -> HEX','DEBUG [f]               LOAD AND ENTER MONITOR (G 0 = BACK)','name [args]             RUN PROGRAM :F0:name OR :Fn:name','CTRL+C STOPS A RUNNING PROGRAM'].forEach(sayln)},
DIR(a){let d=0,inv=false;for(const t of a){if(/^[0-9]$/.test(t))d=+t;else if(/^:F[0-9]:$/.test(t))d=+t[2];else if(t==='I')inv=true;else throw emsg(4)}
if(d>=DRV.length)throw emsg(5);
sayln('DIRECTORY OF '+DRV[d].label+'  ('+DRV[d].en+')');sayln('NAME  .EXT    BLKS   LENGTH ATTR');
let n=0;for(const[k,f]of[...disks[d]].sort((x,y)=>x[0]<y[0]?-1:1)){if(f.attr.I&&!inv)continue;const[nm,ex='']=k.split('.');
sayln(nm.padEnd(6)+' '+ex.padEnd(3)+String(blk(f.data.length)).padStart(8)+String(f.data.length).padStart(9)+' '+['I','S','W','F'].filter(x=>f.attr[x]).join(''));n++}
sayln(String(used(d)).padStart(6)+'/'+DRV[d].blocks+' BLOCKS USED, '+n+' FILES')},
TYPE(a){if(!a[0])throw emsg(23);const p=needPath(a[0]);const f=getFile(p);if(!f)throw emsg(13)+' ('+fullName(p)+')';printBytes(f.data);sayln('')},
COPY(a){const i=a.indexOf('TO');if(i!==1||a.length<3)throw'USAGE: COPY a TO b';const s=needPath(a[0]);if(s.special)throw emsg(17);const f=getFile(s);if(!f)throw emsg(13)+' ('+fullName(s)+')';
let dp;const m=/^:F([0-9]):$/.exec(a[2]);if(m){dp=parsePath(a[2]+s.key)}else dp=needPath(a[2]);
if(dp.special){if(['CO','TO','VO'].includes(dp.special)){printBytes(f.data);sayln('');return}if(dp.special==='LP'){env.lp(f.data);sayln('COPIED TO :LP:');return}if(dp.special==='HP'){env.punch(f.data);sayln('COPIED TO :HP:');return}if(dp.special==='BB')return;throw emsg(17)}
if(dp.dev===s.dev&&dp.key===s.key)throw emsg(11);const e=putFile(dp,new Uint8Array(f.data));if(e)throw emsg(e);sayln('COPIED '+fullName(s)+' TO '+fullName(dp))},
DELETE(a){if(!a.length)throw emsg(23);for(const t of a){const p=needPath(t);const f=getFile(p);if(!f){sayln(fullName(p)+', '+EMSG[13]);continue}if(f.attr.W){sayln(fullName(p)+', '+EMSG[14]);continue}disks[p.dev].delete(p.key);save(p.dev);sayln(fullName(p)+', DELETED')}},
RENAME(a){if(a.length!==3||a[1]!=='TO')throw'USAGE: RENAME a TO b';const s=needPath(a[0]),d=needPath(a[2]);if(s.dev!==d.dev)throw emsg(10);const f=getFile(s);if(!f)throw emsg(13);if(f.attr.W)throw emsg(14);if(getFile(d))throw emsg(11);disks[s.dev].delete(s.key);disks[d.dev].set(d.key,f);save(s.dev);sayln('RENAMED')},
ATTRIB(a){if(!a[0])throw emsg(23);const p=needPath(a[0]);const f=getFile(p);if(!f)throw emsg(13);for(const t of a.slice(1)){const m=/^([ISWF])([01])$/.exec(t);if(!m)throw emsg(4);f.attr[m[1]]=+m[2]}if(a.length>1)save(p.dev);
sayln(fullName(p)+'  '+['I','S','W','F'].map(x=>x+(f.attr[x]?'1':'0')).join(' '))},
FORMAT(a){const m=/^:F([0-9]):$/.exec(a[0]||'');if(!m||+m[1]>=DRV.length)throw'USAGE: FORMAT :Fn:';const d=+m[1];
say('ALL FILES ON '+DRV[d].label+' WILL BE ERASED. CONTINUE (Y/N)? ');confirmFn=ans=>{if(ans==='Y'){disks[d]=new Map();save(d);sayln('FORMAT COMPLETE')}else sayln('CANCELLED')}},
ASM(a){if(!a[0])throw emsg(23);const p=needPath(a[0]);const f=getFile(p);if(!f)throw emsg(13)+' ('+fullName(p)+')';
const r=Asm8080.assemble(txt(f));const base={dev:p.dev,name:p.name};
const lst=Asm8080.listingText(r)+'\n\nERRORS: '+r.errors.length+'\n'+r.errors.map(e=>'LINE '+e.line+': '+e.msg).join('\n')+'\n';
putFile({dev:p.dev,key:p.name+'.LST'},new TextEncoder().encode(lst.replace(/\r?\n/g,'\r\n')));
if(r.errors.length){r.errors.slice(0,8).forEach(e=>sayln('LINE '+e.line+': '+enMsg(e.msg)));sayln('ASSEMBLY COMPLETE, '+r.errors.length+' ERRORS (SEE '+DRV[p.dev].label+p.name+'.LST)');return}
const lo=[...r.bytes.keys()];const entry=r.start!==null?r.start:(lo.length?Math.min(...lo):0);
const e=putFile({dev:p.dev,key:p.name+'.HEX'},new TextEncoder().encode(env.toHex(r.bytes,entry).replace(/\n/g,'\r\n')));if(e)throw emsg(e);
sayln('ASSEMBLY COMPLETE, NO ERRORS. '+r.bytes.size+' BYTES, START '+H(entry,4)+'H');sayln('WROTE '+DRV[p.dev].label+p.name+'.HEX AND .LST')},
PLM80(a){if(!a[0])throw emsg(23);if(typeof PLM80==='undefined')throw'PL/M-80 COMPILER NOT LOADED';const p=needPath(a[0]);const f=getFile(p);if(!f)throw emsg(13)+' ('+fullName(p)+')';
const base=p.name;if(!p.ext)throw'SOURCE FILE NEEDS AN EXTENSION, E.G. '+p.name+'.PLM';
sayln('ISIS-II PL/M-80 COMPILER (ORIGINAL IMPLEMENTATION)');
const srcTxt=txt(f);const c=PLM80.compile(srcTxt);let r=null;
let lst='PL/M-80 COMPILER (ORIGINAL IMPLEMENTATION)   SOURCE: '+fullName(p)+'\n\n'+srcTxt.split(/\r?\n/).map((l,i)=>String(i+1).padStart(5)+'  '+l).join('\n')+'\n\n'+c.errors.length+' PROGRAM ERROR(S)\n'+c.errors.map(e=>'LINE '+e.line+': '+e.msg).join('\n')+'\n';
if(!c.errors.length){r=Asm8080.assemble(c.asm);lst+='\n----- GENERATED 8080 CODE -----\n'+Asm8080.listingText(r)+'\n';if(r.errors.length)lst+=r.errors.map(e=>'INTERNAL ASM ERROR LINE '+e.line+': '+enMsg(e.msg)).join('\n')+'\n'}
putFile({dev:p.dev,key:base+'.LST'},new TextEncoder().encode(lst.replace(/\r?\n/g,'\r\n')));
if(c.errors.length){c.errors.slice(0,10).forEach(e=>sayln('*** LINE '+e.line+': '+e.msg));sayln('COMPILATION COMPLETE, '+c.errors.length+' PROGRAM ERROR(S) (SEE '+DRV[p.dev].label+base+'.LST)');return}
if(r.errors.length)throw'INTERNAL ERROR IN CODE GENERATION (SEE '+DRV[p.dev].label+base+'.LST)';
const lo=[...r.bytes.keys()];const top=Math.max(...lo);const e=putFile({dev:p.dev,key:base},makeObj(r.bytes,r.start,base));if(e)throw emsg(e);
sayln('COMPILATION COMPLETE, NO ERRORS. CODE '+H(Math.min(...lo),4)+'H-'+H(top,4)+'H ('+r.bytes.size+' BYTES)');sayln('WROTE '+DRV[p.dev].label+base+' AND '+base+'.LST.  TYPE '+base+' TO RUN')},
HEXOBJ(a){const i=a.indexOf('TO');if(i!==1)throw'USAGE: HEXOBJ a.HEX TO b [START(addr)]';const s=needPath(a[0]),d=needPath(a[2]);const f=getFile(s);if(!f)throw emsg(13);
const h=parseHex(new TextDecoder('latin1').decode(f.data));if(!h)throw emsg(16);let entry=h.entry;const sm=/^START\(([0-9A-F]+)H?\)$/.exec(a[3]||'');if(sm)entry=parseInt(sm[1],16);
if(entry===null)entry=Math.min(...h.bytes.keys());const e=putFile(d,makeObj(h.bytes,entry,d.name));if(e)throw emsg(e);sayln('WROTE '+fullName(d)+', START '+H(entry,4)+'H')},
OBJHEX(a){const i=a.indexOf('TO');if(i!==1)throw'USAGE: OBJHEX a TO b.HEX';const s=needPath(a[0]),d=needPath(a[2]);const f=getFile(s);if(!f)throw emsg(13);const o=parseObj(f.data);if(!o)throw emsg(16);
const e=putFile(d,new TextEncoder().encode(env.toHex(o.bytes,o.entry||0).replace(/\n/g,'\r\n')));if(e)throw emsg(e);sayln('WROTE '+fullName(d))},
DEBUG(a){const sym=env.monSym();if(!sym)throw'DEBUG NEEDS THE BUILT-IN MONITOR ROM';let entry=0;
if(a[0]){const p=needPath(a[0]);const f=getFile(p);if(!f)throw emsg(13);const r=loadImage(f.data,0);if(r.err)throw emsg(r.err);entry=r.entry||0}
wr(0xf7e0,entry&255);wr(0xf7e1,entry>>8);wr(0xf7e2,0x80);wr(0xf7e3,0xf7);wr(0xf7f2,0);
ci.line='';ci.pos=0;sayln('MONITOR.  P='+H(entry,4)+'   G = RUN,  G 0 = BACK TO ISIS');cpu.sp=0xf7b0;cpu.pc=sym.get('WSTART');state='prog';env.status('ISIS-II: DEBUG（モニタ）')}};
function runCommand(line){const t=toks(line);if(!t.length)return;const cmd=t[0];
if(CMDS[cmd]){CMDS[cmd](t.slice(1));return}
const p=parsePath(cmd);if(p.err||p.special)throw emsg(p.err||18)+' ('+cmd+')';
let f=getFile(p);if(!f)throw emsg(13)+' ('+fullName(p)+')';
const r=loadImage(f.data,0);if(r.err)throw emsg(r.err)+' ('+fullName(p)+')';if(r.entry===null)throw'NO START ADDRESS IN '+fullName(p);
const up=line.toUpperCase();const idx=up.indexOf(cmd)+cmd.length;startProg(r.entry,up+'\r\n',idx)}
// ===== 画面のディスク管理 =====
let sel=0,fmtArm=0;
function renderDisk(){const L=$('dlist');if(!L)return;const d=sel;const u=used(d);
$('dinfo').textContent=`${DRV[d].label} ${DRV[d].kind}：${disks[d].size} ファイル、${u.toLocaleString()} / ${DRV[d].blocks.toLocaleString()} ブロック使用（1ブロック=128バイト）`;
$('dbar').style.width=Math.min(100,u/DRV[d].blocks*100).toFixed(1)+'%';
const rows=[...disks[d]].sort((x,y)=>x[0]<y[0]?-1:1);
L.innerHTML=rows.length?rows.map(([k,f])=>`<tr><td class="mono">${k}</td><td class="num">${f.data.length.toLocaleString()}</td><td class="mono">${['I','S','W','F'].filter(x=>f.attr[x]).join('')||'-'}</td><td><button data-dl="${k}">保存</button> <button data-del="${k}">削除</button></td></tr>`).join(''):'<tr><td colspan="4" class="hint">ファイルはありません</td></tr>'}
function bindUI(){if(!$('dsel'))return;
$('dsel').innerHTML=DRV.map((x,i)=>`<option value="${i}">${x.label} ${x.kind}</option>`).join('');
$('dsel').addEventListener('change',e=>{sel=+e.target.value;fmtArm=0;$('dfmt').textContent='フォーマット';renderDisk()});
$('dlist').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
if(b.dataset.dl){const f=disks[sel].get(b.dataset.dl);const u=URL.createObjectURL(new Blob([f.data]));const a=document.createElement('a');a.href=u;a.download=b.dataset.dl;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}
if(b.dataset.del){const f=disks[sel].get(b.dataset.del);if(f&&f.attr.W){$('dmsg').textContent=b.dataset.del+' は書き込み禁止 (W) です。';return}if(Object.values(files).some(o=>o.dev===sel&&o.key===b.dataset.del)){$('dmsg').textContent='使用中のファイルは消せません。';return}disks[sel].delete(b.dataset.del);save(sel);$('dmsg').textContent=b.dataset.del+' を削除しました。'}});
$('dup').addEventListener('change',async e=>{const msgs=[];for(const file of e.target.files){const base=file.name.toUpperCase().replace(/[^A-Z0-9.]/g,'');const[n0,...rest]=base.split('.');const nm=(n0||'').slice(0,6),ex=(rest.pop()||'').slice(0,3);
if(!nm){msgs.push(file.name+'：名前が使えません');continue}const key=nm+(ex?'.'+ex:'');const r=putFile({dev:sel,key},new Uint8Array(await file.arrayBuffer()));msgs.push(r?`${file.name}：${emsg(r)}`:`${file.name} → ${DRV[sel].label}${key}`)}
$('dmsg').textContent=msgs.join('　');e.target.value=''});
$('dfmt').addEventListener('click',()=>{if(!fmtArm){fmtArm=1;$('dfmt').textContent='本当に消す（もう一度押す）';setTimeout(()=>{fmtArm=0;$('dfmt').textContent='フォーマット'},4000);return}
fmtArm=0;$('dfmt').textContent='フォーマット';disks[sel]=new Map();save(sel);$('dmsg').textContent=DRV[sel].label+' を空にしました。'});
$('dsamp').addEventListener('click',()=>{seed();$('dmsg').textContent=':F0: にサンプルを入れ直しました。'});
$('dssave').addEventListener('click',()=>{const p=parsePath($('dsname').value.trim().toUpperCase());if(p.err||p.special){$('dsmsg').textContent='ファイル名が正しくありません（例 :F0:PROG.ASM、名前6文字・拡張子3文字まで）';return}
const r=putFile(p,new TextEncoder().encode($('src').value.replace(/\r?\n/g,'\r\n')));$('dsmsg').textContent=r?emsg(r):fullName(p)+' に保存しました。ISIS-II で「ASM '+fullName(p)+'」とするとアセンブルできます。'})}
// ===== サンプルを :F0: に入れる =====
function seed(){const put=(k,data,attr)=>{const p={dev:0,key:k};disks[0].delete(k);putFile(p,data,attr)};
for(const[k,s]of Object.entries(ISIS_FILES)){const enc=new TextEncoder().encode(s.replace(/\r?\n/g,'\r\n'));put(k,enc);
if(k.endsWith('.ASM')){const r=Asm8080.assemble(s);if(!r.errors.length){const nm=k.slice(0,-4);put(nm,makeObj(r.bytes,r.start,nm))}}
if(k.endsWith('.PLM')&&typeof PLM80!=='undefined'){const c=PLM80.compile(s);if(!c.errors.length){const r=Asm8080.assemble(c.asm);if(!r.errors.length){const nm=k.slice(0,-4);put(nm,makeObj(r.bytes,r.start,nm))}}}}
save(0)}
bindUI();loadDisks();
return{boot,syscall,cliTick,exitProg,abort,get state(){return state},set state(v){state=v},runAt(entry){startProg(entry,'\r\n',0)},checkAbort(){const i=kbd.indexOf(3);if(state==='prog'&&i>=0){kbd.splice(i,1);say('^C');abort()}},pollLine,parsePath,disks,makeObj,parseObj}}
// :F0: に最初に入れるサンプル（.ASM は起動時にアセンブルして実行ファイルも作る）
const ISIS_FILES={
"README.TXT":`ISIS-II COMPATIBLE MODE (ORIGINAL IMPLEMENTATION)

DRIVES:  :F0: = 10MB HARD DISK   :F1: :F2: = 8" DD FLOPPY

TRY:
-DIR
-HELLO
-TYPEUP :F0:README.TXT
-ASM HELLO.ASM          (MAKES HELLO.HEX AND HELLO.LST)
-HEXOBJ HELLO.HEX TO HELLO2
-HELLO2
-DEBUG HELLO            (MONITOR: G TO RUN, G 0 TO RETURN)
-HELP

PL/M-80:
-PLM80 PHELLO.PLM       (MAKES PROGRAM PHELLO AND PHELLO.LST)
-PHELLO
-PLM80 SIEVE.PLM
-SIEVE
-PLM80 WC.PLM
-WC README.TXT
-TYPE PHELLO.LST        (SOURCE, ERRORS AND GENERATED 8080 CODE)
`,
"HELLO.ASM":`; HELLO: PRINT A MESSAGE WITH AN ISIS-II SYSTEM CALL
; CALL 0040H WITH C=FUNCTION NUMBER, DE=PARAMETER BLOCK
ISIS\tEQU\t40H
WRITE\tEQU\t4
EXIT\tEQU\t9
\tORG\t3680H
START:\tLXI\tSP,STACK
\tMVI\tC,WRITE\t\t;WRITE TO :CO: (AFTN 0)
\tLXI\tD,WRBLK
\tCALL\tISIS
\tMVI\tC,EXIT\t\t;RETURN TO ISIS
\tLXI\tD,EXBLK
\tCALL\tISIS
WRBLK:\tDW\t0,MSG,MSGLEN,STATUS
EXBLK:\tDW\tSTATUS
STATUS:\tDW\t0
MSG:\tDB\t'HELLO FROM ISIS-II!',0DH,0AH
MSGLEN\tEQU\t$-MSG
\tDS\t32
STACK:
\tEND\tSTART
`,
"TYPEUP.ASM":`; TYPEUP: SHOW A FILE IN UPPER CASE (ISIS-II PROGRAM)
; USAGE:  TYPEUP :F0:HELLO.ASM
; THE REST OF THE COMMAND LINE IS READ FROM :CI: (AFTN 1)
ISIS\tEQU\t40H
OPEN\tEQU\t0
CLOSE\tEQU\t1
READ\tEQU\t3
WRITE\tEQU\t4
EXIT\tEQU\t9
ERROR\tEQU\t12
\tORG\t3680H
START:\tLXI\tSP,STACK
\tMVI\tC,READ\t\t;READ COMMAND TAIL
\tLXI\tD,TLBLK
\tCALL\tISIS
\tLXI\tH,TAIL\t\t;SKIP LEADING SPACES
SKIP:\tMOV\tA,M
\tCPI\t' '
\tJNZ\tGOTNAM
\tINX\tH
\tJMP\tSKIP
GOTNAM:\tSHLD\tOPNAME
\tMVI\tC,OPEN\t\t;OPEN FOR READ
\tLXI\tD,OPBLK
\tCALL\tISIS
\tCALL\tCHECK
\tLHLD\tAFTN\t\t;PUT AFTN INTO BLOCKS
\tSHLD\tRDBLK
\tSHLD\tCLBLK
LOOP:\tMVI\tC,READ
\tLXI\tD,RDBLK
\tCALL\tISIS
\tCALL\tCHECK
\tLHLD\tACTUAL
\tMOV\tA,H
\tORA\tL
\tJZ\tDONE\t\t;0 BYTES = END OF FILE
\tSHLD\tWRCNT
\tMOV\tB,L\t\t;CONVERT TO UPPER CASE
\tLXI\tH,BUF
UP:\tMOV\tA,M
\tCPI\t'a'
\tJC\tUP1
\tCPI\t'z'+1
\tJNC\tUP1
\tANI\t5FH
\tMOV\tM,A
UP1:\tINX\tH
\tDCR\tB
\tJNZ\tUP
\tMVI\tC,WRITE\t\t;WRITE TO :CO:
\tLXI\tD,WRBLK
\tCALL\tISIS
\tJMP\tLOOP
DONE:\tMVI\tC,CLOSE
\tLXI\tD,CLBLK
\tCALL\tISIS
QUIT:\tMVI\tC,EXIT
\tLXI\tD,EXBLK
\tCALL\tISIS
; IF STATUS IS NOT 0, SHOW ERROR AND EXIT
CHECK:\tLHLD\tSTATUS
\tMOV\tA,H
\tORA\tL
\tRZ
\tSHLD\tERBLK
\tMVI\tC,ERROR
\tLXI\tD,ERBLK
\tCALL\tISIS
\tJMP\tQUIT
; PARAMETER BLOCKS (2 BYTES EACH)
TLBLK:\tDW\t1,TAIL,80,ACTUAL,STATUS
OPBLK:\tDW\tAFTN
OPNAME:\tDW\t0,1,0,STATUS
RDBLK:\tDW\t0,BUF,128,ACTUAL,STATUS
WRBLK:\tDW\t0,BUF
WRCNT:\tDW\t0,STATUS
CLBLK:\tDW\t0,STATUS
ERBLK:\tDW\t0,STATUS
EXBLK:\tDW\tSTATUS
AFTN:\tDW\t0
ACTUAL:\tDW\t0
STATUS:\tDW\t0
TAIL:\tDS\t82
BUF:\tDS\t128
\tDS\t64
STACK:
\tEND\tSTART
`,
"PHELLO.PLM":`/* PHELLO: FIRST PL/M-80 PROGRAM.
COMPILE:  PLM80 PHELLO.PLM
RUN:      PHELLO                                    */
PHELLO: DO;
DECLARE CR LITERALLY '0DH', LF LITERALLY '0AH';

/* ISIS-II SYSTEM CALLS (SAME NAMES AS SYSTEM.LIB) */
WRITE: PROCEDURE (AFT, BUF, CNT, STATUS) EXTERNAL;
\tDECLARE (AFT, BUF, CNT, STATUS) ADDRESS;
END WRITE;
EXIT: PROCEDURE EXTERNAL;
END EXIT;

DECLARE STATUS ADDRESS;
DECLARE MSG(*) BYTE DATA ('HELLO FROM PL/M-80!', CR, LF);
DECLARE I BYTE;

CALL WRITE(0, .MSG, LENGTH(MSG), .STATUS);
DO I = 1 TO 5;
\tCALL WRITE(0, .('* '), 2, .STATUS);
END;
CALL WRITE(0, .(CR, LF), 2, .STATUS);
CALL EXIT;
END PHELLO;
`,
"SIEVE.PLM":`/* SIEVE: PRIME NUMBERS BELOW 2000 (SIEVE OF ERATOSTHENES)
COMPILE:  PLM80 SIEVE.PLM
RUN:      SIEVE                                      */
SIEVE: DO;
DECLARE CR LITERALLY '0DH', LF LITERALLY '0AH';
DECLARE TRUE LITERALLY '0FFH', FALSE LITERALLY '0';
DECLARE MAX LITERALLY '2000';

WRITE: PROCEDURE (AFT, BUF, CNT, STATUS) EXTERNAL;
\tDECLARE (AFT, BUF, CNT, STATUS) ADDRESS;
END WRITE;
EXIT: PROCEDURE EXTERNAL;
END EXIT;

DECLARE STATUS ADDRESS;
DECLARE FLAGS(MAX) BYTE;
DECLARE (I, J, COUNT) ADDRESS;
DECLARE COL BYTE;

PUTS: PROCEDURE (PTR, LEN);
\tDECLARE (PTR, LEN) ADDRESS;
\tCALL WRITE(0, PTR, LEN, .STATUS);
END PUTS;

/* PRINT A NUMBER RIGHT-ALIGNED IN 6 COLUMNS */
PRINT$NUM: PROCEDURE (N);
\tDECLARE N ADDRESS, BUF(6) BYTE, K BYTE;
\tDO K = 0 TO 5;
\t\tBUF(K) = ' ';
\tEND;
\tK = 5;
\tDO WHILE 1;
\t\tBUF(K) = N MOD 10 + '0';
\t\tN = N / 10;
\t\tIF N = 0 THEN GO TO DONE;
\t\tK = K - 1;
\tEND;
DONE:
\tCALL PUTS(.BUF, 6);
END PRINT$NUM;

DO I = 0 TO MAX - 1;
\tFLAGS(I) = TRUE;
END;
COUNT = 0;
COL = 0;
DO I = 2 TO MAX - 1;
\tIF FLAGS(I) THEN
\tDO;
\t\tCOUNT = COUNT + 1;
\t\tCALL PRINT$NUM(I);
\t\tIF (COL := COL + 1) = 12 THEN
\t\tDO;
\t\t\tCALL PUTS(.(CR, LF), 2);
\t\t\tCOL = 0;
\t\tEND;
\t\tDO J = I * 2 TO MAX - 1 BY I;
\t\t\tFLAGS(J) = FALSE;
\t\tEND;
\tEND;
END;
CALL PUTS(.(CR, LF, 'PRIMES FOUND:'), 15);
CALL PRINT$NUM(COUNT);
CALL PUTS(.(CR, LF), 2);
CALL EXIT;
END SIEVE;
`,
"WC.PLM":`/* WC: COUNT LINES, WORDS AND CHARACTERS OF A FILE
COMPILE:  PLM80 WC.PLM
RUN:      WC README.TXT                              */
WC: DO;
DECLARE CR LITERALLY '0DH', LF LITERALLY '0AH';

OPEN: PROCEDURE (AFT$P, NAME$P, ACCESS, ECHO, STATUS) EXTERNAL;
\tDECLARE (AFT$P, NAME$P, ACCESS, ECHO, STATUS) ADDRESS;
END OPEN;
READ: PROCEDURE (AFT, BUF, CNT, ACTUAL, STATUS) EXTERNAL;
\tDECLARE (AFT, BUF, CNT, ACTUAL, STATUS) ADDRESS;
END READ;
WRITE: PROCEDURE (AFT, BUF, CNT, STATUS) EXTERNAL;
\tDECLARE (AFT, BUF, CNT, STATUS) ADDRESS;
END WRITE;
CLOSE: PROCEDURE (AFT, STATUS) EXTERNAL;
\tDECLARE (AFT, STATUS) ADDRESS;
END CLOSE;
ERROR: PROCEDURE (ERRNUM, STATUS) EXTERNAL;
\tDECLARE (ERRNUM, STATUS) ADDRESS;
END ERROR;
EXIT: PROCEDURE EXTERNAL;
END EXIT;

DECLARE (AFT, STATUS, ACTUAL, I) ADDRESS;
DECLARE (LINES, WORDS, CHARS) ADDRESS;
DECLARE TAIL(82) BYTE, BUF(128) BYTE;
DECLARE (C, IN$WORD) BYTE;

PUTS: PROCEDURE (PTR, LEN);
\tDECLARE (PTR, LEN) ADDRESS;
\tCALL WRITE(0, PTR, LEN, .STATUS);
END PUTS;

PRINT$NUM: PROCEDURE (N);
\tDECLARE N ADDRESS, BUF(5) BYTE, K BYTE;
\tK = 5;
\tDO WHILE K > 0;
\t\tK = K - 1;
\t\tBUF(K) = N MOD 10 + '0';
\t\tN = N / 10;
\tEND;
\tK = 0;
\tDO WHILE K < 4 AND BUF(K) = '0';
\t\tK = K + 1;
\tEND;
\tCALL PUTS(.BUF(K), 5 - K);
END PRINT$NUM;

CHECK: PROCEDURE;
\tIF STATUS <> 0 THEN
\tDO;
\t\tCALL ERROR(STATUS, .STATUS);
\t\tCALL EXIT;
\tEND;
END CHECK;

/* THE COMMAND TAIL (TEXT AFTER "WC") IS READ FROM :CI: */
CALL READ(1, .TAIL, 80, .ACTUAL, .STATUS);
I = 0;
DO WHILE TAIL(I) = ' ' AND I < ACTUAL;
\tI = I + 1;
END;
IF TAIL(I) = CR THEN
DO;
\tCALL PUTS(.('USAGE: WC filename', CR, LF), 20);
\tCALL EXIT;
END;
CALL OPEN(.AFT, .TAIL(I), 1, 0, .STATUS);
CALL CHECK;

LINES, WORDS, CHARS = 0;
IN$WORD = 0;
DO WHILE 1;
\tCALL READ(AFT, .BUF, LENGTH(BUF), .ACTUAL, .STATUS);
\tCALL CHECK;
\tIF ACTUAL = 0 THEN GO TO FINISHED;
\tDO I = 0 TO ACTUAL - 1;
\t\tC = BUF(I);
\t\tCHARS = CHARS + 1;
\t\tIF C = LF THEN LINES = LINES + 1;
\t\tIF C = ' ' OR C = CR OR C = LF OR C = 09H THEN
\t\t\tIN$WORD = 0;
\t\tELSE IF NOT IN$WORD THEN
\t\tDO;
\t\t\tIN$WORD = 0FFH;
\t\t\tWORDS = WORDS + 1;
\t\tEND;
\tEND;
END;
FINISHED:
CALL CLOSE(AFT, .STATUS);
CALL PUTS(.('LINES: '), 7);
CALL PRINT$NUM(LINES);
CALL PUTS(.('  WORDS: '), 9);
CALL PRINT$NUM(WORDS);
CALL PUTS(.('  CHARS: '), 9);
CALL PRINT$NUM(CHARS);
CALL PUTS(.(CR, LF), 2);
CALL EXIT;
END WC;
`};
