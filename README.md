# intellec-8080

![アクセス数 (今日 / 累計)](https://hits.sh/github.com/suzumrnob/intellec-8080.svg?view=today-total&label=%E3%82%A2%E3%82%AF%E3%82%BB%E3%82%B9&color=0067c0)

Intel 8080 emulator in the browser with an ISIS-compatible monitor at F800H (original implementation)

**▶ [ブラウザで起動する / Run in your browser](https://suzumrnob.github.io/intellec-8080/)**

## ライセンスの表示

intellec-8080 のコードの多くは、AI（Claude Opus 5.6 など）が著者の指示を受けて書いたものです。

intellec-8080 自身のコードは [MIT License](LICENSE) です（Copyright (c) 2026 suzumrnob）。使う、直す、配る、売るなど自由にできます。条件は、この表示を残すことだけです。

次の部品には、それぞれの条件があり、上の MIT License の対象ではありません。

- CP/M 2.2（`cpm.js` の中の CCP、BDOS、ASM・DDT・DUMP・ED・LOAD・PIP・STAT・SUBMIT・XSUB）: Digital Research。2022 年に権利者の DRDOS, Inc. が利用・改変・配布を許可（[LICENSES/CPM.txt](LICENSES/CPM.txt)）
- BDS C 1.60（`cpmbdsc.js`）: Leor Zolman 氏。2002 年に本人がパブリックドメインにしました（[公式の案内](https://www.bdsoft.com/resources/bdsc.html)）
- Small-C 1.1（`cpmsmallc.js` の中の SMALLC.C と、それをコンパイルした SMALLC.COM）: Ron Cain 氏。1980 年に Dr. Dobb's Journal 45 号で、パブリックドメインとして公開しました。ソースの文字起こしは [trcwm/smallc_v1](https://github.com/trcwm/smallc_v1) をもとにし、CP/M で動くように手を加えました（変えた所には `CP/M:` と書いてあります）

F800H のモニタ、ISIS-II 互換の部分、PL/M-80 コンパイラ、BASIC、BIOS、Small-C の実行時ライブラリ CRUN.ASM は自作です。Intel 社のコードは含みません。Intel、ISIS、CP/M などの名前は、それぞれの持ち主の商標や製品名で、これらの会社とは関係ありません。

### License

The code of intellec-8080 itself is under the [MIT License](LICENSE). Much of the code of intellec-8080 was written by AI (Claude Opus 5.6 and other models) under the direction of the author. CP/M 2.2 is Digital Research software, used under the right granted by DRDOS, Inc. in 2022 ([LICENSES/CPM.txt](LICENSES/CPM.txt)). BDS C 1.60 was released into the public domain by its author, Leor Zolman, in 2002. Small-C 1.1 was placed in the public domain by its author, Ron Cain, in Dr. Dobb's Journal No. 45 (May 1980); the source text is based on the reconstruction at [trcwm/smallc_v1](https://github.com/trcwm/smallc_v1), with changes for CP/M marked `CP/M:`. Its run time library CRUN.ASM is original code under the MIT License.
