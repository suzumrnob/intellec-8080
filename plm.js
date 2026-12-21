// PL/M-80 コンパイラ（オリジナル実装）
// PL/M-80 のソースを 8080 アセンブリ（Intel 形式）に変換する。Intel 社のコンパイラのコードは含まない。
(function(G){
const KW=new Set(['DECLARE','PROCEDURE','END','DO','WHILE','TO','BY','CASE','IF','THEN','ELSE','CALL','RETURN','GO','GOTO','BYTE','ADDRESS','LABEL','LITERALLY','DATA','INITIAL','BASED','AT','PUBLIC','EXTERNAL','REENTRANT','INTERRUPT','HALT','ENABLE','DISABLE','EOF','MOD','AND','OR','XOR','NOT','PLUS','MINUS','STRUCTURE']);
const BUILTIN=new Set(['LOW','HIGH','DOUBLE','LENGTH','LAST','SIZE','SHL','SHR','ROL','ROR','INPUT','OUTPUT','MEMORY','STACKPTR','TIME','DEC','MOVE']);
// ISIS-II のシステムコール (SYSTEM.LIB と同じ名前の外部手続き)
const ISISFN={OPEN:[0,5],CLOSE:[1,2],DELETE:[2,2],READ:[3,5],WRITE:[4,4],SEEK:[5,5],LOAD:[6,5],RENAME:[7,3],CONSOL:[8,3],EXIT:[9,0],ATTRIB:[10,4],RESCAN:[11,2],ERROR:[12,2],WHOCON:[13,2],SPATH:[14,3]};
// モニタの入口
const MONFN={CI:[0xF803,0,'BYTE'],RI:[0xF806,0,'BYTE'],CO:[0xF809,1,null],PO:[0xF80C,1,null],LO:[0xF80F,1,null],CSTS:[0xF812,0,'BYTE'],MEMCK:[0xF81B,0,'ADDRESS']};
function parseNum(r){let m;
if(/^[0-9][0-9A-F]*H$/.test(r))return parseInt(r.slice(0,-1),16);
if(/^[01]+B$/.test(r))return parseInt(r.slice(0,-1),2);
if(/^[0-7]+[OQ]$/.test(r))return parseInt(r.slice(0,-1),8);
if(/^[0-9]+D?$/.test(r))return parseInt(r,10);
return NaN}
function lex(src,errs,line0){const t=[];let i=0,line=line0||1;const n=src.length;
const ctl=()=>{if(src[i]==='$'){while(i<n&&src[i]!=='\n')i++}};
if(!line0)ctl();
while(i<n){const c=src[i];
if(c==='\n'){line++;i++;ctl();continue}
if(c===' '||c==='\t'||c==='\r'||c==='\f'){i++;continue}
if(c==='/'&&src[i+1]==='*'){const e=src.indexOf('*/',i+2);const seg=e<0?src.slice(i):src.slice(i,e+2);line+=(seg.match(/\n/g)||[]).length;if(e<0)errs.push({line,msg:'UNTERMINATED COMMENT'});i=e<0?n:e+2;continue}
if(c==="'"){let s='';i++;const l0=line;while(i<n){if(src[i]==="'"){if(src[i+1]==="'"){s+="'";i+=2;continue}break}if(src[i]==='\n')line++;s+=src[i++]}if(i>=n)errs.push({line:l0,msg:'UNTERMINATED STRING'});i++;t.push({t:'str',v:s,line:l0});continue}
if(/[0-9]/.test(c)){let j=i;while(j<n&&/[0-9A-Za-z$]/.test(src[j]))j++;const raw=src.slice(i,j).replace(/\$/g,'').toUpperCase();const v=parseNum(raw);if(isNaN(v))errs.push({line,msg:'BAD NUMBER '+raw});t.push({t:'num',v:isNaN(v)?0:v,line});i=j;continue}
if(/[A-Za-z]/.test(c)){let j=i;while(j<n&&/[A-Za-z0-9$_]/.test(src[j]))j++;t.push({t:'id',v:src.slice(i,j).replace(/\$/g,'').toUpperCase(),line});i=j;continue}
const two=src.substr(i,2);if([':=','<=','>=','<>'].includes(two)){t.push({t:'op',v:two,line});i+=2;continue}
if('+-*/<>=(),;:.'.includes(c)){t.push({t:'op',v:c,line});i++;continue}
errs.push({line,msg:'ILLEGAL CHARACTER '+JSON.stringify(c)});i++}
return t}
function compile(src,opt={}){
const errs=[];const ORG=opt.org===undefined?0x3680:opt.org;
const raw=lex(src,errs);raw.push({t:'eof',line:raw.length?raw[raw.length-1].line:1});
// ===== トークン列（LITERALLY を展開）=====
let rp=0;const buf=[];let depth=0;
function fill(k){while(buf.length<=k){const tk=raw[rp];if(tk.t!=='eof')rp++;
if(tk.t==='id'&&!KW.has(tk.v)){const s=lookup(tk.v);if(s&&s.kind==='lit'){if(++depth>50){err('LITERALLY TOO DEEP',tk.line);depth=0;continue}const ex=lex(s.text,errs,tk.line);buf.push(...ex.map(x=>({...x,line:tk.line})));continue}}
depth=0;buf.push(tk)}}
const peek=(k=0)=>{fill(k);return buf[k]};
const next=()=>{fill(0);return buf.shift()};
const is=(v,k=0)=>{const t=peek(k);return(t.t==='op'||t.t==='id')&&t.v===v};
const accept=v=>{if(is(v)){next();return true}return false};
function expect(v){if(is(v))return next();err(`'${v}' EXPECTED`);throw'sync'}
let curLine=1;
function err(msg,line){errs.push({line:line||peek().line||curLine,msg})}
function ident(){const t=peek();if(t.t==='id'&&!KW.has(t.v)){next();return t.v}err('IDENTIFIER EXPECTED');throw'sync'}
function skipTo(){while(true){const t=peek();if(t.t==='eof')return;if(t.t==='op'&&t.v===';'){next();return}if(t.t==='id'&&t.v==='END')return;next()}}
// ===== 記号表 =====
let gen=0,usesIsis=false;const nl=p=>'??'+p+(++gen);
const root={parent:null,syms:new Map(),pre:'V'};let scope=root;
function lookup(n){for(let s=scope;s;s=s.parent){const x=s.syms.get(n);if(x)return x}return null}
function define(n,sym,line){if(scope.syms.has(n)){const o=scope.syms.get(n);if(o.kind==='label'&&!o.defined&&sym.kind==='label')return o;if(o.kind==='param'&&!o.type&&sym.kind==='var'){Object.assign(o,sym,{kind:'var',isParam:true});return o}err('DUPLICATE DECLARATION: '+n,line)}scope.syms.set(n,sym);return sym}
const lab=n=>scope.pre+'?'+n;
// ===== 出力 =====
let cur=[];const procBufs=[],data=[],vectors=[];const rt=new Set();
const E=(...a)=>{for(const s of a)cur.push(s.includes(':')&&!s.startsWith('\t')&&/^[^\s;]+:$/.test(s)?s:'\t'+s)};
const L=l=>cur.push(l+':');
// ===== 式 =====
const num=v=>({k:'num',v:v&0xffff,type:(v&0xffff)<256?'BYTE':'ADDRESS'});
function parseExpr(){let a=parseAnd();while(is('OR')||is('XOR')){const op=next().v;a=bin(op,a,parseAnd())}return a}
function parseAnd(){let a=parseNot();while(is('AND')){next();a=bin('AND',a,parseNot())}return a}
function parseNot(){if(is('NOT')){next();const e=parseNot();return fold({k:'un',op:'NOT',e,type:e.type})}return parseRel()}
function parseRel(){const a=parseAdd();for(const op of['<','>','<=','>=','=','<>'])if(is(op)){next();return bin(op,a,parseAdd())}return a}
function parseAdd(){let a=parseMul();while(is('+')||is('-')||is('PLUS')||is('MINUS')){let op=next().v;if(op==='PLUS')op='+';if(op==='MINUS')op='-';a=bin(op,a,parseMul())}return a}
function parseMul(){let a=parseUn();while(is('*')||is('/')||is('MOD')){const op=next().v;a=bin(op,a,parseUn())}return a}
function parseUn(){if(is('-')){next();const e=parseUn();return fold({k:'un',op:'-',e,type:'ADDRESS'})}if(is('+')){next();return parseUn()}return parsePrim()}
function bin(op,l,r){let type;if(['<','>','<=','>=','=','<>'].includes(op))type='BYTE';else if(op==='*')type='ADDRESS';else type=(l.type==='BYTE'&&r.type==='BYTE')?'BYTE':'ADDRESS';return fold({k:'bin',op,l,r,type})}
function fold(e){const m=e.type==='BYTE'?255:0xffff;
if(e.k==='bin'&&e.l.k==='num'&&e.r.k==='num'){const a=e.l.v,b=e.r.v;let v;switch(e.op){case'+':v=a+b;break;case'-':v=a-b;break;case'*':v=a*b;break;case'/':v=b?Math.floor(a/b):0xffff;break;case'MOD':v=b?a%b:a;break;case'AND':v=a&b;break;case'OR':v=a|b;break;case'XOR':v=a^b;break;case'<':v=a<b?255:0;break;case'>':v=a>b?255:0;break;case'<=':v=a<=b?255:0;break;case'>=':v=a>=b?255:0;break;case'=':v=a===b?255:0;break;case'<>':v=a!==b?255:0;break}return{k:'num',v:v&m,type:e.type}}
if(e.k==='un'&&e.e.k==='num'){const v=e.op==='-'?-e.e.v:~e.e.v;return{k:'num',v:v&m,type:e.type}}
return e}
function parseArgs(){const a=[];if(accept('(')){if(!is(')'))do a.push(parseExpr());while(accept(','));expect(')')}return a}
function parsePrim(){const t=peek();
if(t.t==='num'){next();return num(t.v)}
if(t.t==='str'){next();if(t.v.length===1)return{k:'num',v:t.v.charCodeAt(0)&255,type:'BYTE'};if(t.v.length===2)return{k:'num',v:(t.v.charCodeAt(0)&255)<<8|(t.v.charCodeAt(1)&255),type:'ADDRESS'};err('STRING TOO LONG FOR EXPRESSION');return num(0)}
if(is('(')){next();const e=parseExpr();if(accept(':=')){const v=parseExpr();expect(')');if(!isTarget(e)){err('ILLEGAL ASSIGNMENT TARGET');return v}return{k:'asg',t:e,e:v,type:e.type}}expect(')');return e}
if(is('.')){next();if(is('(')){next();const items=parseInitList();expect(')');const l=nl('C');data.push(...emitInit(l,'BYTE',items));return{k:'lab',l,type:'ADDRESS'}}
const n=ident();const s=lookup(n);if(!s&&n==='MEMORY')return{k:'lab',l:'??MEMORY',type:'ADDRESS'};if(!s){err('UNDECLARED IDENTIFIER: '+n);return num(0)}
if(s.kind==='proc'){if(s.external){err('CAN NOT TAKE ADDRESS OF EXTERNAL '+n);return num(0)}return{k:'lab',l:s.label,type:'ADDRESS'}}
if(s.kind==='label'){return{k:'lab',l:s.label,type:'ADDRESS'}}
if(s.kind!=='var'){err('ILLEGAL . OPERAND: '+n);return num(0)}
let idx=null;if(accept('(')){idx=parseExpr();expect(')')}return{k:'addr',v:{k:'var',s,idx,type:s.type},type:'ADDRESS'}}
if(t.t==='id'&&!KW.has(t.v)){next();const n=t.v;const s=lookup(n);
if(!s&&BUILTIN.has(n))return parseBuiltin(n);
if(!s){err('UNDECLARED IDENTIFIER: '+n);if(is('('))parseArgs();return num(0)}
if(s.kind==='var'||s.kind==='param'){if(!s.type)err('PARAMETER NOT DECLARED: '+n);let idx=null;if(is('(')){next();idx=parseExpr();expect(')');if(s.dim===null&&!s.based)err(n+' IS NOT AN ARRAY')}return{k:'var',s,idx,type:s.type||'ADDRESS'}}
if(s.kind==='proc'){const args=parseArgs();if(!s.type)err('UNTYPED PROCEDURE IN EXPRESSION: '+n);return{k:'call',s,args,type:s.type||'ADDRESS'}}
err('ILLEGAL USE OF '+n);return num(0)}
err('EXPRESSION EXPECTED');throw'sync'}
function arrSym(){const n=ident();const s=lookup(n);if(!s||s.kind!=='var'){err('ARRAY NAME EXPECTED');return null}return s}
function parseBuiltin(n){
if(n==='LENGTH'||n==='LAST'||n==='SIZE'){expect('(');const s=arrSym();expect(')');if(!s)return num(0);const d=s.dim===null?1:s.dim;const w=s.type==='ADDRESS'?2:1;return num(n==='LENGTH'?d:n==='LAST'?d-1:d*w)}
if(n==='MEMORY'){let idx=null;if(accept('(')){idx=parseExpr();expect(')')}return{k:'var',s:MEMSYM,idx,type:'BYTE'}}
if(n==='STACKPTR')return{k:'bi',n,args:[],type:'ADDRESS'};
const args=parseArgs();const want={LOW:1,HIGH:1,DOUBLE:1,SHL:2,SHR:2,ROL:2,ROR:2,INPUT:1,DEC:1,OUTPUT:1,TIME:1,MOVE:3}[n];
if(args.length!==want)err(n+' NEEDS '+want+' ARGUMENT(S)');
const type={LOW:'BYTE',HIGH:'BYTE',DOUBLE:'ADDRESS',ROL:'BYTE',ROR:'BYTE',INPUT:'BYTE',DEC:'BYTE',SHL:args[0]&&args[0].type,SHR:args[0]&&args[0].type}[n]||'ADDRESS';
if(n==='OUTPUT')return{k:'out',args,type:'BYTE'};
if(n==='TIME'||n==='MOVE'){err(n+' IS A PROCEDURE, USE CALL');return num(0)}
if(n==='LOW'&&args[0]&&args[0].k==='num')return num(args[0].v&255);
if(n==='HIGH'&&args[0]&&args[0].k==='num')return num(args[0].v>>8);
return{k:'bi',n,args,type}}
const MEMSYM={kind:'var',type:'BYTE',dim:0,label:'??MEMORY',based:null};
function isTarget(e){return e.k==='var'||e.k==='out'||(e.k==='bi'&&e.n==='STACKPTR')}
// ===== コード生成 =====
const isSimple=e=>e.k==='num'||(e.k==='var'&&!e.idx&&!e.s.based)||e.k==='lab';
function loadDE(e){if(e.k==='num')E('LXI D,'+hx(e.v));else if(e.k==='lab')E('LXI D,'+e.l);else if(e.type==='BYTE')E('LDA '+e.s.label,'MOV E,A','MVI D,0');else E('XCHG','LHLD '+e.s.label,'XCHG')}
const hx=v=>{const s=(v&0xffff).toString(16).toUpperCase();return(/^[A-F]/.test(s)?'0':'')+s+'H'};
function g(e){switch(e.k){
case'num':E('LXI H,'+hx(e.v));return;
case'lab':E('LXI H,'+e.l);return;
case'var':gLoad(e);return;
case'addr':gAddr(e.v);return;
case'asg':g(e.e);store(e.t);return;
case'call':gCall(e.s,e.args,true);return;
case'out':err('OUTPUT CAN ONLY BE ASSIGNED TO');return;
case'un':g(e.e);if(e.op==='-'){rt.add('NEG');E('CALL ??NEG')}else{E('MOV A,L','CMA','MOV L,A','MOV A,H','CMA','MOV H,A')}if(e.type==='BYTE')E('MVI H,0');return;
case'bi':gBi(e);return;
case'bin':{const{op,l,r}=e;
if(isSimple(r)){g(l);loadDE(r)}else if(isSimple(l)){g(r);E('XCHG');g(l)}else{g(l);E('PUSH H');g(r);E('XCHG','POP H')}
switch(op){
case'+':E('DAD D');break;
case'-':E('MOV A,L','SUB E','MOV L,A','MOV A,H','SBB D','MOV H,A');break;
case'AND':case'OR':case'XOR':{const i={AND:'ANA',OR:'ORA',XOR:'XRA'}[op];E('MOV A,L',i+' E','MOV L,A','MOV A,H',i+' D','MOV H,A');break}
case'*':rt.add('MUL');E('CALL ??MUL');break;
case'/':rt.add('DIV');E('CALL ??DIV');break;
case'MOD':rt.add('DIV');rt.add('MOD');E('CALL ??MOD');break;
default:{const f={'<':'LT','>':'GT','<=':'LE','>=':'GE','=':'EQ','<>':'NE'}[op];rt.add('CMP');rt.add(f);E('CALL ??'+f)}}
if(e.type==='BYTE'&&(op==='+'||op==='-'||op==='/'||op==='MOD'))E('MVI H,0');return}}}
function gAddr(v){const s=v.s,w=s.type==='ADDRESS'?2:1;
if(s.based){if(v.idx){if(v.idx.k==='num'){E('LHLD '+s.based.label);if(v.idx.v)E('LXI D,'+hx(v.idx.v*w),'DAD D')}else{g(v.idx);if(w===2)E('DAD H');E('XCHG','LHLD '+s.based.label,'DAD D')}}else E('LHLD '+s.based.label);return}
if(!v.idx){E('LXI H,'+s.label);return}
if(v.idx.k==='num'){E('LXI H,'+s.label+(v.idx.v?'+'+hx(v.idx.v*w):''));return}
g(v.idx);if(w===2)E('DAD H');E('LXI D,'+s.label,'DAD D')}
function gLoad(v){const s=v.s;
if(!v.idx&&!s.based){if(s.type==='BYTE')E('LDA '+s.label,'MOV L,A','MVI H,0');else E('LHLD '+s.label);return}
gAddr(v);if(s.type==='BYTE')E('MOV L,M','MVI H,0');else E('MOV E,M','INX H','MOV D,M','XCHG')}
// HL の値を代入（HL は保たれる）
function store(t){
if(t.k==='out'){const p=t.args[0];if(!p||p.k!=='num'){err('OUTPUT PORT MUST BE A CONSTANT');return}E('MOV A,L','OUT '+hx(p.v&255));return}
if(t.k==='bi'&&t.n==='STACKPTR'){E('SPHL');return}
if(t.k!=='var'){err('ILLEGAL ASSIGNMENT TARGET');return}
const s=t.s;if(s.isData)err('CAN NOT ASSIGN TO DATA '+'('+s.name+')');
if(!t.idx&&!s.based){if(s.type==='BYTE')E('MOV A,L','STA '+s.label);else E('SHLD '+s.label);return}
E('PUSH H');gAddr(t);E('POP D');if(s.type==='BYTE')E('MOV M,E');else E('MOV M,E','INX H','MOV M,D');E('XCHG')}
function gBi(e){const a=e.args;
switch(e.n){
case'LOW':g(a[0]);E('MVI H,0');return;
case'HIGH':g(a[0]);E('MOV L,H','MVI H,0');return;
case'DOUBLE':g(a[0]);return;
case'STACKPTR':E('LXI H,0','DAD SP');return;
case'DEC':g(a[0]);E('MOV A,L','ADI 0','DAA','MOV L,A','MVI H,0');return;
case'INPUT':if(a[0].k!=='num'){err('INPUT PORT MUST BE A CONSTANT');return}E('IN '+hx(a[0].v&255),'MOV L,A','MVI H,0');return;
case'SHL':case'SHR':{const byte=a[0].type==='BYTE';g(a[0]);
if(a[1].k==='num'&&a[1].v<=8){for(let i=0;i<a[1].v;i++){if(e.n==='SHL')E('DAD H');else E('MOV A,H','ORA A','RAR','MOV H,A','MOV A,L','RAR','MOV L,A')}}
else{E('PUSH H');g(a[1]);E('XCHG','POP H');rt.add(e.n);E('CALL ??'+e.n)}
if(byte)E('MVI H,0');return}
case'ROL':case'ROR':{g(a[0]);if(a[1].k==='num'){E('MOV A,L');for(let i=0;i<(a[1].v&7);i++)E(e.n==='ROL'?'RLC':'RRC');E('MOV L,A','MVI H,0')}else{E('PUSH H');g(a[1]);E('XCHG','POP H');rt.add(e.n);E('CALL ??'+e.n)}return}}
err('BUILTIN '+e.n+' NOT SUPPORTED HERE')}
function gCall(s,args,want){
const np=s.params.length;if(args.length!==np)err(`${s.name} NEEDS ${np} ARGUMENT(S), GOT ${args.length}`);
if(want&&!s.type)err('UNTYPED PROCEDURE IN EXPRESSION: '+s.name);
if(s.external){const x=s.external;if(x.isis!==undefined)usesIsis=true;
if(x.isis===true){g(args[0]||num(0));E('PUSH H');g(args[1]||num(0));E('XCHG','POP B','CALL 0040H');return}
if(x.isis!==undefined){rt.add('PB');args.forEach((a,i)=>{g(a);E('SHLD ??PB+'+(i*2))});E('MVI C,'+x.isis,'LXI D,??PB','CALL 0040H');return}
               if(x.bdos){g(args[1]||num(0));E('PUSH H');g(args[0]||num(0));E('MOV C,L','POP D','CALL 0005H');if(x.bdos===2)E('MOV L,A','MVI H,0');return}
if(x.mon){if(args[0]){g(args[0]);E('MOV C,L')}E('CALL '+hx(x.mon));if(x.ret==='BYTE')E('MOV L,A','MVI H,0');else if(x.ret==='ADDRESS')E('MOV H,B','MOV L,A');return}}
if(s.reentrant){
const sv=[];for(const[l,n]of s.locals){for(let i=0;i+1<n;i+=2)sv.push(['W',l+(i?'+'+i:'')]);if(n&1)sv.push(['B',l+'+'+(n-1)])}
for(const[k,a]of sv)E(k==='W'?'LHLD '+a:'LDA '+a,k==='W'?'PUSH H':'PUSH PSW');
args.forEach(a=>{g(a);E('PUSH H')});
for(let i=args.length-1;i>=0;i--){const p=s.params[i];E('POP H');if(p)store({k:'var',s:p,idx:null,type:p.type})}
E('CALL '+s.label,'XCHG');
for(let i=sv.length-1;i>=0;i--){const[k,a]=sv[i];E(k==='W'?'POP H':'POP PSW',k==='W'?'SHLD '+a:'STA '+a)}
E('XCHG');return}
args.forEach((a,i)=>{const p=s.params[i];if(!p)return;g(a);store({k:'var',s:p,idx:null,type:p.type})});
E('CALL '+s.label)}
// 条件が偽なら lab へ飛ぶ
function condJump(e,f){
if(e.k==='num'){if(!(e.v&1))E('JMP '+f);return}
if(e.k==='bin'&&['<','>','<=','>=','=','<>'].includes(e.op)){const{l,r}=e;
if(isSimple(r)){g(l);loadDE(r)}else if(isSimple(l)){g(r);E('XCHG');g(l)}else{g(l);E('PUSH H');g(r);E('XCHG','POP H')}
rt.add('CMP');E('CALL ??CMP');
switch(e.op){case'=':E('JNZ '+f);break;case'<>':E('JZ '+f);break;case'<':E('JNC '+f);break;case'>=':E('JC '+f);break;
case'>':E('JC '+f,'JZ '+f);break;case'<=':{const t=nl('T');E('JC '+t,'JNZ '+f);L(t);break}}return}
g(e);E('MOV A,L','RAR','JNC '+f)}
// ===== 宣言 =====
function constVal(e){return e.k==='num'?e.v:null}
function parseInitList(){const items=[];do{if(peek().t==='str'){items.push({str:next().v});continue}
if(is('.')){const save=parsePrim();if(save.k==='addr'){const v=save.v;if(v.idx&&v.idx.k!=='num'){err('CONSTANT INDEX REQUIRED');continue}const off=v.idx?v.idx.v*(v.s.type==='ADDRESS'?2:1):0;items.push({sym:(v.s.based?null:v.s.label)+(off?'+'+off:'')});continue}if(save.k==='lab'){items.push({sym:save.l});continue}continue}
const e=parseExpr();const v=constVal(e);if(v===null){err('CONSTANT EXPECTED IN INITIAL/DATA LIST');continue}items.push({v})}while(accept(','));return items}
function initCount(items,type){let n=0;for(const it of items)n+=it.str!==undefined?(type==='BYTE'?it.str.length:Math.ceil(it.str.length/2)):1;return n}
function emitInit(l,type,items,pad){const out=[];let vals=[];
for(const it of items){if(it.str!==undefined){const b=[...it.str].map(c=>c.charCodeAt(0)&255);if(type==='BYTE')vals.push(...b.map(x=>hx(x)));else for(let i=0;i<b.length;i+=2)vals.push(hx(b[i]<<8|(b[i+1]||0)))}else if(it.sym)vals.push(it.sym);else vals.push(hx(type==='BYTE'?it.v&255:it.v))}
const d=type==='BYTE'?'DB':'DW';let first=true;
for(let i=0;i<vals.length;i+=12){out.push((first?l+':':'')+'\t'+d+'\t'+vals.slice(i,i+12).join(','));first=false}
if(first)out.push(l+':');
if(pad>0)out.push('\tDS\t'+pad);return out}
function parseDeclare(){do parseDeclElem();while(accept(','));expect(';')}
function parseDeclElem(){const line=peek().line;let names=[];
if(accept('(')){do names.push(ident());while(accept(','));expect(')')}else names.push(ident());
let type=null,dim=null,based=null,lit=null,at=null,init=null,isData=false,isLabel=false,ext=false;
for(;;){
if(accept('BASED')){const b=ident();const bs=lookup(b);if(!bs||bs.kind!=='var'||bs.type!=='ADDRESS'||bs.dim!==null)err('BASED VARIABLE MUST BE AN ADDRESS SCALAR: '+b);else based=bs;continue}
if(is('(')){next();if(accept('*'))dim='*';else{const e=parseExpr();dim=constVal(e);if(dim===null||dim<1){err('BAD DIMENSION');dim=1}}expect(')');continue}
if(accept('BYTE')){type='BYTE';continue}
if(accept('ADDRESS')){type='ADDRESS';continue}
if(accept('LABEL')){isLabel=true;continue}
if(accept('LITERALLY')){const t=next();if(t.t!=='str'){err('STRING EXPECTED AFTER LITERALLY');break}lit=t.v;continue}
if(accept('AT')){expect('(');if(is('.')){next();const n=ident();const s=lookup(n);at=s&&s.label?s.label:'0';if(!s)err('UNDECLARED: '+n)}else{const v=constVal(parseExpr());if(v===null)err('CONSTANT EXPECTED IN AT');at=hx(v||0)}expect(')');continue}
if(accept('DATA')){expect('(');init=parseInitList();expect(')');isData=true;continue}
if(accept('INITIAL')){expect('(');init=parseInitList();expect(')');continue}
if(accept('PUBLIC'))continue;
if(accept('EXTERNAL')){ext=true;continue}
if(is('STRUCTURE')){err('STRUCTURE IS NOT SUPPORTED');next();if(is('(')){let d=0;do{const t=next();if(t.v==='(')d++;if(t.v===')')d--}while(d>0&&peek().t!=='eof')}continue}
break}
for(const n of names){
if(lit!==null){define(n,{kind:'lit',text:lit,name:n},line);continue}
if(isLabel){define(n,{kind:'label',label:'L'+lab(n),defined:false,declared:true,name:n},line);continue}
if(ext){err('EXTERNAL VARIABLES ARE NOT SUPPORTED: '+n,line);continue}
if(!type){err('TYPE (BYTE OR ADDRESS) MISSING FOR '+n,line);type='BYTE'}
let d=dim;if(d==='*'){d=init?initCount(init,type):1}
const s=define(n,{kind:'var',type,dim:d===null?null:d,label:lab(n),based,isData,name:n},line);
if(s.isParam){if(d!==null||based||init||at)err('PARAMETER '+n+' MUST BE A SCALAR',line);frame(s.label,type==='ADDRESS'?2:1);data.push(s.label+':\tDS\t'+(type==='ADDRESS'?2:1));continue}
if(based)continue;
if(at){data.push(s.label+'\tEQU\t'+at);if(init)err('AT AND INITIAL/DATA CAN NOT BE COMBINED',line);continue}
const cnt=(d===null?1:d),w=type==='ADDRESS'?2:1;
if(init){const ic=initCount(init,type);if(ic>cnt&&dim!=='*')err('TOO MANY INITIAL VALUES FOR '+n,line);data.push(...emitInit(s.label,type,init,(cnt-Math.min(ic,cnt))*w))}
else data.push(s.label+':\tDS\t'+cnt*w);if(!init||!isData)frame(s.label,cnt*w)}}
function frame(l,n){const p=inProc();if(p&&p.reentrant)p.locals.push([l,n])}
// ===== 文 =====
let procStack=[];
function inProc(){return procStack[procStack.length-1]||null}
function parseStmt(){const t=peek();curLine=t.line;
if(t.t==='op'&&t.v===';'){next();return}
if(t.t==='id'){
switch(t.v){
case'DECLARE':next();parseDeclare();return;
case'DO':next();parseDo(null);return;
case'IF':next();parseIf();return;
case'CALL':next();parseCall();return;
case'RETURN':{next();const p=inProc();if(!is(';')){const e=parseExpr();g(e);if(p&&!p.type)err('RETURN WITH VALUE IN UNTYPED PROCEDURE')}else if(p&&p.type)err('RETURN NEEDS A VALUE');expect(';');if(p)E(p.interrupt!==null?'JMP '+p.label+'?X':'RET');else E('JMP 0000H');return}
case'GO':next();expect('TO');parseGoto();return;
case'GOTO':next();parseGoto();return;
case'HALT':next();expect(';');E('EI','HLT');return;
case'ENABLE':next();expect(';');E('EI');return;
case'DISABLE':next();expect(';');E('DI');return;
case'END':err('UNEXPECTED END');next();skipTo();return;
case'EOF':next();return;
case'PROCEDURE':err('PROCEDURE NEEDS A NAME LABEL');next();skipTo();return}
if(!KW.has(t.v)&&is(':',1)){const n=next().v;next();
if(is('PROCEDURE')){next();parseProc(n);return}
defLabel(n);if(is('DO')){next();parseDo(n);return}parseStmt();return}
parseAssign();return}
err('STATEMENT EXPECTED');next();skipTo()}
function pscope(){let s=scope;while(/\?B\d+$/.test(s.pre))s=s.parent;return s}
function defLabel(n){const ps=pscope();let s=ps.syms.get(n);if(s&&s.kind==='label'){if(s.defined)err('DUPLICATE LABEL '+n);s.defined=true}else{if(s)err('DUPLICATE DECLARATION: '+n);s={kind:'label',label:'L'+ps.pre+'?'+n,defined:true,name:n};ps.syms.set(n,s)}L(s.label)}
function parseGoto(){const n=ident();expect(';');let s=lookup(n);if(!s){const ps=pscope();s={kind:'label',label:'L'+ps.pre+'?'+n,defined:false,name:n,line:curLine};ps.syms.set(n,s)}if(s.kind!=='label'){err(n+' IS NOT A LABEL');return}E('JMP '+s.label)}
const pendingLabels=[];
function parseTarget(){const t=peek();if(t.t!=='id'||KW.has(t.v)){err('ASSIGNMENT TARGET EXPECTED');throw'sync'}
const n0=errs.length;const e=parsePrim();if(!isTarget(e)){if(errs.length===n0)err('ILLEGAL ASSIGNMENT TARGET');throw'sync'}return e}
function parseAssign(){const ts=[parseTarget()];while(accept(','))ts.push(parseTarget());expect('=');const e=parseExpr();expect(';');g(e);for(const t of ts)store(t)}
function parseCall(){const t=peek();if(t.t!=='id'){err('PROCEDURE NAME EXPECTED');throw'sync'}const n=t.v;const s=lookup(n);
if(!s&&(n==='TIME'||n==='MOVE')){next();const a=parseArgs();expect(';');
if(n==='TIME'){if(a.length!==1){err('TIME NEEDS 1 ARGUMENT');return}g(a[0]);rt.add('TIME');E('CALL ??TIME');return}
if(a.length!==3){err('MOVE NEEDS 3 ARGUMENTS');return}g(a[0]);E('PUSH H');g(a[1]);E('PUSH H');g(a[2]);E('XCHG','POP H','POP B');rt.add('MOVE');E('CALL ??MOVE');return}
if(s&&s.kind==='proc'){next();const a=parseArgs();expect(';');gCall(s,a,false);return}
if(s&&(s.kind==='var'||s.kind==='param')){const e=parseExpr();expect(';');g(e);rt.add('PCHL');E('CALL ??PCHL');return}
err(s?n+' IS NOT A PROCEDURE':'UNDECLARED PROCEDURE: '+n);next();skipTo()}
function parseIf(){const c=parseExpr();expect('THEN');const f=nl('F');condJump(c,f);parseStmt();if(is('ELSE')){next();const e=nl('E');E('JMP '+e);L(f);parseStmt();L(e)}else L(f)}
function endBlock(name){expect('END');if(peek().t==='id'&&!KW.has(peek().v)){const n=next().v;if(name&&n!==name)err(`END ${n} DOES NOT MATCH ${name}`);if(!name)err('END '+n+' HAS NO MATCHING LABEL')}expect(';')}
function body(name){while(!is('END')){if(peek().t==='eof'){err('MISSING END'+(name?' '+name:''));throw'eof'}try{parseStmt()}catch(e){if(e==='eof')throw e;skipTo()}}endBlock(name)}
let blkN=0;
function parseDo(name){
if(accept(';')){const sv=scope;scope={parent:sv,syms:new Map(),pre:sv.pre+'?B'+(++blkN)};try{body(name)}finally{checkLabels(scope);scope=sv}return}
if(accept('WHILE')){const c=parseExpr();expect(';');const top=nl('W'),end=nl('X');L(top);condJump(c,end);body(name);E('JMP '+top);L(end);return}
if(accept('CASE')){const c=parseExpr();expect(';');const tab=nl('T'),end=nl('X');g(c);E('DAD H','LXI D,'+tab,'DAD D','MOV E,M','INX H','MOV D,M','XCHG','PCHL');const cases=[];
while(!is('END')){if(peek().t==='eof'){err('MISSING END');throw'eof'}const c1=nl('C');cases.push(c1);L(c1);try{parseStmt()}catch(e){if(e==='eof')throw e;skipTo()}E('JMP '+end)}
endBlock(name);L(tab);for(let i=0;i<cases.length;i+=8)E('DW '+cases.slice(i,i+8).join(','));L(end);return}
// 繰り返し DO 変数 = 初期値 TO 終値 [BY 増分];
let v,e1,e2,st=num(1);try{v=parseTarget();if(v.k!=='var'){err('LOOP VARIABLE MUST BE A VARIABLE');throw'sync'}expect('=');e1=parseExpr();expect('TO');e2=parseExpr();if(accept('BY'))st=parseExpr();expect(';')}catch(x){if(x!=='sync')throw x;skipTo();body(name);return}
const top=nl('D'),bd=nl('B'),end=nl('X');g(e1);store(v);L(top);
if(isSimple(e2)){gLoad(v);loadDE(e2)}else{g(e2);E('PUSH H');gLoad(v);E('POP D')}
rt.add('CMP');E('CALL ??CMP','JC '+bd,'JZ '+bd,'JMP '+end);L(bd);
body(name);
gLoad(v);if(isSimple(st))loadDE(st);else{E('PUSH H');g(st);E('XCHG','POP H')}E('DAD D');
if(v.type==='BYTE')E('MOV A,H','RRC');E('PUSH PSW');store(v);E('POP PSW','JC '+end,'JMP '+top);L(end)}
function checkLabels(sc){for(const[n,s]of sc.syms)if(s.kind==='label'&&!s.defined&&!s.declared)errs.push({line:s.line||curLine,msg:'UNDEFINED LABEL '+n})}
function parseProc(name){const line=curLine;const params=[];
const sv=scope;const psc={parent:sv,syms:new Map(),pre:sv.pre+'?'+name};
if(accept('(')){do{const p=ident();const ps={kind:'param',type:null,dim:null,label:psc.pre+'?'+p,name:p};psc.syms.set(p,ps);params.push(ps)}while(accept(','));expect(')')}
let type=null,ext=false,interrupt=null,reentrant=false;
for(;;){if(accept('BYTE'))type='BYTE';else if(accept('ADDRESS'))type='ADDRESS';else if(accept('PUBLIC')){}else if(accept('REENTRANT'))reentrant=true;else if(accept('EXTERNAL'))ext=true;else if(accept('INTERRUPT')){const e=parseExpr();interrupt=constVal(e);if(interrupt===null||interrupt>7){err('INTERRUPT NUMBER MUST BE 0-7');interrupt=null}}else break}
expect(';');
const ps={kind:'proc',name,type,params,locals:[],label:'P'+sv.pre.slice(1)+'?'+name,external:null,interrupt};
if(ext){if(ISISFN[name])ps.external={isis:ISISFN[name][0]};else if(name==='ISIS')ps.external={isis:true};else if(MONFN[name])ps.external={mon:MONFN[name][0],ret:MONFN[name][2]};else if(/^MON[123]$/.test(name))ps.external={bdos:+name[3]};else err('UNKNOWN EXTERNAL PROCEDURE '+name+' (KNOWN: ISIS, MON1, MON2, MON3, '+Object.keys(ISISFN).join(', ')+', '+Object.keys(MONFN).join(', ')+')',line);if(opt.cpm&&ps.external&&ps.external.isis)err('ISIS SYSTEM CALL '+name+' CAN NOT BE USED ON CP/M (USE MON1, MON2, MON3)',line);
if(ISISFN[name]&&params.length!==ISISFN[name][1])err(`${name} SHOULD HAVE ${ISISFN[name][1]} PARAMETER(S)`,line)}
ps.reentrant=reentrant;define(name,ps,line);
scope=psc;const sb=cur;cur=[];procStack.push(ps);
try{if(!ext){L(ps.label);if(interrupt!==null){E('PUSH PSW','PUSH B','PUSH D','PUSH H');vectors.push([interrupt,ps.label])}}
while(!is('END')){if(peek().t==='eof'){err('MISSING END '+name);throw'eof'}try{if(ext&&!is('DECLARE')){err('ONLY DECLARATIONS ALLOWED IN EXTERNAL PROCEDURE');next();skipTo();continue}parseStmt()}catch(e){if(e==='eof')throw e;skipTo()}}
endBlock(name);
for(const p of params)if(!p.type)err('PARAMETER '+p.name+' NOT DECLARED IN '+name,line);
if(!ext){if(interrupt!==null){L(ps.label+'?X');E('POP H','POP D','POP B','POP PSW','EI','RET')}else E('RET');procBufs.push(cur)}}
finally{checkLabels(scope);cur=sb;scope=sv;procStack.pop()}}
// ===== プログラム全体 =====
let modName='MODULE';
try{
if(peek().t==='id'&&is(':',1)&&is('DO',2)){modName=next().v;next();next();expect(';');
try{body(modName)}catch(e){if(e!=='eof')throw e}
if(is('EOF'))next();if(peek().t!=='eof')err('TEXT AFTER END OF MODULE')}
else{while(peek().t!=='eof'){if(is('EOF')){next();break}try{parseStmt()}catch(e){if(e==='eof')break;skipTo()}}}
}catch(e){if(typeof e!=='string')errs.push({line:curLine,msg:'INTERNAL ERROR: '+e})}
checkLabels(root);
const main=cur;
// ===== 実行時ルーチン =====
const RT={
NEG:['??NEG:','MOV A,L','CMA','MOV L,A','MOV A,H','CMA','MOV H,A','INX H','RET'],
CMP:['??CMP:','MOV A,H','CMP D','RNZ','MOV A,L','CMP E','RET'],
LT:['??LT:','CALL ??CMP','LXI H,0','RNC','DCR L','RET'],
GE:['??GE:','CALL ??CMP','LXI H,0','RC','DCR L','RET'],
EQ:['??EQ:','CALL ??CMP','LXI H,0','RNZ','DCR L','RET'],
NE:['??NE:','CALL ??CMP','LXI H,0','RZ','DCR L','RET'],
GT:['??GT:','CALL ??CMP','LXI H,0','RC','RZ','DCR L','RET'],
LE:['??LE:','CALL ??CMP','LXI H,0FFH','RC','RZ','INR L','RET'],
MUL:['??MUL:','MOV B,H','MOV C,L','LXI H,0','MVI A,16','??ML1:','DAD H','XCHG','DAD H','XCHG','JNC ??ML2','DAD B','??ML2:','DCR A','JNZ ??ML1','RET'],
DIV:['??DIV:','MOV A,D','ORA E','JNZ ??DV0','XCHG','LXI H,0FFFFH','RET','??DV0:','MOV B,H','MOV C,L','LXI H,0','MVI A,16','??DV1:','PUSH PSW','MOV A,C','ADD A','MOV C,A','MOV A,B','RAL','MOV B,A','MOV A,L','RAL','MOV L,A','MOV A,H','RAL','MOV H,A','JC ??DVF','MOV A,L','SUB E','MOV L,A','MOV A,H','SBB D','MOV H,A','JNC ??DV2','DAD D','JMP ??DV3','??DVF:','MOV A,L','SUB E','MOV L,A','MOV A,H','SBB D','MOV H,A','??DV2:','INR C','??DV3:','POP PSW','DCR A','JNZ ??DV1','XCHG','MOV H,B','MOV L,C','RET'],
MOD:['??MOD:','CALL ??DIV','XCHG','RET'],
SHL:['??SHL:','MOV A,E','ORA A','RZ','??SL1:','DAD H','DCR A','JNZ ??SL1','RET'],
SHR:['??SHR:','MOV B,E','INR B','??SR0:','DCR B','RZ','MOV A,H','ORA A','RAR','MOV H,A','MOV A,L','RAR','MOV L,A','JMP ??SR0'],
ROL:['??ROL:','MOV A,L','MOV B,E','INR B','??RL1:','DCR B','JZ ??RL2','RLC','JMP ??RL1','??RL2:','MOV L,A','MVI H,0','RET'],
ROR:['??ROR:','MOV A,L','MOV B,E','INR B','??RR1:','DCR B','JZ ??RR2','RRC','JMP ??RR1','??RR2:','MOV L,A','MVI H,0','RET'],
MOVE:['??MOVE:','MOV A,B','ORA C','RZ','MOV A,M','STAX D','INX H','INX D','DCX B','JMP ??MOVE'],
TIME:['??TIME:','MOV A,L','ORA A','RZ','MVI B,13','??TM1:','DCR B','JNZ ??TM1','DCR L','JMP ??TIME'],
PCHL:['??PCHL:','PCHL']};
const out=[];const T=s=>out.push(/:$/.test(s)?s:'\t'+s.replace(' ','\t'));
out.push('; PL/M-80 COMPILER OUTPUT (ORIGINAL IMPLEMENTATION) - MODULE '+modName);
out.push('\tORG\t'+hx(ORG));
out.push('??START:\tLXI\tSP,??STACK');
for(const s of main)out.push(s.replace(/^\t(\S+) /,'\t$1\t'));
out.push('\tJMP\t0000H\t\t;END OF PROGRAM');
for(const b of procBufs)for(const s of b)out.push(s.replace(/^\t(\S+) /,'\t$1\t'));
if(rt.size)out.push('; ----- RUNTIME -----');
for(const k of Object.keys(RT))if(rt.has(k))for(const s of RT[k])T(s);
out.push('; ----- DATA -----');
if(rt.has('PB'))out.push('??PB:\tDS\t10');
for(const s of data)out.push(s);
out.push('??STKB:\tDS\t'+(opt.stack||128));
out.push('??STACK:');
out.push('??MEMORY:');
for(const[n,l]of vectors){out.push('\tORG\t'+hx(n*8));out.push('\tJMP\t'+l)}
out.push('\tEND\t??START');
errs.sort((a,b)=>a.line-b.line);
const seen=new Set();const uniq=errs.filter(e=>{const k=e.line+e.msg;if(seen.has(k))return false;seen.add(k);return true});
return{asm:out.join('\n')+'\n',errors:uniq,module:modName,usesIsis}}
G.PLM80={compile};
})(typeof window!=='undefined'?window:globalThis);
