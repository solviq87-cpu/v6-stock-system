"""Independent comparisons in integer fen, reported shares and CNY. No fallback observations."""
def calculate(rows):
 n=len(rows)
 assert n>=3 and all(r[9]>0 and r[4]>0 for r in rows)
 o=[r[4]for r in rows];h=[r[5] for r in rows];l=[r[6] for r in rows];c=[r[7]for r in rows];v=[r[9]for r in rows]
 a=rows[-1][10];vol=sum(v[-21:-1])
 z=lambda i:abs(c[i]-o[i]);w=lambda i:h[i]-l[i]
 u=lambda i:c[i]>o[i];d=lambda i:c[i]<o[i]
 full=lambda i:20*z(i)>=9*w(i)>0
 prev=sum(c[-6:-1])*4-sum(c[-21:-1]);ma=sum(c[-5:])*4-sum(c[-20:])
 lo=min(o[-1],c[-1])-l[-1];up=h[-1]-max(o[-1],c[-1]);small=w(-1)>0 and z(-1)*20<=7*w(-1)
 tr=sum(max(h[i],c[i-1])-min(l[i],c[i-1])for i in range(-min(14,n-1),0))
 gain=sum(max(0,c[i]-c[i-1])for i in range(-min(14,n-1),0));loss=sum(max(0,c[i-1]-c[i])for i in range(-min(14,n-1),0))
 stable=(30*(gain+loss)<=100*gain<=55*(gain+loss)) if gain+loss else True
 return dict(
 red_three_soldiers=all(u(i) and full(i) and 10*(h[i]-c[i])<=7*z(i) for i in (-3,-2,-1)) and c[-3]<c[-2]<c[-1] and l[-3]<=l[-2]<=l[-1],
 three_black_crows=all(d(i) and full(i) and 10*(c[i]-l[i])<=7*z(i) for i in (-3,-2,-1)) and c[-3]>c[-2]>c[-1] and h[-3]>=h[-2]>=h[-1],
 bullish_engulfing=d(-2)and u(-1)and o[-1]<=c[-2]and c[-1]>=o[-2]and 2*z(-1)>=w(-1),
 bearish_engulfing=u(-2)and d(-1)and o[-1]>=c[-2]and c[-1]<=o[-2]and 2*z(-1)>=w(-1),
 hammer_rebound=None if n<7 else small and lo>=max(2*z(-1),.1)and up<=max(z(-1),.1) and c[-2]<c[-7],
 shooting_star=None if n<7 else small and up>=max(2*z(-1),.1)and lo<=max(z(-1),.1) and c[-2]>c[-7],
 morning_star=d(-3)and full(-3)and 2*z(-2)<=z(-3) and u(-1) and c[-1]*2>o[-3]+c[-3],
 evening_star=u(-3)and full(-3)and 2*z(-2)<=z(-3) and d(-1) and c[-1]*2<o[-3]+c[-3],
 ma5_ma20_volume=None if n<21 else prev<=0<ma and 40*v[-1]>=3*vol,
 breakout20_liquid=None if n<21 else c[-1]>max(h[-21:-1])and u(-1)and c[-1]>c[-2]and a>=100000000 and 40*v[-1]>=3*vol,
 high_tight_flag=None if n<40 else 5*max(h[-40:])>8*min(l[-40:])and 20*max(h[-10:])<23*min(l[-10:])and 5*min(l[-10:])>=4*max(h[-40:])and 100*v[-1]<3*vol,
 momentum20_above_ma50=None if n<50 else 20*c[-1]>=21*c[-21] and 50*c[-1]>sum(c[-50:]),
 breakdown20_volume=None if n<21 else c[-1]<min(l[-21:-1]) and 40*v[-1]>=3*vol,
 heavy_distribution=None if n<21 else 100*c[-1]<=97*c[-2]and d(-1)and 10*v[-1]>=vol,
 ma5_ma20_death_cross=None if n<21 else prev>=0>ma,
 limit_up_shakeout_main=None,
 support_stabilization=None if n<21 or tr<=0 else 14*(max(h[-20:])-c[-1])>=2*tr and stable and 200*v[-1]<=7*vol and 100*l[-1]>=96*min(l[-10:]) and u(-1))
