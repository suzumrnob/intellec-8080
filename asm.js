// 8080 アセンブラ／逆アセンブラ（Intel 形式ニーモニック）
(function(G){
const R8={B:0,C:1,D:2,E:3,H:4,L:5,M:6,A:7};
const RP={B:0,D:1,H:2,SP:3};
const RPP={B:0,D:1,H:2,PSW:3};
const CC={NZ:0,Z:1,NC:2,C:3,PO:4,PE:5,P:6,M:7};
const IMP={NOP:0x00,HLT:0x76,RLC:0x07,RRC:0x0f,RAL:0x17,RAR:0x1f,DAA:0x27,CMA:0x2f,STC:0x37,CMC:0x3f,RET:0xc9,XCHG:0xeb,XTHL:0xe3,PCHL:0xe9,SPHL:0xf9,EI:0xfb,DI:0xf3};
const ALUR={ADD:0x80,ADC:0x88,SUB:0x90,SBB:0x98,ANA:0xa0,XRA:0xa8,ORA:0xb0,CMP:0xb8};
const ALUI={ADI:0xc6,ACI:0xce,SUI:0xd6,SBI:0xde,ANI:0xe6,XRI:0xee,ORI:0xf6,CPI:0xfe};
const A16={JMP:0xc3,CALL:0xcd,LDA:0x3a,STA:0x32,LHLD:0x2a,SHLD:0x22};
const JCC={},CCC={},RCC={};
for(const k in CC){JCC['J'+k]=0xc2|CC[k]<<3;CCC['C'+k]=0xc4|CC[k]<<3;RCC['R'+k]=0xc0|CC[k]<<3}
const DIRS=new Set(['ORG','EQU','SET','DB','DW','DS','END','TITLE','PAGE','NAME','CSEG','DSEG','ASEG','PUBLIC','EXTRN']);
const MNEM=new Set([...Object.keys(IMP),...Object.keys(ALUR),...Object.keys(ALUI),...Object.keys(A16),...Object.keys(JCC),...Object.keys(CCC),...Object.keys(RCC),'MOV','MVI','LXI','LDAX','STAX','INR','DCR','INX','DCX','DAD','PUSH','POP','RST','IN','OUT']);
function isMnem(w){return MNEM.has(w)||DIRS.has(w)}
// 式の評価
function tokenize(s){const t=[];let i=0;
while(i<s.length){const ch=s[i];
if(ch===' '||ch==='\t'){i++;continue}
if(ch==="'"){let j=i+1,str='';while(j<s.length){if(s[j]==="'"){if(s[j+1]==="'"){str+="'";j+=2;continue}break}str+=s[j++]}if(j>=s.length)throw'文字定数が閉じていません';t.push({k:'s',v:str});i=j+1;continue}
if('+-*/(),'.includes(ch)){t.push({k:'o',v:ch});i++;continue}
if(ch==='$'){t.push({k:'$'});i++;continue}
const m=/^[A-Za-z0-9_?@.]+/.exec(s.slice(i));if(!m)throw'不正な文字 '+ch;t.push({k:'w',v:m[0].toUpperCase()});i+=m[0].length}
return t}
function num(w){let m;
if(/^[0-9][0-9A-F]*H$/.test(w))return parseInt(w.slice(0,-1),16);
if(/^[01]+B$/.test(w))return parseInt(w.slice(0,-1),2);
if(/^[0-7]+[OQ]$/.test(w))return parseInt(w.slice(0,-1),8);
if(/^[0-9]+D?$/.test(w))return parseInt(w,10);
return null}
function evalExpr(toks,ctx){let p=0;
const peek=()=>toks[p],next=()=>toks[p++];
const isW=(w)=>toks[p]&&toks[p].k==='w'&&toks[p].v===w,isO=(o)=>toks[p]&&toks[p].k==='o'&&toks[p].v===o;
function prim(){const t=next();if(!t)throw'式がありません';
if(t.k==='o'&&t.v==='('){const v=orx();if(!isO(')'))throw'括弧が閉じていません';p++;return v}
if(t.k==='o'&&t.v==='-')return -prim();
if(t.k==='o'&&t.v==='+')return prim();
if(t.k==='$')return ctx.pc;
if(t.k==='s'){if(t.v.length===1)return t.v.charCodeAt(0);if(t.v.length===2)return t.v.charCodeAt(0)<<8|t.v.charCodeAt(1);throw'文字定数が長すぎます'}
if(t.k==='w'){if(t.v==='NOT')return ~prim();if(t.v==='HIGH')return(prim()>>8)&255;if(t.v==='LOW')return prim()&255;
const n=num(t.v);if(n!==null)return n;
if(/^[0-9]/.test(t.v))throw'数値が不正です: '+t.v;
if(ctx.sym.has(t.v))return ctx.sym.get(t.v);
if(ctx.pass===1){ctx.undef=true;return 0}
throw'未定義のシンボル: '+t.v}
throw'式が不正です'}
function mul(){let v=prim();for(;;){if(isO('*')){p++;v*=prim()}else if(isO('/')){p++;const d=prim();if(!d){if(ctx.pass===1)return 0;throw'0で割りました'}v=Math.trunc(v/d)}else if(isW('MOD')){p++;const d=prim();v=d?v%d:0}else if(isW('SHL')){p++;v<<=prim()}else if(isW('SHR')){p++;v>>>=prim()}else return v}}
function addx(){let v=mul();for(;;){if(isO('+')){p++;v+=mul()}else if(isO('-')){p++;v-=mul()}else return v}}
function andx(){let v=addx();while(isW('AND')){p++;v&=addx()}return v}
function orx(){let v=andx();for(;;){if(isW('OR')){p++;v|=andx()}else if(isW('XOR')){p++;v^=andx()}else return v}}
const v=orx();if(p<toks.length)throw'式の後に余分な文字があります';return v}
// コメントを除き、カンマで分割（文字定数内は保護）
function splitOps(s){const out=[];let cur='',q=false;
for(let i=0;i<s.length;i++){const ch=s[i];
if(ch==="'"){q=!q;cur+=ch;continue}
if(!q&&ch===','){out.push(cur.trim());cur='';continue}
cur+=ch}
if(cur.trim()!==''||out.length)out.push(cur.trim());return out}
function stripComment(s){let q=false;for(let i=0;i<s.length;i++){if(s[i]==="'")q=!q;else if(s[i]===';'&&!q)return s.slice(0,i)}return s}
function parseLine(raw){let s=stripComment(raw).replace(/\s+$/,'');
let label=null,m;
m=/^\s*([A-Za-z_?@.][A-Za-z0-9_?@.]*):\s*/.exec(s);
if(m){label=m[1].toUpperCase();s=s.slice(m[0].length)}
s=s.trim();if(!s)return{label};
m=/^([A-Za-z_?@.][A-Za-z0-9_?@.]*)\s*(.*)$/.exec(s);
if(!m)return{label,err:'書式が不正です'};
let w1=m[1].toUpperCase(),rest=m[2];
if(!label&&!isMnem(w1)){const m2=/^([A-Za-z_?@.][A-Za-z0-9_?@.]*)\s*(.*)$/.exec(rest);
if(m2&&isMnem(m2[1].toUpperCase())){label=w1;w1=m2[1].toUpperCase();rest=m2[2]}
else return{label,err:'不明な命令: '+m[1]}}
return{label,op:w1,ops:splitOps(rest)}}
function assemble(src){
const lines=src.split(/\r?\n/);
const sym=new Map(),dups=[];let errors=[],out=null,listing=[];
for(let pass=1;pass<=2;pass++){
let pc=0;out=new Map();listing=[];let start=null,ended=false;
for(let ln=0;ln<lines.length;ln++){
if(ended)break;
const raw=lines[ln];let pl;
const ctx={sym,pc,pass,undef:false};
const L={line:ln+1,src:raw,addr:null,bytes:[]};
try{
pl=parseLine(raw);if(pl.err)throw pl.err;
const E=(s)=>{if(s===undefined||s==='')throw'オペランドがありません';return evalExpr(tokenize(s),ctx)};
const need=(n)=>{if(pl.ops.length!==n)throw pl.op+' のオペランド数が違います'};
const reg=(s)=>{const r=R8[(s||'').toUpperCase()];if(r===undefined)throw'レジスタ名が不正です: '+s;return r};
const regx=(s)=>{const u=(s||'').toUpperCase();if(R8[u]!==undefined)return R8[u];const v=E(s);if(v<0||v>7)throw'レジスタ番号が不正です';return v};
const rp=(s,t)=>{const r=t[(s||'').toUpperCase()];if(r===undefined)throw'レジスタペアが不正です: '+s;return r};
const b8=(v)=>{if(pass===2&&(v<-128||v>255))throw'値が8ビットに収まりません: '+v;return v&255};
const b16=(v)=>v&0xffff;
let bytes=[];
if(pl.op==='EQU'||pl.op==='SET'){if(!pl.label)throw'EQU にはラベルが必要です';need(1);const v=E(pl.ops[0]);
if(pass===1&&ctx.undef&&pl.op==='EQU')throw'EQU で前方参照はできません';
if(pass===1&&sym.has(pl.label)&&pl.op==='EQU')throw'シンボルの二重定義: '+pl.label;
sym.set(pl.label,b16(v));L.addr=null;L.equ=b16(v);listing.push(L);continue}
if(pl.label){if(pass===1){if(sym.has(pl.label))throw'シンボルの二重定義: '+pl.label;sym.set(pl.label,pc)}}
if(!pl.op){if(pl.label)L.addr=pc;listing.push(L);continue}
const op=pl.op;
if(op==='ORG'){need(1);pc=b16(E(pl.ops[0]));if(pl.label&&pass===1)sym.set(pl.label,pc);L.addr=pc;listing.push(L);continue}
if(op==='END'){if(pl.ops.length&&pl.ops[0])start=b16(E(pl.ops[0]));ended=true;listing.push(L);continue}
if(['TITLE','PAGE','NAME','CSEG','DSEG','ASEG','PUBLIC','EXTRN'].includes(op)){listing.push(L);continue}
if(op==='DS'){need(1);const n=E(pl.ops[0]);if(ctx.undef&&pass===1)throw'DS で前方参照はできません';L.addr=pc;pc=(pc+n)&0xffff;listing.push(L);continue}
if(op==='DB'){for(const o of pl.ops){if(/^'.*'$/.test(o)&&o.length>3){const toks=tokenize(o);if(toks.length===1&&toks[0].k==='s'){for(const ch of toks[0].v)bytes.push(ch.charCodeAt(0)&255);continue}}bytes.push(b8(E(o)))}}
else if(op==='DW'){for(const o of pl.ops){const v=b16(E(o));bytes.push(v&255,v>>8)}}
else if(IMP[op]!==undefined){need(0);bytes=[IMP[op]]}
else if(op==='MOV'){need(2);const d=reg(pl.ops[0]),s=reg(pl.ops[1]);if(d===6&&s===6)throw'MOV M,M はできません';bytes=[0x40|d<<3|s]}
else if(op==='MVI'){need(2);bytes=[0x06|reg(pl.ops[0])<<3,b8(E(pl.ops[1]))]}
else if(op==='LXI'){need(2);const v=b16(E(pl.ops[1]));bytes=[0x01|rp(pl.ops[0],RP)<<4,v&255,v>>8]}
else if(op==='LDAX'||op==='STAX'){need(1);const r=rp(pl.ops[0],RP);if(r>1)throw op+' は B か D のみです';bytes=[(op==='LDAX'?0x0a:0x02)|r<<4]}
else if(op==='INR'||op==='DCR'){need(1);bytes=[(op==='INR'?0x04:0x05)|reg(pl.ops[0])<<3]}
else if(op==='INX'||op==='DCX'||op==='DAD'){need(1);bytes=[({INX:0x03,DCX:0x0b,DAD:0x09})[op]|rp(pl.ops[0],RP)<<4]}
else if(op==='PUSH'||op==='POP'){need(1);bytes=[(op==='PUSH'?0xc5:0xc1)|rp(pl.ops[0],RPP)<<4]}
else if(ALUR[op]!==undefined){need(1);bytes=[ALUR[op]|reg(pl.ops[0])]}
else if(ALUI[op]!==undefined){need(1);bytes=[ALUI[op],b8(E(pl.ops[0]))]}
else if(A16[op]!==undefined||JCC[op]!==undefined||CCC[op]!==undefined){need(1);const v=b16(E(pl.ops[0]));bytes=[A16[op]??JCC[op]??CCC[op],v&255,v>>8]}
else if(RCC[op]!==undefined){need(0);bytes=[RCC[op]]}
else if(op==='RST'){need(1);const v=E(pl.ops[0]);if(pass===2&&(v<0||v>7))throw'RST は 0～7 です';bytes=[0xc7|(v&7)<<3]}
else if(op==='IN'||op==='OUT'){need(1);bytes=[op==='IN'?0xdb:0xd3,b8(E(pl.ops[0]))]}
else throw'不明な命令: '+op;
L.addr=pc;L.bytes=bytes;
if(pass===2)bytes.forEach((b,i)=>out.set((pc+i)&0xffff,b));
pc=(pc+bytes.length)&0xffff;listing.push(L);
}catch(e){const msg=String(e);if(pass===2)errors.push({line:ln+1,msg,src:raw});else if(msg.startsWith('シンボルの二重定義'))dups.push({line:ln+1,msg,src:raw});listing.push(L)}
}
if(pass===2){errors=dups.concat(errors).sort((x,y)=>x.line-y.line);return{bytes:out,errors,listing,sym,start}}
}}
function hex(v,n){return v.toString(16).toUpperCase().padStart(n,'0')}
function listingText(res){return res.listing.map(L=>{let a=L.equ!==undefined?'='+hex(L.equ,4):L.addr!==null?hex(L.addr,4):'    ';let b=(L.bytes||[]).slice(0,4).map(x=>hex(x,2)).join('');return(a+' '+b.padEnd(8)+' '+String(L.line).padStart(4)+'  '+L.src).replace(/\s+$/,'')}).join('\n')}
// 逆アセンブラ
const RN=['B','C','D','E','H','L','M','A'],PN=['B','D','H','SP'],PPN=['B','D','H','PSW'],CN=['NZ','Z','NC','C','PO','PE','P','M'],AN=['ADD','ADC','SUB','SBB','ANA','XRA','ORA','CMP'],AIN=['ADI','ACI','SUI','SBI','ANI','XRI','ORI','CPI'];
const hx=(v,n)=>{const s=hex(v,n);return(/^[A-F]/.test(s)?'0':'')+s+'H'};
function dis(rd,a){const op=rd(a),b1=rd((a+1)&0xffff),b2=rd((a+2)&0xffff),w=hx(b2<<8|b1,4),b=hx(b1,2);
const r=(t,n)=>({t,n});
if(op===0x76)return r('HLT',1);
if(op>=0x40&&op<0x80)return r('MOV '+RN[op>>3&7]+','+RN[op&7],1);
if(op>=0x80&&op<0xc0)return r(AN[op>>3&7]+' '+RN[op&7],1);
const lo=op&7,mid=op>>3&7;
if(op<0x40){switch(op&15){
case 1:return r('LXI '+PN[op>>4]+','+w,3);
case 3:return r('INX '+PN[op>>4],1);
case 9:return r('DAD '+PN[op>>4],1);
case 11:return r('DCX '+PN[op>>4],1)}
if(lo===4)return r('INR '+RN[mid],1);if(lo===5)return r('DCR '+RN[mid],1);if(lo===6)return r('MVI '+RN[mid]+','+b,2);
switch(op){case 0x02:return r('STAX B',1);case 0x12:return r('STAX D',1);case 0x0a:return r('LDAX B',1);case 0x1a:return r('LDAX D',1);
case 0x22:return r('SHLD '+w,3);case 0x2a:return r('LHLD '+w,3);case 0x32:return r('STA '+w,3);case 0x3a:return r('LDA '+w,3);
case 0x07:return r('RLC',1);case 0x0f:return r('RRC',1);case 0x17:return r('RAL',1);case 0x1f:return r('RAR',1);
case 0x27:return r('DAA',1);case 0x2f:return r('CMA',1);case 0x37:return r('STC',1);case 0x3f:return r('CMC',1);
case 0x00:return r('NOP',1);default:return r('NOP*',1)}}
if(lo===0)return r('R'+CN[mid],1);if(lo===2)return r('J'+CN[mid]+' '+w,3);if(lo===4)return r('C'+CN[mid]+' '+w,3);if(lo===6)return r(AIN[mid]+' '+b,2);if(lo===7)return r('RST '+mid,1);
switch(op){case 0xc1:case 0xd1:case 0xe1:case 0xf1:return r('POP '+PPN[(op>>4)&3],1);
case 0xc5:case 0xd5:case 0xe5:case 0xf5:return r('PUSH '+PPN[(op>>4)&3],1);
case 0xc3:return r('JMP '+w,3);case 0xcb:return r('JMP* '+w,3);case 0xc9:return r('RET',1);case 0xd9:return r('RET*',1);
case 0xcd:return r('CALL '+w,3);case 0xdd:case 0xed:case 0xfd:return r('CALL* '+w,3);
case 0xd3:return r('OUT '+b,2);case 0xdb:return r('IN '+b,2);case 0xe3:return r('XTHL',1);case 0xe9:return r('PCHL',1);case 0xeb:return r('XCHG',1);case 0xf9:return r('SPHL',1);case 0xf3:return r('DI',1);case 0xfb:return r('EI',1)}
return r('DB '+hx(op,2),1)}
G.Asm8080={assemble,listingText,dis,hex};
})(typeof window!=='undefined'?window:globalThis);
