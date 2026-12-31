// INTELLEC-8080 エミュレータ 画面と実機の制御
{
const $=i=>document.getElementById(i);
const H=Asm8080.hex;
// ===== 実機 =====
const mem=new Uint8Array(65536);
let romName='内蔵モニタ',romProtect=true;
const kbd=[],reader=[];let punch='',printer='',idle=0;
const bus={
rd:a=>mem[a],
wr:(a,v)=>{if(a>=0xf800&&romProtect)return;mem[a]=v},
inp:p=>{switch(p){
case 0xf6:{idle=0;return kbd.length?kbd.shift():0}
case 0xf7:{if(kbd.length){idle=0;return 3}idle++;return 1}
case 0xf8:return reader.length?reader.shift():0;
case 0xf9:return reader.length?3:1;
case 0xfb:case 0xfd:return 1;
default:return(p>=0xe0&&p<=0xe7&&typeof CPM!=='undefined')?CPM.inp(p):0xff}},
out:(p,v)=>{if(p>=0xe0&&p<=0xe7&&typeof CPM!=='undefined')CPM.out(p,v);else if(p===0xf6)term.put(v);else if(p===0xfa){punch+=String.fromCharCode(v&127);dirty.punch=true}else if(p===0xfc){printer+=String.fromCharCode(v&127);dirty.prn=true}}};
const cpu=new I8080(bus);
if(typeof CPM!=='undefined')CPM.attach(mem,bus.wr);
const dirty={punch:false,prn:false};
let monSym=null;
function loadMonitor(){const r=Asm8080.assemble(MONITOR_SRC);if(r.errors.length){console.error(r.errors);return}
for(let a=0xf800;a<=0xffff;a++)mem[a]=0xff;for(const[a,b]of r.bytes)mem[a]=b;romName='内蔵モニタ (ISIS互換オリジナル)';monSym=r.sym}
// ===== 端末 =====
const COLS=80,ROWS=24;
const term={buf:[],cx:0,cy:0,dirty:true,
clear(){this.buf=Array.from({length:ROWS},()=>Array(COLS).fill(' '));this.cx=this.cy=0;this.dirty=true},
lf(){this.cy++;if(this.cy>=ROWS){this.buf.shift();this.buf.push(Array(COLS).fill(' '));this.cy=ROWS-1}},
put(v){v&=127;this.dirty=true;
if(v===13)this.cx=0;else if(v===10)this.lf();else if(v===8){if(this.cx>0)this.cx--}else if(v===9){this.cx=Math.min(COLS-1,(this.cx+8)&~7)}
else if(v===12)this.clear();else if(v===7){const s=$('crt');s.classList.remove('bell');void s.offsetWidth;s.classList.add('bell')}
else if(v>=32&&v<127){this.buf[this.cy][this.cx]=String.fromCharCode(v);this.cx++;if(this.cx>=COLS){this.cx=0;this.lf()}}},
render(){if(!this.dirty)return;this.dirty=false;
const esc=c=>c==='<'?'&lt;':c==='>'?'&gt;':c==='&'?'&amp;':c;
$('scr').innerHTML=this.buf.map((row,y)=>{if(y!==this.cy)return row.map(esc).join('');
return row.slice(0,this.cx).map(esc).join('')+'<span class="cur">'+esc(row[this.cx]||' ')+'</span>'+row.slice(this.cx+1).map(esc).join('')}).join('\n')}};
term.clear();
// 80桁が画面幅に収まるよう文字の大きさを合わせる
function fitCrt(){const c=$('crt'),s=$('scr');const w=c.clientWidth-30;s.style.fontSize='20px';const pw=s.getBoundingClientRect().width||1;s.style.fontSize=Math.max(10,Math.min(22,20*w/pw)).toFixed(2)+'px'}
const fitObs=new ResizeObserver(fitCrt);fitObs.observe($('crt'));if(document.fonts)document.fonts.ready.then(fitCrt);
// ===== ISIS-II 互換モード =====
let mode='mon';
const isis=makeIsis({mem,cpu,term,kbd,wr:bus.wr,reader,toHex:(b,e)=>toHex(b,e),monSym:()=>monSym,status:s=>setStatus(s),lp:b=>{for(const x of b)printer+=String.fromCharCode(x&127);dirty.prn=true},punch:b=>{for(const x of b)punch+=String.fromCharCode(x&127);dirty.punch=true}});
function sendKeys(s){for(const ch of s){const c=ch.charCodeAt(0);if(c<128)kbd.push(c===10?13:c)}}
// ===== 実行制御 =====
let running=false,speed='2m',lastT=0,tempBp=-1,status='';
const bps=new Set();
function setStatus(s){status=s;$('st').textContent=s}
function start(){if(running)return;running=true;lastT=performance.now();setStatus('実行中');updButtons();requestAnimationFrame(frame)}
function stop(msg){running=false;tempBp=-1;setStatus(msg||'停止');updButtons();refresh(true)}
function frame(t){if(!running)return;
const dt=Math.min(100,t-lastT);lastT=t;
const target=speed==='max'?1e9:Math.max(1,dt)*2000;
const tLimit=performance.now()+(speed==='max'?14:10);
const c0=cpu.cycles;let first=true,n=0;idle=0;
if(mode==='isis'){isis.checkAbort();if(isis.state==='cli'){isis.cliTick();refresh(false);requestAnimationFrame(frame);return}}
while(cpu.cycles-c0<target){
if(!first&&(bps.has(cpu.pc)||cpu.pc===tempBp)){stop(cpu.pc===tempBp?'ステップオーバー完了':'ブレークポイント '+H(cpu.pc,4)+'H で停止');return}
first=false;
if(mode==='isis'){if(cpu.pc===0x40){const r=isis.syscall();if(r==='wait'||r==='exit'||isis.state!=='prog')break;continue}if(cpu.pc===0){isis.exitProg();break}}
cpu.step();
if(cpu.halt&&!cpu.ie){stop('HLT 命令で停止 ('+H((cpu.pc-1)&0xffff,4)+'H)');return}
if(idle>300)break;
if((++n&4095)===0&&performance.now()>tLimit)break}
refresh(false);requestAnimationFrame(frame)}
function stepOne(){if(running)return;cpu.halt=false;
if(mode==='isis'&&isis.state!=='prog'){setStatus('ISIS-II のコマンド待ちです。実行ボタンで再開してください。');return}
if(mode==='isis'&&cpu.pc===0x40){const r=isis.syscall();if(r==='wait'){setStatus('ISIS システムコール：キー入力待ち。実行ボタンで再開してください。');refresh(true);return}}else if(mode==='isis'&&cpu.pc===0){isis.exitProg();refresh(true);return}else cpu.step();setStatus('1命令実行: PC='+H(cpu.pc,4)+'H');refresh(true)}
function stepOver(){if(running)return;const op=mem[cpu.pc];
const isCall=op===0xcd||(op&0xc7)===0xc4||op===0xdd||op===0xed||op===0xfd;const isRst=(op&0xc7)===0xc7;
if(isCall||isRst){tempBp=(cpu.pc+(isCall?3:1))&0xffff;cpu.step();if(cpu.pc===tempBp){tempBp=-1;refresh(true);return}start()}else stepOne()}
function reset(){running=false;cpu.reset();kbd.length=0;
if(mode==='isis'){isis.boot();refresh(true);start();return}
cpu.pc=0xf800;term.put(13);term.put(10);if(mode==='cpm'){sendKeys('B\r');setStatus('CP/M 2.2 を C: から起動します（モニタの B コマンド）');}else setStatus('リセット');refresh(true);start()}
function setMode(m){mode=m;$('mode').value=m;document.body.classList.toggle('isis',m==='isis');document.body.classList.toggle('cpm',m==='cpm');if(m!=='isis'){isis.state='off';term.clear()}dsTarget();reset();crt.focus()}
// ===== CP/M モード：コンパイル結果を CP/M ディスクの .COM にし、0100H から実行する =====
function cpmLang(){try{return lang==='basic'||lang==='c'||lang==='smallc'}catch(e){return false}}
function dsTarget(){const n=$('dsname'),b=$('dssave');if(!n||!b)return;const c=mode==='cpm'||cpmLang();b.textContent=c?'CP/M ディスクに保存':'ISIS ディスクに保存';n.value=(c?'C:':':F0:')+n.value.replace(/^(:F\d:|[A-P]:)/i,'')}
function cpmActive(){return typeof CPM!=='undefined'&&mem[0]===0xC3&&mem[5]===0xC3&&(mem[6]|mem[7]<<8)>=0x8000}
function cpmName(ext){const m=/^(?:([A-P]):)?([A-Z0-9$_-]{1,8})(\.[A-Z0-9]{0,3})?$/.exec($('dsname').value.trim().toUpperCase());if(!m)return null;return{d:m[1]?m[1].charCodeAt(0)-65:2,dl:(m[1]||'C')+':',n:m[2],e:(m[3]||'').slice(1),ext}}
function cpmWarm(){if(!cpmActive())return;kbd.length=0;cpu.halt=false;cpu.pc=0;term.put(13);term.put(10);start()}
function cpmDone(r,run){const msg=$('asmmsg');let lo=0x10000,hi=-1;for(const a of r.bytes.keys()){lo=Math.min(lo,a);hi=Math.max(hi,a)}if(lo<0x100||hi>=0xC000){msg.textContent+=' ※ CP/M のプログラムは 0100H～BFFFH に置いてください（アセンブラなら ORG 100H）。CP/M ディスクには保存していません。';return}const f=cpmName();if(!f||f.d>=CPM.DRV.length){msg.textContent+=' ※ 下の保存欄のファイル名が正しくありません（例 C:PROG.PLM）。';return}const bin=new Uint8Array(((hi-0x100+128)>>7)<<7);for(const[a,b]of r.bytes)bin[a-0x100]=b;const e=CPM.writeFile(f.d,0,f.n+'.COM',bin);CPM.refresh();if(e){msg.textContent+=' ※ '+f.dl+f.n+'.COM を書けませんでした：'+e;return}msg.textContent=`${r.plm?'コンパイル成功。':''}CP/M の ${f.dl}${f.n}.COM（0100H～${H(hi,4)}H、${bin.length} バイト）に保存しました。`;if(!cpmActive()){msg.textContent+=run?' CP/M がまだ起動していないので実行できません。「リセット」で起動してから、もう一度押してください。':' CP/M で「'+f.n+'」と打つと実行します。';return}if(!run){msg.textContent+=' ディスクの内容が変わったので CP/M をウォームブートしました。「'+f.n+'」と打つと実行します。';cpmWarm();return}msg.textContent+=' CP/M のプログラムとして実行します。';kbd.length=0;const cd=mem[4]&15,us=mem[4]>>4;mem[0x80]=0;mem[0x81]=0;for(const b of[0x5C,0x6C]){mem[b]=0;for(let i=1;i<12;i++)mem[b+i]=32;for(let i=12;i<16;i++)mem[b+i]=0}mem[0x7C]=0;const t=[0x0E,0x0D,0xCD,5,0,0x0E,0x20,0x1E,us,0xCD,5,0,0x0E,0x0E,0x1E,cd,0xCD,5,0,0xC3,r.entry&255,r.entry>>8];t.forEach((b,i)=>mem[0xBFE0+i]=b);mem[0xBFDE]=0;mem[0xBFDF]=0;cpu.halt=false;cpu.sp=0xBFDE;cpu.pc=0xBFE0;term.put(13);term.put(10);start();crt.focus()}
// BASIC と C：ソースを C: に保存し、CP/M の SUBMIT（A:$$$.SUB）で CC・CLINK・実行や BASIC を自動で打ち込む
// Small-C は SMALLC・ASM・LOAD・実行
function langRun(run){const msg=$('asmmsg'),SC=lang==='smallc',C=lang==='c'||SC,ext=C?'C':'BAS';$('asmerr').hidden=true;$('lst').textContent='';lastAsm=null;
if(typeof CPM==='undefined'||!CPM.ready()){msg.textContent='CP/M のディスクを準備中です。少し待ってからもう一度押してください。';return}
if(SC&&!['SMALLC.COM','CRUN.ASM'].every(n=>CPM.list(2).some(x=>x.user===0&&x.name===n))){msg.textContent='C: に Small-C（SMALLC.COM と CRUN.ASM）が見つかりません。「CP/M」タブの「標準ファイル」で入れ直してください。';return}
if(lang==='c'&&!CPM.list(2).some(x=>x.name==='CC.COM')){msg.textContent='C: に BDS C（CC.COM）が見つかりません。「CP/M」タブの「標準ファイル」で入れ直してください。';return}
const f=cpmName();if(!f){msg.textContent=`下の保存欄のファイル名が正しくありません（例 C:PROG.${ext}、名前は英数字8文字まで）。`;return}
const n=f.n,t=src.value.replace(/\r?\n/g,'\r\n');if(/[^\x00-\x7f]/.test(t)){msg.textContent='CP/M では半角の英数字・記号（ASCII）だけが使えます。日本語などの全角文字を消してください。';return}
const u=new Uint8Array(((t.length+1+127)>>7)<<7).fill(0x1A);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);let e=CPM.writeFile(2,0,n+'.'+ext,u);if(e){msg.textContent='保存できませんでした：'+e;return}
const cmds=SC?['SMALLC '+n,'ASM '+n+'.CCZ','LOAD '+n].concat(run?[n]:[]):C?['CC '+n,'CLINK '+n].concat(run?[n]:[]):run?['BASIC '+n]:[];let m=`CP/M の C:${n}.${ext} に保存しました。`+(f.d!==2?'（BASIC と C のファイルは C: に置きます）':'');
if(cmds.length){const sub=new Uint8Array(128*cmds.length);cmds.slice().reverse().forEach((c,i)=>{sub[i*128]=c.length;for(let j=0;j<c.length;j++)sub[i*128+1+j]=c.charCodeAt(j)});e=CPM.writeFile(0,cpmActive()?mem[4]>>4:0,'$$$.SUB',sub);if(e){msg.textContent=m+' 自動実行の準備に失敗しました：'+e;return}
m+=` CP/M が「${cmds.join('」→「')}」を順に自動で実行します。`+(SC?'コンパイルの誤りは画面に出ます。'+(speed!=='max'?'2 MHz では 1 本に 30 秒ほどかかります。速度を「最高速」にすると数秒です。':''):C?'コンパイルやリンクの誤りは画面に出ます。':'終わったら BYE で CP/M に戻ります。')}else m+=` CP/M で「BASIC ${n}」と打つと実行します。`;
CPM.refresh();if(mode!=='cpm'){msg.textContent=m+'（BASIC と C は CP/M で動くので、モードを CP/M 2.2 に切り替えました）';setMode('cpm')}else{msg.textContent=m;if(cpmActive())cpmWarm();else reset()}crt.focus()}
$('dssave').addEventListener('click',e=>{if(mode!=='cpm'&&!cpmLang())return;e.stopImmediatePropagation();const m=$('dsmsg'),f=cpmName();if(!f||!f.e||f.d>=CPM.DRV.length){m.textContent='ファイル名が正しくありません（例 C:PROG.PLM、名前8文字・拡張子3文字まで）';return}const t=src.value.replace(/\r?\n/g,'\r\n');const u=new Uint8Array(((t.length+1+127)>>7)<<7).fill(0x1A);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i)&127;const er=CPM.writeFile(f.d,0,f.n+'.'+f.e,u);CPM.refresh();m.textContent=er?'保存できませんでした：'+er:`CP/M の ${f.dl}${f.n}.${f.e} に保存しました（${u.length} バイト）。`+(cpmActive()?'CP/M をウォームブートしました。':'');if(!er)cpmWarm()},true);
dsTarget();
function updButtons(){$('run').disabled=running;$('stop').disabled=!running;$('step').disabled=running;$('over').disabled=running;
document.querySelectorAll('.reg input').forEach(e=>e.readOnly=running);$('led-run').classList.toggle('on',running)}
// ===== 表示 =====
const REGS=[['A',1],['F',1],['B',1],['C',1],['D',1],['E',1],['H',1],['L',1],['SP',2],['PC',2]];
const FLAGS=[['S','fs'],['Z','fz'],['AC','fac'],['P','fp'],['CY','fcy']];
function regGet(n){return n==='SP'?cpu.sp:n==='PC'?cpu.pc:n==='F'?cpu.f:cpu[n.toLowerCase()]}
function regSet(n,v){if(n==='SP')cpu.sp=v&0xffff;else if(n==='PC')cpu.pc=v&0xffff;else if(n==='F')cpu.f=v&255;else cpu[n.toLowerCase()]=v&255}
$('regs').innerHTML=REGS.map(([n,w])=>`<label class="reg"><span>${n}</span><input id="r_${n}" maxlength="${w*2}" spellcheck="false" autocomplete="off"></label>`).join('');
$('flags').innerHTML=FLAGS.map(([n])=>`<span class="flag" id="f_${n}"><i></i>${n}</span>`).join('');
REGS.forEach(([n,w])=>{const e=$('r_'+n);e.addEventListener('change',()=>{const v=parseInt(e.value,16);if(!isNaN(v)&&!running){regSet(n,v)}refresh(true)});e.addEventListener('keydown',ev=>{if(ev.key==='Enter')e.blur()})});
$('leds').innerHTML='<div class="ledrow"><b>ADDRESS</b>'+Array.from({length:16},(_,i)=>`<i id="la${15-i}"></i>`).join('')+'</div><div class="ledrow"><b>DATA</b>'+Array.from({length:8},(_,i)=>`<i id="ld${7-i}"></i>`).join('')+'</div>';
let disStart=0xf800,memAddr=0x0100,frameN=0;
function refresh(full){frameN++;term.render();
if(!full&&frameN%3)return;
REGS.forEach(([n,w])=>{const e=$('r_'+n);if(document.activeElement!==e)e.value=H(regGet(n),w*2)});
FLAGS.forEach(([n,k])=>$('f_'+n).classList.toggle('on',!!cpu[k]));
const pc=cpu.pc;for(let i=0;i<16;i++)$('la'+i).classList.toggle('on',!!(pc>>i&1));for(let i=0;i<8;i++)$('ld'+i).classList.toggle('on',!!(mem[pc]>>i&1));
$('cyc').textContent=cpu.cycles.toLocaleString();
if(full||frameN%6===0){renderDis();renderMem()}
if(dirty.punch){dirty.punch=false;$('punch').value=punch}
if(dirty.prn){dirty.prn=false;$('prn').textContent=printer}
$('rdrn').textContent=reader.length}
function disLines(from,n){const out=[];let a=from;for(let i=0;i<n;i++){const d=Asm8080.dis(x=>mem[x],a);out.push({a,d});a=(a+d.n)&0xffff}return out}
function renderDis(){const N=18;const pc=cpu.pc;
if($('follow').checked){let ls=disLines(disStart,N);if(!ls.slice(0,N-3).some(l=>l.a===pc))disStart=pc}
const ls=disLines(disStart,N);
$('dis').innerHTML=ls.map(({a,d})=>{const bytes=Array.from({length:d.n},(_,i)=>H(mem[(a+i)&0xffff],2)).join(' ');
return`<div class="dl${a===pc?' pc':''}${bps.has(a)?' bp':''}" data-a="${a}"><i></i><span class="ad">${H(a,4)}</span><span class="by">${bytes}</span><span class="mn">${d.t}</span></div>`}).join('')}
function renderMem(){const rows=[];const sp=cpu.sp,pc=cpu.pc,hl=cpu.hl;
for(let r=0;r<12;r++){const base=(memAddr+r*16)&0xffff;let hx='',as='';
for(let c=0;c<16;c++){const a=(base+c)&0xffff,v=mem[a];const cls=a===pc?'mpc':a===sp?'msp':a===hl?'mhl':'';
hx+=(cls?`<b class="${cls}">`:'')+H(v,2)+(cls?'</b>':'')+(c===7?'  ':' ');as+=v>=32&&v<127?String.fromCharCode(v).replace('&','&amp;').replace('<','&lt;').replace('>','&gt;'):'.'}
rows.push(`<span class="ad">${H(base,4)}</span>  ${hx} ${as}`)}
$('mem').innerHTML=rows.join('\n')}
$('dis').addEventListener('click',e=>{const l=e.target.closest('.dl');if(!l)return;const a=+l.dataset.a;bps.has(a)?bps.delete(a):bps.add(a);renderDis();renderBpList()});
function renderBpList(){$('bplist').textContent=bps.size?[...bps].sort((x,y)=>x-y).map(a=>H(a,4)+'H').join('  '):'なし'}
$('disgo').addEventListener('click',()=>{const v=parseInt($('disaddr').value,16);if(!isNaN(v)){$('follow').checked=false;disStart=v&0xffff;renderDis()}});
$('disaddr').addEventListener('keydown',e=>{if(e.key==='Enter')$('disgo').click()});
$('bpclr').addEventListener('click',()=>{bps.clear();renderDis();renderBpList()});
$('memgo').addEventListener('click',()=>{const v=parseInt($('memaddr').value,16);if(!isNaN(v)){memAddr=v&0xfff0;renderMem()}});
$('memaddr').addEventListener('keydown',e=>{if(e.key==='Enter')$('memgo').click()});
$('memup').addEventListener('click',()=>{memAddr=(memAddr-0xc0)&0xffff;renderMem()});
$('memdn').addEventListener('click',()=>{memAddr=(memAddr+0xc0)&0xffff;renderMem()});
// ===== ボタン =====
$('run').addEventListener('click',()=>{cpu.halt=false;start();$('crt').focus()});
$('stop').addEventListener('click',()=>stop('停止 (PC='+H(cpu.pc,4)+'H)'));
$('step').addEventListener('click',stepOne);
$('over').addEventListener('click',stepOver);
$('reset').addEventListener('click',()=>{reset();$('crt').focus()});
$('speed').addEventListener('change',e=>speed=e.target.value);
$('mode').addEventListener('change',e=>setMode(e.target.value));
addEventListener('keydown',e=>{if(e.key==='F5'&&!e.ctrlKey){e.preventDefault();running?stop():$('run').click()}else if(e.key==='F10'){e.preventDefault();stepOver()}else if(e.key==='F11'){e.preventDefault();stepOne()}});
// ===== キーボード =====
const crt=$('crt');
crt.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key.length===1&&/[a-z@\[\]\\^_]/i.test(e.key)){if(e.key.toLowerCase()==='v')return;e.preventDefault();kbd.push(e.key.toUpperCase().charCodeAt(0)&31);return}
if(e.metaKey||e.altKey)return;
const m={Enter:13,Backspace:8,Escape:27,Tab:9,Delete:127};
if(m[e.key]!==undefined){e.preventDefault();kbd.push(m[e.key]);return}
if(e.key.length===1){const c=e.key.charCodeAt(0);if(c<128){e.preventDefault();kbd.push(c)}}});
crt.addEventListener('paste',e=>{e.preventDefault();sendKeys((e.clipboardData||window.clipboardData).getData('text').replace(/\r\n/g,'\r'))});
crt.addEventListener('click',()=>crt.focus());
$('mline').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();sendKeys($('mline').value+'\r');$('mline').value=''}});
$('msend').addEventListener('click',()=>{sendKeys($('mline').value+'\r');$('mline').value=''});
$('mesc').addEventListener('click',()=>kbd.push(27));
$('cls').addEventListener('click',()=>{term.clear();term.render()});
// ===== タブ =====
document.querySelectorAll('.tabs button').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));document.querySelectorAll('.pane').forEach(p=>p.hidden=p.id!==b.dataset.p)}));
// ===== アセンブラ =====
const src=$('src');
// 言語（アセンブラ / PL/M-80）
const PLM_SAMPLES=Object.entries(typeof ISIS_FILES!=='undefined'?ISIS_FILES:{}).filter(([k])=>k.endsWith('.PLM')).map(([k,v])=>({name:k,src:v}));
const BAS_SAMPLES=Object.entries(typeof ISIS_FILES!=='undefined'?ISIS_FILES:{}).filter(([k])=>k.endsWith('.BAS')).map(([k,v])=>({name:k,src:v,file:k}));
let lang='asm';try{const l=localStorage.getItem('i8080-lang');if(['asm','plm','basic','c','smallc'].includes(l))lang=l}catch(e){}
const srcKey=()=>({asm:'i8080-src',plm:'i8080-plm',basic:'i8080-bas',c:'i8080-c',smallc:'i8080-sc'})[lang];
const curSamples=()=>({asm:SAMPLES,plm:PLM_SAMPLES,basic:BAS_SAMPLES,c:typeof C_SAMPLES!=='undefined'?C_SAMPLES:[],smallc:typeof SC_SAMPLES!=='undefined'?SC_SAMPLES:[]})[lang];
function setLang(l,init){if(!init)save();lang=l;$('lang').value=l;try{localStorage.setItem('i8080-lang',l)}catch(e){}
const B=l==='basic';$('asm').textContent=B?'CP/M ディスクに保存':l==='asm'?'アセンブル':'コンパイル';$('asmrun').textContent=B?'実行':l==='asm'?'アセンブルして実行':'コンパイルして実行';$('tohex').hidden=B||l==='c'||l==='smallc';
src.setAttribute('aria-label',{asm:'アセンブリのソース',plm:'PL/M-80 のソース',basic:'BASIC のソース',c:'C のソース',smallc:'Small-C のソース'}[l]);
const dn=$('dsname');if(dn)dn.value=dn.value.replace(/\.(ASM|PLM|BAS|C)$/i,{asm:'.ASM',plm:'.PLM',basic:'.BAS',c:'.C',smallc:'.C'}[l]);dsTarget();
$('sample').innerHTML='<option value="">サンプルを選ぶ…</option>'+curSamples().map((s,i)=>`<option value="${i}">${s.name}</option>`).join('');
let v=null;try{v=localStorage.getItem(srcKey())}catch(e){}src.value=v||(curSamples()[0]||{src:''}).src;
$('asmerr').hidden=true;$('asmmsg').textContent='';$('lst').textContent='';lastAsm=null}
$('lang').addEventListener('change',e=>setLang(e.target.value));
$('sample').addEventListener('change',e=>{if(e.target.value==='')return;const sm=curSamples()[+e.target.value];src.value=sm.src;if(sm.file)$('dsname').value=(mode==='cpm'||cpmLang()?'C:':':F0:')+sm.file;save();e.target.value=''});
function save(){try{localStorage.setItem(srcKey(),src.value)}catch(e){}}
src.addEventListener('input',save);
src.addEventListener('keydown',e=>{if(e.key==='Tab'){e.preventDefault();const s=src.selectionStart,t=src.selectionEnd;src.setRangeText('\t',s,t,'end');save()}});
let lastAsm=null;
setLang(lang,true);
function doAsm(){const err=$('asmerr');let plm=null;
if(lang==='plm'){plm=PLM80.compile(src.value,mode==='cpm'?{org:0x100,cpm:true}:{});
if(plm.errors.length){lastAsm=null;err.innerHTML=plm.errors.map(e=>`<li data-l="${e.line}">${e.line} 行目: ${e.msg.replace(/</g,'&lt;')}</li>`).join('');err.hidden=false;$('asmmsg').textContent=`コンパイルエラー ${plm.errors.length} 件。メモリには書き込んでいません。`;$('lst').textContent='';return null}}
const r=Asm8080.assemble(plm?plm.asm:src.value);lastAsm=r;r.plm=plm;
if(plm&&r.errors.length){err.innerHTML=r.errors.map(e=>`<li>コード生成の内部エラー (生成コード ${e.line} 行目): ${e.msg.replace(/</g,'&lt;')}</li>`).join('');err.hidden=false;$('asmmsg').textContent='';$('lst').textContent=Asm8080.listingText(r);return null}
if(r.errors.length){err.innerHTML=r.errors.map(e=>`<li data-l="${e.line}">${e.line} 行目: ${e.msg.replace(/</g,'&lt;')}</li>`).join('');err.hidden=false;$('asmmsg').textContent=`エラー ${r.errors.length} 件。メモリには書き込んでいません。`;$('lst').textContent=Asm8080.listingText(r);return null}
err.hidden=true;let lo=0x10000,hi=-1,rom=0;
for(const[a,b]of r.bytes){if(a>=0xf800&&romProtect){rom++;continue}mem[a]=b;lo=Math.min(lo,a);hi=Math.max(hi,a)}
const entry=r.start!==null?r.start:(r.bytes.size?lo:0);r.entry=entry;
$('asmmsg').textContent=r.bytes.size?`${r.bytes.size} バイトを ${H(lo,4)}H～${H(hi,4)}H に書き込みました。実行開始は ${H(entry,4)}H。モニタで「G ${H(entry,4)}」と打つと実行します。`+(rom?` (ROM 領域の ${rom} バイトは書き込み禁止のため無視)`:''):'出力するコードがありません。';
if(plm){$('asmmsg').textContent='コンパイル成功。'+$('asmmsg').textContent+(plm.usesIsis&&mode!=='isis'?' ※ ISIS-II のシステムコールを使っているので、上の「モード」を ISIS-II にしてから実行してください。':'')}
$('lst').textContent=(plm?'; ----- PL/M-80 から生成した 8080 コード -----\n':'')+Asm8080.listingText(r);refresh(true);return r}
$('asm').addEventListener('click',()=>{if(cpmLang()){langRun(false);return}const r=doAsm();if(r&&mode==='cpm')cpmDone(r,false)});
$('asmrun').addEventListener('click',()=>{if(cpmLang()){langRun(true);return}const r=doAsm();if(!r||!r.bytes.size)return;if(mode==='cpm'){cpmDone(r,true);return}
if(r.plm&&r.plm.usesIsis&&mode!=='isis')return;
if(mode==='isis'){if(isis.state!=='cli'){$('asmmsg').textContent+=' （ISIS-II でプログラム実行中のため、終わってからもう一度押してください）';return}term.put(13);term.put(10);isis.runAt(r.entry);start();crt.focus();return}
sendKeys('G '+H(r.entry,4)+'\r');start();crt.focus()});
$('asmerr').addEventListener('click',e=>{const li=e.target.closest('li');if(!li)return;const n=+li.dataset.l;const lines=src.value.split('\n');let p=0;for(let i=0;i<n-1;i++)p+=lines[i].length+1;src.focus();src.setSelectionRange(p,p+(lines[n-1]||'').length)});
function toHex(bytes,entry){const addrs=[...bytes.keys()].sort((a,b)=>a-b);let out='',i=0;
while(i<addrs.length){const st=addrs[i];const rec=[bytes.get(st)];i++;while(i<addrs.length&&addrs[i]===st+rec.length&&rec.length<16){rec.push(bytes.get(addrs[i]));i++}
let sum=rec.length+(st>>8)+(st&255);rec.forEach(b=>sum+=b);out+=':'+H(rec.length,2)+H(st,4)+'00'+rec.map(b=>H(b,2)).join('')+H((-sum)&255,2)+'\n'}
entry=(entry||0)&0xffff;return out+':00'+H(entry,4)+'01'+H((-(1+(entry>>8)+(entry&255)))&255,2)+'\n'}
$('tohex').addEventListener('click',()=>{const r=lastAsm&&!lastAsm.errors.length?lastAsm:doAsm();if(!r)return;$('rdr').value=toHex(r.bytes,r.entry);setReader();document.querySelector('[data-p="p-tape"]').click()});
// ===== テープ =====
function setReader(){reader.length=0;for(const ch of $('rdr').value.replace(/\r?\n/g,'\r\n'))reader.push(ch.charCodeAt(0)&127);$('rdrn').textContent=reader.length}
$('rdrset').addEventListener('click',setReader);
$('punchcopy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(punch);$('punchcopy').textContent='コピーしました'}catch(e){$('punch').select();$('punchcopy').textContent='選択しました。Ctrl+C でコピー'}setTimeout(()=>$('punchcopy').textContent='コピー',1500)});
$('punchclr').addEventListener('click',()=>{punch='';$('punch').value=''});
$('punch2rdr').addEventListener('click',()=>{$('rdr').value=punch;setReader()});
$('prnclr').addEventListener('click',()=>{printer='';$('prn').textContent=''});
// ===== ROM =====
function parseIntelHex(t){const out=new Map();for(const line of t.split(/\r?\n/)){const l=line.trim();if(!l.startsWith(':'))continue;
const n=parseInt(l.substr(1,2),16),a=parseInt(l.substr(3,4),16),ty=parseInt(l.substr(7,2),16);if(ty===1)break;if(ty!==0)continue;for(let i=0;i<n;i++)out.set((a+i)&0xffff,parseInt(l.substr(9+i*2,2),16))}return out}
$('romfile').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const buf=new Uint8Array(await f.arrayBuffer());let msg;
const txt=new TextDecoder().decode(buf.slice(0,64));
if(/^\s*:[0-9A-Fa-f]{8}/.test(txt)){const m=parseIntelHex(new TextDecoder().decode(buf));let k=0;for(const[a,b]of m){if(a>=0xf800){mem[a]=b;k++}}msg=`Intel HEX から ${k} バイトを F800H～FFFFH に読み込みました。`}
else{if(buf.length>2048){$('rommsg').textContent=`ファイルが大きすぎます (${buf.length} バイト)。2048 バイト以下の ROM イメージを選んでください。`;return}
for(let a=0xf800;a<=0xffff;a++)mem[a]=0xff;mem.set(buf,0xf800);msg=`${buf.length} バイトを F800H から読み込みました。`}
monSym=null;romName=f.name;$('romname').textContent=romName;$('rommsg').textContent=msg+'リセットして起動します。';e.target.value='';term.clear();reset()});
$('rombuiltin').addEventListener('click',()=>{loadMonitor();$('romname').textContent=romName;$('rommsg').textContent='内蔵モニタに戻しました。';term.clear();reset()});
$('romwp').addEventListener('change',e=>romProtect=e.target.checked);
$('ramclr').addEventListener('click',()=>{mem.fill(0,0,0xf800);$('rommsg').textContent='RAM (0000H～F7FFH) を 0 にしました。';term.clear();reset()});
// ===== 起動 =====
loadMonitor();$('romname').textContent=romName;renderBpList();
cpu.pc=0xf800;updButtons();refresh(true);start();
}
