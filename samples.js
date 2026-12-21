// サンプルプログラム
const SAMPLES=[
{name:"ハローワールド",src:`; ハローワールド：モニタの CO (F809H) で文字を出す
; アセンブル後、モニタで  G 100  と入力して実行
CO\tEQU\t0F809H\t\t;モニタ: Cレジスタの文字を出力
\tORG\t0100H
START:\tLXI\tH,MSG
LOOP:\tMOV\tA,M
\tORA\tA\t\t;0 なら終わり
\tJZ\t0000H\t\t;モニタへ戻る
\tMOV\tC,A
\tCALL\tCO
\tINX\tH
\tJMP\tLOOP
MSG:\tDB\t'HELLO, WORLD!  THIS IS AN 8080.',0DH,0AH,0
\tEND\tSTART
`},
{name:"エコー（大文字に変換）",src:`; エコー：打った文字を大文字にして表示。ESC キーでモニタへ戻る
CI\tEQU\t0F803H\t\t;モニタ: 1文字入力 → A
CO\tEQU\t0F809H\t\t;モニタ: Cレジスタの文字を出力
\tORG\t0100H
START:\tLXI\tH,MSG
\tCALL\tPRINT
LOOP:\tCALL\tCI
\tCPI\t1BH\t\t;ESC?
\tJZ\t0000H
\tCPI\t0DH\t\t;Enter なら改行
\tJNZ\tNOTCR
\tMVI\tC,0DH
\tCALL\tCO
\tMVI\tC,0AH
\tCALL\tCO
\tJMP\tLOOP
NOTCR:\tCPI\t'a'
\tJC\tOUT1
\tCPI\t'z'+1
\tJNC\tOUT1
\tANI\t5FH\t\t;小文字 → 大文字
OUT1:\tMOV\tC,A
\tCALL\tCO
\tJMP\tLOOP
PRINT:\tMOV\tA,M
\tORA\tA
\tRZ
\tMOV\tC,A
\tCALL\tCO
\tINX\tH
\tJMP\tPRINT
MSG:\tDB\t'TYPE SOMETHING (ESC TO EXIT)',0DH,0AH,0
\tEND\tSTART
`},
{name:"ASCII 表",src:`; ASCII 表：20H～7EH の文字を 16 個ずつ並べる
CO\tEQU\t0F809H
\tORG\t0100H
START:\tMVI\tB,20H\t\t;最初の文字
ROW:\tMOV\tA,B\t\t;行の頭に 16進コードを表示
\tCALL\tPHEX
\tMVI\tC,':'
\tCALL\tCO
\tMVI\tD,16\t\t;1行 16文字
COL:\tMVI\tC,' '
\tCALL\tCO
\tMOV\tC,B
\tCALL\tCO
\tINR\tB
\tMOV\tA,B
\tCPI\t7FH
\tJZ\tDONE
\tDCR\tD
\tJNZ\tCOL
\tCALL\tCRLF
\tJMP\tROW
DONE:\tCALL\tCRLF
\tJMP\t0000H
CRLF:\tMVI\tC,0DH
\tCALL\tCO
\tMVI\tC,0AH
\tJMP\tCO
; A を 2桁の16進で表示
PHEX:\tPUSH\tPSW
\tRRC
\tRRC
\tRRC
\tRRC
\tCALL\tPNIB
\tPOP\tPSW
PNIB:\tANI\t0FH
\tADI\t90H
\tDAA
\tACI\t40H
\tDAA
\tMOV\tC,A
\tJMP\tCO
\tEND\tSTART
`},
{name:"素数（エラトステネスのふるい）",src:`; 素数：エラトステネスのふるいで 2～2000 の素数を 10進で表示
CO\tEQU\t0F809H
N\tEQU\t2000
TABLE\tEQU\t1000H\t\t;ふるい用の表 (N+1 バイト)
\tORG\t0100H
START:\tLXI\tH,TABLE\t\t;表を 0 で埋める
\tLXI\tB,N+1
CLR:\tMVI\tM,0
\tINX\tH
\tDCX\tB
\tMOV\tA,B
\tORA\tC
\tJNZ\tCLR
\tLXI\tD,2\t\t;DE = 調べる数
NEXT:\tLXI\tH,TABLE
\tDAD\tD
\tMOV\tA,M
\tORA\tA
\tJNZ\tSKIP\t\t;消されていれば素数ではない
\tXCHG\t\t\t;素数を表示
\tCALL\tPDEC
\tXCHG
\tMVI\tC,' '
\tCALL\tCO
\tPUSH\tD\t\t;倍数を消す
\tLXI\tH,TABLE
\tDAD\tD
MARK:\tDAD\tD
\tMOV\tA,H\t\t;HL が表の終わりを超えたら終わり
\tCPI\tHIGH(TABLE+N+1)
\tJC\tMK1
\tJNZ\tMKEND
\tMOV\tA,L
\tCPI\tLOW(TABLE+N+1)
\tJNC\tMKEND
MK1:\tMVI\tM,1
\tJMP\tMARK
MKEND:\tPOP\tD
SKIP:\tINX\tD
\tMOV\tA,D\t\t;DE <= N ?
\tCPI\tHIGH(N+1)
\tJC\tNEXT
\tMOV\tA,E
\tCPI\tLOW(N+1)
\tJC\tNEXT
\tMVI\tC,0DH
\tCALL\tCO
\tMVI\tC,0AH
\tCALL\tCO
\tJMP\t0000H
; HL を 10進で表示 (先頭の 0 は出さない。HL は壊さない)
PDEC:\tPUSH\tH
\tPUSH\tD
\tPUSH\tB
\tLXI\tB,-10000
\tCALL\tDIGIT
\tLXI\tB,-1000
\tCALL\tDIGIT
\tLXI\tB,-100
\tCALL\tDIGIT
\tLXI\tB,-10
\tCALL\tDIGIT
\tMOV\tA,L
\tADI\t'0'
\tMOV\tC,A
\tCALL\tCO
\tMVI\tA,0
\tSTA\tZFLAG
\tPOP\tB
\tPOP\tD
\tPOP\tH
\tRET
DIGIT:\tMVI\tA,'0'-1
DG1:\tINR\tA
\tDAD\tB\t\t;HL に負の数を足して引き算
\tJC\tDG1
\tPUSH\tPSW\t\t;引きすぎを戻す
\tMOV\tA,L
\tSUB\tC
\tMOV\tL,A
\tMOV\tA,H
\tSBB\tB
\tMOV\tH,A
\tPOP\tPSW
\tCPI\t'0'
\tJNZ\tDG2
\tPUSH\tPSW
\tLDA\tZFLAG
\tORA\tA
\tJZ\tDG3
\tPOP\tPSW
DG2:\tMOV\tC,A
\tCALL\tCO
\tMVI\tA,1
\tSTA\tZFLAG
\tRET
DG3:\tPOP\tPSW
\tRET
ZFLAG:\tDB\t0
\tEND\tSTART
`},
{name:"フィボナッチ数列",src:`; フィボナッチ数列：65535 までを 10進で表示 (16ビット計算)
CO\tEQU\t0F809H
\tORG\t0100H
START:\tLXI\tH,0\t\t;HL = 1つ前
\tLXI\tD,1\t\t;DE = 今の数
LOOP:\tPUSH\tH
\tXCHG
\tCALL\tPDEC\t\t;今の数を表示
\tXCHG
\tMVI\tC,' '
\tCALL\tCO
\tPOP\tH
\tDAD\tD\t\t;次 = 前 + 今
\tJC\tDONE\t\t;65535 を超えたら終わり
\tXCHG\t\t\t;前 ← 今, 今 ← 次
\tJMP\tLOOP
DONE:\tMVI\tC,0DH
\tCALL\tCO
\tMVI\tC,0AH
\tCALL\tCO
\tJMP\t0000H
; HL を 10進で表示
PDEC:\tPUSH\tH
\tPUSH\tD
\tPUSH\tB
\tMVI\tB,0\t\t;桁数カウンタ
PD1:\tPUSH\tB
\tLXI\tD,10
\tCALL\tDIV16\t\t;HL=商, A=余り
\tPOP\tB
\tPUSH\tPSW\t\t;余りをスタックへ
\tINR\tB
\tMOV\tA,H
\tORA\tL
\tJNZ\tPD1
PD2:\tPOP\tPSW\t\t;上の桁から表示
\tADI\t'0'
\tMOV\tC,A
\tCALL\tCO
\tDCR\tB
\tJNZ\tPD2
\tPOP\tB
\tPOP\tD
\tPOP\tH
\tRET
; HL ÷ 10 → HL=商, A=余り (引き戻し法)
DIV16:\tMVI\tB,16
\tXRA\tA\t\t;A = 余り
DV1:\tDAD\tH\t\t;HL を左へ, 上位ビットを A へ
\tRAL
\tCPI\t10
\tJC\tDV2
\tSUI\t10
\tINX\tH\t\t;商のビットを立てる
DV2:\tDCR\tB
\tJNZ\tDV1
\tRET
\tEND\tSTART
`}];
