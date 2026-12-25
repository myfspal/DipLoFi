/**
 * Measurements of a real grand piano, for the synthesis in clubPiano.ts. No audio is stored here.
 *
 * Every third key from A2 to A6 of the Salamander Grand Piano V3 (a Yamaha C5 recorded by Alexander
 * Holm, CC BY 3.0, https://archive.org/details/SalamanderGrandPianoV3) was analysed, partial by
 * partial, into the few decaying sines that make it up. The list below is those sines. Changes from
 * the recording: only the mezzo-forte strike was measured, and the phase between left and right is
 * narrowed so the piano keeps its level in mono.
 *
 * One entry per key: MIDI note, inharmonicity, then eight characters per sine, each a digit in
 * `DIGITS`: partial number; offset from the ideal partial (two digits, -45..45 Hz); decay time
 * (log, 25 ms..20 s); level left and right (-80..9 dB); phase left and right (0..2 pi).
 */
export const DIGITS = '!#%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_abcdefghijklmnopqrstuvwxyz{|}~';

export const CLUB_KEYS: readonly (readonly [midi: number, stiffness: number, sines: string])[] = [
  [45, 8.2e-05, '#PM^todb%Q:Opsup&Q>Tmkij&Q%bdb[[&OMA^aIb(QGRia]b(PH<V_3E)Qi^Oe(0)R31d_kx)QFeNcs,*QvVjfSF+R42fZ+T+R1Qe[]W+Qic^Dti,R;VNT<D,QsbIHUv-RdQ_eJ[-R0YOUz).S)Mda2%.Xr,JbWc.RIF_WoJ/SGR]_)u/R_YTP*B0RLCVR[_0ScQJU/E1T-QTW?02T]TeWw.2SFMTN7W3TPUEWab3U.ZGR-O3SPN>N?w4T&QRLLA4U%_BDZH4SHW@=d?6Uc]PF]e6TU]JG^p6SMRH?j{7Te]6@>&7SKT:?*<7U|_>9&-8S~[8=B*8RHQ99W^8V&g42=y9UsaCFJ]9R-VA@ek9Szh6<Qt:UwZD?ia:T6_C4!g:RFT;?pb;UN<PN;A;SqNHDgm<T1]=7kr<U^Z:;dp<)bK8/I;?T]X5+^N@R_]5#Vg@MIV03xs@T]]3+UYAR)Y,6P>ASa]%1b,ALHY.0/,BQaZ2&rn'],
  [48, 0.000113, '#PO;upNL#QlCgd/*%QrWlK6?&RLTcXWR&OH9VYd,(RYMUYs{(Su7XUPm(S%TWUb{)S]TWWJ5)S0QNW=;*T5RTW3<*SjeJF,B+Tl_SI~&+T=dLD/7,U@VHEyh,Vn9D>F7,Tnf<9#m-UwROL3<-U7PFFGL.VSTNPJ[.UymDFIf/V|QFNx)/VDiA?q.0WXQPP[U0WCOOK390VWUF=wi1WpYC>]W1W9RAAVH2X3QIPbU2XzQK<jd2WB^>F:N3VU4[WF;3W=EFDh{3XoVE@P74YLJCBXS4ZCS><cX8[MR?8@K8ZYL>47F:[-G@BNZ:],W9=Xl;]8S;9&%;^?^16xu<]+J!27K'],
  [51, 0.000127, '#PUPns55#Q<8bm5w%P4Slp:?%Wk*hmgl&PeEoppv&J|(nmFF&PE[X[ON(PRNfi65(O|DZ^]V)POO^Zy|)P/VNSF#*PVMW_XI*P#S]ZXK+P(KO_|2+PTTU]6*,P=DTQy5,P6WIQNP-PIRV^fv-OnVPX3v.PPI[Qau.P/SVFrt.P%7RQ.+/O~MXT040PJLYT?/0OlSQTFB1OzOUR</1@YGJ?>)2O&RHJ~v2P=PJE0.3R*AVRSP3P#XIE0l4PCPGA#+4MT2?=.34QA_64yu5O_O@>E<5PnR:7|>6P5E=7~17P]SD<wh7OtPDBWh8OyMIHvz8P^W><#|9Pj=>>|v9P}T30KH9OdQ11F{:OZEPJV[:P4ENJ-::PhT=;^h;PNK?@!(;O.L<9C^;Q*N97IM<O<L66MY>N}P45uw?P6W1!IR'],
  [54, 0.000173, '#]5,pnBH#P:Tnoo##P/;nld+%PgPrg1/%O!0hqd{%SU8eet0&PJQmj/1&P-ImX_U&PN3kR?d(PMAhpSR(QH6ikv%(PNWU]Ls)P1M_fA2)Q)CVYgm)PR[VYu0*PYGjgRC*PQ4bf{j*P9QQ[ot+PDKnb.*+P/@_lMY+Py2ggr/,PTQ?RXq,OyKOPRW-OXKTXpt-PEQOPxj.P%GZX#9.P_NQTA./PMHWR/</On@VQPZ0OgPSTUV0P@WAOQK0QWKIEm-1OtDTTm%17&F<Czw1PQP@7123OdFNMNa3R(JJIW=4PfFRLQD4Pu2OHwm4P}VG@rh5PrEB@<=5OED?9R=6P>A8:),7OVAQPqd7PISD=rZ8OIFGE]d8PAG?E-G8Q;I8<9T9NlB=2w/9QMJ54@19OzO,2U0:NtD:5T[:OWL)7R);OYE:3%<;MpE47IQ?GY>70@:?NPH33G2?J9E0,MG@TR273u+ALg?7+4FAMwB0+SbBK#=32dq'],
  [57, 0.000218, '#PKYml)5%VN!pl9U%OkKjnjZ%P7@ceDL&P,PkeH5&OhXd]%{&O[2c_h;(N3!fhr5(OkQYf_r(OUSXd]W)OqLbUs&)O<UVTcJ*N}KZTqq*OMOXS^,+O8Q]O*x+Oo<8W(V+N=COR,p,N{GYR?E,N<FSMn|,P9GDB^a-N;I[N+}-NsHULgX.NIIENLR.MtLAJdb.OCJ?Ey&/N#KGJbo/NeO;?6@0LoJGChf0McWB;ZF0NbRB9W.1LnGIG:I1MmU76ul2DXAACJM2G;E:<ql2N?a<7UW3LlD;AQZ3M[K58{/4MM:=BSJ4LhL87iT4NfQ27:*6L6F01+u7K2E683z8J[C7/||8KnB30MJ'],
  [60, 0.000292, '#PAHcu4>%PfInrbd%P@Uffgg&POFdYim&Sd-]NHD&PR[TV,6(PT<YgqZ(P^OVaxy(OuKW])s)P1IfXnd)PgKaa/y*Q1M]P7#*P2H]RXg+PvEaTey+P_RRXUN,P|AQT:<,PDNQPli-QsKFMKM-PPMFGj..O}HRKw(.QJFIDlN/P:CKKN_/PkY=:TW/QvO856>0OICSNcc0OwOJG240QbR@@pw1Nk=RT@:1OjOIMyp2Uw.KNIW2R(F=E=z2^9M1/yC3PlI?7cj3Q{J=7q}3T4Q<40Q4Qb3;>E@4Q!F6-q/7O4B/2/>7PrK0.Xe8Q2L2(6!'],
  [63, 0.000371, '#PJEou>@#P9YbgHo%O~B|xcV%P*>{s72%Oqddc>6&OnPdcWX&Pd@U[hL&O,MRX;p(OOBXcs{(O#ML[%+)N|KfYqp)OVJ^ZFD*OVHYW(8*NHESU>}+N2DcZSY+O9F[a7>,N&HURVe,O:ISNBO-MlEEJM@-O0KH9&h.LbBRERG.NzKE9M^.MeW7(S5/LJDMH}p/MeU@<jA/N+W=;p@0JlECE-.0NILB:#80L0V52+>1H&+QK>61L(ADEBA2Na:1@m}2MNN,7P|3J]B5?L]3O!K450<4JO937;34LNH44GJ'],
  [66, 0.000511, '#Q{3gk5K#PMUjkQE#PtLgkFG%PbMghaV%QOIgeEU&PfIXcin&Q_OZZ[w(QKM[W37(RAPUR{#(PoGRMXa)Q%GVVXd)QoIGRq&)RiMGKql*QFDTYjg*S3HLL>F+R&C[V41+STKJIx*,QkETK1E,T3IKEne-QiD;<|}-RmE26aO-TJM%3b=.Q}M94{s.QDI62xl.U2M0/aK/Qf?>*DI/R_N5/<10P!I)3/1'],
  [69, 0.000639, '#Q?>fs2:#P_O_i0D%Q0Ldb1}%PMR^V)a&PNAe_bR&QAHXV/,(QFDWTc](P9IVK/T)Or?QT3.)QNLFML[)RPT6=4J*P;;VQpy*Qb?OR?Z*S-S0<<S+Pd:ORTh+R2>QP15+S>MFE52,QBBOLJP,T5HIL*(-PG94E6G-R=O06o&.OR<@?+0.QJQ11gf/Ph535SX1Po@:3EW1SYF2+t*2R}46*BX2XJP2%)r3Nv;30@>'],
  [72, 0.000824, '#OdEmr#o#L[;c_3g#PCQSc{k%NqKZU+/%OnRSOi{%P^HRORP&NDF[_xn&O?PWP~}(OFGOTA+(MMAQQ-+(PLS;?I4)L{@UKl[)NwANOJg)PHN?>Qk*LD=XSB7*Nj8NP6N+KK=RP)9+NF>I>^m+LgP?=s!,J<;JDni,Nu<DCn--J+@A=B0-K%CA;OD-N]:;;^3/H0404Ve1Ju-66]Z'],
  [75, 0.001181, '#PVHcumz%P5HYc*+%P_fGM=A%NnPAClC&MoERQ:D&PpIRG2,&OZMLCFO(No@WVNX(KpDDL,U(O_WDC^l)J:7SC0;)LcKRN(&)N)POH./*F-AGGQF*HIGADZQ*KwM=CK1+?37H6i~+@?<EA4<+D0G<;gS,YwD>@DF,Id9?=PF,T1E916T-CyD!3c^'],
  [78, 0.001417, '#P;BotTK#O-WTZK:%M1EXK/-%O4ISX9I%O_VAHMT&M]=PJ|1&O+PG@qk(M^=;H9.(IjAE<dc(N[O8=5,)Gk5IHo()KB=A:z}*Fg4>>KU*IlI>!?A*D&G65-C+!!&;7LJ+/L<95op+,h94/14,OcB&1M[,KP;,1y,,UgC,0*/-R>?5%WM-JXC1+5*'],
  [81, 0.001835, '#PHEms.,#NcNbiU}%LHA^ccP%OwB_XOa%O@EX[UA&J8=TR6&&N6GP09q&L8T?>yk(M%>LP;&(FM<MIme(I1J>=dc)AC/DHhR)E)B:DG[*TYD:@ad*I*?;1y!+Iy9<<9(+MN=51WI+??;3)An,<A84:3:,IE>40-D-3r+0=XJ-=r?!3TO'],
  [84, 0.002632, '#Q<0hsUX#PUBlnF<#NuFheP7%LS<]^eg%P>@[]SW%Gd4ZV&1&I#?NEOd&M|@FL{p(CU7GB9S(HN:ED?A)=-9%3x}*BP440K4*J2?(3IF'],
  [87, 0.003138, '#PfB_qb+#QIFak+7#NSJee==%LX6[[F<%PCHVMJb&M4GKP@>&I^CFJ-z&OuK=Bep(Sg;=LPU(]R@EKGL(xG;7@Wl)?d6=9SP)I8A12,!*@):,5kk*.B51,{(+!!!+6wr+55/%2TO'],
  [90, 0.003322, '#PX@sqPI%QyBNU06%Lb;RTBx%SYHPS7A&Q]0KNVe&]WG??@R&YOF7:l)(~~608=>)|M!.9pb)~~,-4jX)Z1%&4x#'],
  [93, 0.003935, '#N1:nkak#Kr?mgRa#P*Ka[co%Gy8PRyg%R/DEOlW%N.I?Jic&/10@A><&=_84;?A&7I96:55(y0!54TU'],
];
