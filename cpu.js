// Intel 8080 CPU エミュレータ（全256オペコード対応）
// bus: {rd(addr), wr(addr,val), inp(port), out(port,val)}
(function(G){
const PAR=new Uint8Array(256);
for(let i=0;i<256;i++){let v=i,p=1;for(let k=0;k<8;k++){p^=v&1;v>>=1}PAR[i]=p}
const CYC=[
4,10,7,5,5,5,7,4,4,10,7,5,5,5,7,4,
4,10,7,5,5,5,7,4,4,10,7,5,5,5,7,4,
4,10,16,5,5,5,7,4,4,10,16,5,5,5,7,4,
4,10,13,5,10,10,10,4,4,10,13,5,5,5,7,4,
5,5,5,5,5,5,7,5,5,5,5,5,5,5,7,5,
5,5,5,5,5,5,7,5,5,5,5,5,5,5,7,5,
5,5,5,5,5,5,7,5,5,5,5,5,5,5,7,5,
7,7,7,7,7,7,7,7,5,5,5,5,5,5,7,5,
4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
4,4,4,4,4,4,7,4,4,4,4,4,4,4,7,4,
5,10,10,10,11,11,7,11,5,10,10,10,11,17,7,11,
5,10,10,10,11,11,7,11,5,10,10,10,11,17,7,11,
5,10,10,18,11,11,7,11,5,5,10,4,11,17,7,11,
5,10,10,4,11,11,7,11,5,5,10,4,11,17,7,11];
class I8080{
constructor(bus){this.bus=bus;this.reset()}
reset(){this.a=this.b=this.c=this.d=this.e=this.h=this.l=0;this.sp=0;this.pc=0;this.fs=this.fz=this.fac=this.fp=this.fcy=0;this.halt=false;this.ie=false;this.cycles=0}
get f(){return(this.fs<<7)|(this.fz<<6)|(this.fac<<4)|(this.fp<<2)|2|this.fcy}
set f(v){this.fs=v>>7&1;this.fz=v>>6&1;this.fac=v>>4&1;this.fp=v>>2&1;this.fcy=v&1}
get bc(){return this.b<<8|this.c}set bc(v){this.b=v>>8&255;this.c=v&255}
get de(){return this.d<<8|this.e}set de(v){this.d=v>>8&255;this.e=v&255}
get hl(){return this.h<<8|this.l}set hl(v){this.h=v>>8&255;this.l=v&255}
rd(a){return this.bus.rd(a&0xffff)&255}
wr(a,v){this.bus.wr(a&0xffff,v&255)}
rw(a){return this.rd(a)|this.rd(a+1)<<8}
ww(a,v){this.wr(a,v);this.wr(a+1,v>>8)}
fb(){const v=this.rd(this.pc);this.pc=(this.pc+1)&0xffff;return v}
fw(){const v=this.rw(this.pc);this.pc=(this.pc+2)&0xffff;return v}
push(v){this.sp=(this.sp-2)&0xffff;this.ww(this.sp,v)}
pop(){const v=this.rw(this.sp);this.sp=(this.sp+2)&0xffff;return v}
getR(i){switch(i){case 0:return this.b;case 1:return this.c;case 2:return this.d;case 3:return this.e;case 4:return this.h;case 5:return this.l;case 6:return this.rd(this.hl);default:return this.a}}
setR(i,v){v&=255;switch(i){case 0:this.b=v;break;case 1:this.c=v;break;case 2:this.d=v;break;case 3:this.e=v;break;case 4:this.h=v;break;case 5:this.l=v;break;case 6:this.wr(this.hl,v);break;default:this.a=v}}
getRP(i){return i===0?this.bc:i===1?this.de:i===2?this.hl:this.sp}
setRP(i,v){v&=0xffff;if(i===0)this.bc=v;else if(i===1)this.de=v;else if(i===2)this.hl=v;else this.sp=v}
szp(v){this.fs=v>>7&1;this.fz=v===0?1:0;this.fp=PAR[v]}
add(v,c){const r=this.a+v+c;this.fac=((this.a&15)+(v&15)+c)>15?1:0;this.fcy=r>>8&1;this.a=r&255;this.szp(this.a)}
sub(v,c){const r=this.a-v-c;this.fac=((this.a&15)+((~v)&15)+(c?0:1))>15?1:0;this.fcy=r<0?1:0;this.a=r&255;this.szp(this.a)}
cmp(v){const r=this.a-v;this.fac=((this.a&15)+((~v)&15)+1)>15?1:0;this.fcy=r<0?1:0;this.szp(r&255)}
ana(v){this.fac=((this.a|v)&8)?1:0;this.a&=v;this.fcy=0;this.szp(this.a)}
xra(v){this.a^=v;this.fac=0;this.fcy=0;this.szp(this.a)}
ora(v){this.a|=v;this.fac=0;this.fcy=0;this.szp(this.a)}
alu(op,v){switch(op){case 0:this.add(v,0);break;case 1:this.add(v,this.fcy);break;case 2:this.sub(v,0);break;case 3:this.sub(v,this.fcy);break;case 4:this.ana(v);break;case 5:this.xra(v);break;case 6:this.ora(v);break;default:this.cmp(v)}}
cond(cc){switch(cc){case 0:return!this.fz;case 1:return!!this.fz;case 2:return!this.fcy;case 3:return!!this.fcy;case 4:return!this.fp;case 5:return!!this.fp;case 6:return!this.fs;default:return!!this.fs}}
daa(){let cor=0,cy=this.fcy;const lsb=this.a&15,msb=this.a>>4;
if(this.fac||lsb>9)cor|=6;
if(this.fcy||msb>9||(msb>=9&&lsb>9)){cor|=0x60;cy=1}
this.add(cor,0);this.fcy=cy}
irq(n){if(!this.ie)return false;this.ie=false;this.halt=false;this.push(this.pc);this.pc=n*8;this.cycles+=11;return true}
step(){
if(this.halt){this.cycles+=4;return 4}
const op=this.fb();let cy=CYC[op];
if(op>=0x40&&op<0x80){if(op===0x76){this.halt=true}else{this.setR(op>>3&7,this.getR(op&7))}}
else if(op>=0x80&&op<0xc0){this.alu(op>>3&7,this.getR(op&7))}
else switch(op){
case 0x00:case 0x08:case 0x10:case 0x18:case 0x20:case 0x28:case 0x30:case 0x38:break;
case 0x01:case 0x11:case 0x21:case 0x31:this.setRP(op>>4,this.fw());break;
case 0x02:this.wr(this.bc,this.a);break;
case 0x12:this.wr(this.de,this.a);break;
case 0x0a:this.a=this.rd(this.bc);break;
case 0x1a:this.a=this.rd(this.de);break;
case 0x22:this.ww(this.fw(),this.hl);break;
case 0x2a:this.hl=this.rw(this.fw());break;
case 0x32:this.wr(this.fw(),this.a);break;
case 0x3a:this.a=this.rd(this.fw());break;
case 0x03:case 0x13:case 0x23:case 0x33:this.setRP(op>>4,this.getRP(op>>4)+1);break;
case 0x0b:case 0x1b:case 0x2b:case 0x3b:this.setRP(op>>4,this.getRP(op>>4)-1);break;
case 0x09:case 0x19:case 0x29:case 0x39:{const r=this.hl+this.getRP(op>>4);this.fcy=r>0xffff?1:0;this.hl=r;break}
case 0x04:case 0x0c:case 0x14:case 0x1c:case 0x24:case 0x2c:case 0x34:case 0x3c:{const r=op>>3&7,v=(this.getR(r)+1)&255;this.fac=(v&15)===0?1:0;this.szp(v);this.setR(r,v);break}
case 0x05:case 0x0d:case 0x15:case 0x1d:case 0x25:case 0x2d:case 0x35:case 0x3d:{const r=op>>3&7,v=(this.getR(r)-1)&255;this.fac=(v&15)===15?0:1;this.szp(v);this.setR(r,v);break}
case 0x06:case 0x0e:case 0x16:case 0x1e:case 0x26:case 0x2e:case 0x36:case 0x3e:this.setR(op>>3&7,this.fb());break;
case 0x07:this.fcy=this.a>>7;this.a=((this.a<<1)|this.fcy)&255;break;
case 0x0f:this.fcy=this.a&1;this.a=(this.a>>1)|(this.fcy<<7);break;
case 0x17:{const c=this.fcy;this.fcy=this.a>>7;this.a=((this.a<<1)|c)&255;break}
case 0x1f:{const c=this.fcy;this.fcy=this.a&1;this.a=(this.a>>1)|(c<<7);break}
case 0x27:this.daa();break;
case 0x2f:this.a^=255;break;
case 0x37:this.fcy=1;break;
case 0x3f:this.fcy^=1;break;
case 0xc6:case 0xce:case 0xd6:case 0xde:case 0xe6:case 0xee:case 0xf6:case 0xfe:this.alu(op>>3&7,this.fb());break;
case 0xc3:case 0xcb:this.pc=this.fw();break;
case 0xc2:case 0xca:case 0xd2:case 0xda:case 0xe2:case 0xea:case 0xf2:case 0xfa:{const a=this.fw();if(this.cond(op>>3&7))this.pc=a;break}
case 0xcd:case 0xdd:case 0xed:case 0xfd:{const a=this.fw();this.push(this.pc);this.pc=a;break}
case 0xc4:case 0xcc:case 0xd4:case 0xdc:case 0xe4:case 0xec:case 0xf4:case 0xfc:{const a=this.fw();if(this.cond(op>>3&7)){this.push(this.pc);this.pc=a;cy+=6}break}
case 0xc9:case 0xd9:this.pc=this.pop();break;
case 0xc0:case 0xc8:case 0xd0:case 0xd8:case 0xe0:case 0xe8:case 0xf0:case 0xf8:if(this.cond(op>>3&7)){this.pc=this.pop();cy+=6}break;
case 0xc7:case 0xcf:case 0xd7:case 0xdf:case 0xe7:case 0xef:case 0xf7:case 0xff:this.push(this.pc);this.pc=op&0x38;break;
case 0xc5:this.push(this.bc);break;
case 0xd5:this.push(this.de);break;
case 0xe5:this.push(this.hl);break;
case 0xf5:this.push(this.a<<8|this.f);break;
case 0xc1:this.bc=this.pop();break;
case 0xd1:this.de=this.pop();break;
case 0xe1:this.hl=this.pop();break;
case 0xf1:{const v=this.pop();this.a=v>>8;this.f=v&255;break}
case 0xe3:{const v=this.rw(this.sp);this.ww(this.sp,this.hl);this.hl=v;break}
case 0xe9:this.pc=this.hl;break;
case 0xf9:this.sp=this.hl;break;
case 0xeb:{const t=this.hl;this.hl=this.de;this.de=t;break}
case 0xd3:this.bus.out(this.fb(),this.a);break;
case 0xdb:this.a=this.bus.inp(this.fb())&255;break;
case 0xf3:this.ie=false;break;
case 0xfb:this.ie=true;break;
}
this.cycles+=cy;return cy}
}
G.I8080=I8080;
})(typeof window!=='undefined'?window:globalThis);
