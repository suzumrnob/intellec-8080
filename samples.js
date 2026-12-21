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

// C（BDS C）のサンプル：CP/M の C: に保存して CC・CLINK で作る
const C_SAMPLES=[{name:"ハローワールド（HELLO.C）",file:"HELLO.C",src:"/* HELLO.C : first program in BDS C\n   CC HELLO, CLINK HELLO, then HELLO to run */\n#include <stdio.h>\n\nmain()\n{\n\tint i;\n\n\tprintf(\"HELLO, WORLD FROM BDS C ON CP/M!\\n\");\n\tfor (i = 1; i <= 5; i++)\n\t\tprintf(\"%d x %d = %d\\n\", i, i, i * i);\n}\n"},{name:"フィボナッチ数列（FIB.C）",file:"FIB.C",src:"/* FIB.C : Fibonacci numbers (unsigned, up to 65535) */\n#include <stdio.h>\n\nmain()\n{\n\tunsigned a, b, c;\n\tint n;\n\n\ta = 0;\n\tb = 1;\n\tfor (n = 1; n <= 24; n++) {\n\t\tprintf(\"F(%d) = %u\\n\", n, b);\n\t\tc = a + b;\n\t\ta = b;\n\t\tb = c;\n\t}\n}\n"},{name:"バブルソート（SORT.C）",file:"SORT.C",src:"/* SORT.C : bubble sort of 20 pseudo-random numbers */\n#include <stdio.h>\n\n#define N 20\n\nint data[N];\nunsigned seed;\n\nint rnd()\t\t/* simple linear congruential random number, 0..999 */\n{\n\tseed = seed * 25173 + 13849;\n\treturn (seed >> 4) % 1000;\n}\n\nshow(title)\nchar *title;\n{\n\tint i;\n\n\tprintf(\"%s:\", title);\n\tfor (i = 0; i < N; i++)\n\t\tprintf(\" %d\", data[i]);\n\tprintf(\"\\n\");\n}\n\nmain()\n{\n\tint i, j, t;\n\n\tseed = 1979;\n\tfor (i = 0; i < N; i++)\n\t\tdata[i] = rnd();\n\tshow(\"BEFORE\");\n\tfor (i = 0; i < N - 1; i++)\n\t\tfor (j = 0; j < N - 1 - i; j++)\n\t\t\tif (data[j] > data[j + 1]) {\n\t\t\t\tt = data[j];\n\t\t\t\tdata[j] = data[j + 1];\n\t\t\t\tdata[j + 1] = t;\n\t\t\t}\n\tshow(\"AFTER \");\n}\n"},{name:"ハノイの塔・再帰（HANOI.C）",file:"HANOI.C",src:"/* HANOI.C : towers of Hanoi (recursion example) */\n#include <stdio.h>\n\nint moves;\n\nhanoi(n, from, to, via)\nint n;\nchar from, to, via;\n{\n\tif (n == 0)\n\t\treturn;\n\thanoi(n - 1, from, via, to);\n\tmoves++;\n\tprintf(\"MOVE DISK %d FROM %c TO %c\\n\", n, from, to);\n\thanoi(n - 1, via, to, from);\n}\n\nmain()\n{\n\tmoves = 0;\n\thanoi(4, 'A', 'C', 'B');\n\tprintf(\"%d MOVES.\\n\", moves);\n}\n"},{name:"エラトステネスのふるい（SIEVE.C）",file:"SIEVE.C",src:"/*  sieve.c */\n\n/* Eratosthenes Sieve Prime Number Program in C from Byte Jan 1983\n   to compare the speed. */\n\n#include <stdio.h>\n\n#define TRUE 1\n#define FALSE 0\n#define SIZE 8190\n\nchar flags[SIZE+1];\n\nint main()\n        {\n        int i,k;\n        int prime,count,iter;\n\n        for (iter = 1; iter <= 10; iter++) {    /* do program 10 times */\n                count = 0;                      /* initialize prime counter */\n                for (i = 0; i <= SIZE; i++)     /* set all flags true */\n                        flags[i] = TRUE;\n                for (i = 0; i <= SIZE; i++) {\n                        if (flags[i]) {         /* found a prime */\n                                prime = i + i + 3;      /* twice index + 3 */\n                                for (k = i + prime; k <= SIZE; k += prime)\n                                        flags[k] = FALSE;       /* kill all multiples */\n                                count++;                /* primes found */\n                                }\n                        }\n                }\n        printf(\"%d primes.\\n\",count);           /*primes found in 10th pass */\n        return 0;\n        }\n"}];
