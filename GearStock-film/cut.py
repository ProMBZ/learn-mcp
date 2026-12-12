from PIL import Image,ImageDraw,ImageFont,ImageFilter
from functools import lru_cache
import numpy as np,math,sys,subprocess,bisect
from math import pi,sin,cos
W,H=1920,1080
L=Image.open('../step-21-capstone-mcp-app/public/gearstock-logo.png').convert('RGB')
white='#ffffff';ink='#151a22';gray='#59636f';mint='#00845f';green='#007953';line='#dee3e8';amber='#914407'
@lru_cache(None)
def font(sz,b):
 return ImageFont.truetype('C:/Windows/Fonts/'+['segoeui','seguisb','segoeuib','seguibl','consola'][b]+'.ttf',sz)
def tx(x,y,s,sz=40,c=ink,b=1,a='lm'):
 d.text((round(x),round(y)),s,font=font(sz,b),fill=c,anchor=a)
def box(x,y,w,h,r=20,c=white,ed=None,l=2):
 d.rounded_rectangle((int(x),int(y),int(x+w),int(y+h)),r,fill=c,outline=ed,width=l)
def ln(x,y,X,Y,c=line,w=2):d.line((x,y,X,Y),fill=c,width=w)
def ease(p):
 p=max(0,min(1,p));return 1-(1-p)**3
def sm(p):
 p=max(0,min(1,p));return p*p*(3-2*p)
def label(x,y,s,col=gray):tx(x,y,s,28,col,2)
def logo(x,y,w):
 a=L.resize((w,w),Image.Resampling.LANCZOS);im.paste(a,(round(x-w/2),round(y-w/2)))
def tag(x,y,s,bg='#d6f8e9',fg=green):
 w=round(font(30,2).getlength(s))+56;box(x,y-29,w,58,29,bg);tx(x+28,y-2,s,30,fg,2)
def bgmake():
 y,x=np.mgrid[0:H,0:W]
 z=np.exp(-((x-1600)**2+(y-860)**2)/720000)
 return Image.fromarray(np.stack([251-10*z,250-5*z,248-1*z],-1).astype('uint8'))
bg=bgmake()
def shadow(rect):
 m=Image.new('L',(W,H));ImageDraw.Draw(m).rounded_rectangle(rect,45,52)
 return Image.composite(Image.new('RGB',(W,H),'#75839a'),bg,m.filter(ImageFilter.GaussianBlur(35)))
cards=shadow((109,201,1811,903))
ask=shadow((142,344,1778,745))
def ring(x,y,r,angle):
 for R in [r-12,r-84,r-140,r-193]:
  d.ellipse((x-R,y-R,x+R,y+R),outline='#cbd3d8',width=2)
 for j in range(120):
  a=angle+2*pi*j/120;R=r-(45 if j%5==0 else 25)
  ln(x+R*cos(a),y+R*sin(a),x+r*cos(a),y+r*sin(a),'#8a9aa6' if j%5==0 else '#c1cbd2',3)
 for j in range(12):
  a=angle*2+j*pi/6;X=x+(r-110)*cos(a);Y=y+(r-110)*sin(a)
  d.ellipse((X-9,Y-9,X+9,Y+9),outline='#96a6af',width=3)
 for j in range(3):
  a=angle*90+j*120;d.arc((x-r+83,y-r+83,x+r-83,y+r-83),a,a+32,mint,4)
def brake(x,y,r,a):
 def circ(R,c):d.ellipse((x-R,y-R,x+R,y+R),fill=c)
 for f,c in [(1,'#0f3834'),(.964,'#abc5bd'),(.92,'#dae9e5'),(.69,'#acc5bf'),(.66,'#28514b'),(.56,'#153632'),(.33,'#b6d0c9'),(.29,'#f3faf7')]:circ(r*f,c)
 for j in range(24):
  for k in range(2):
   t=a+(j+.3*k)*pi/12;X=x+r*(.755+.095*k)*cos(t);Y=y+r*(.755+.095*k)*sin(t);d.ellipse((X-5,Y-5,X+5,Y+5),'#63847b')
 for j in range(5):
  t=a+j*pi*.4;X=x+r*.45*cos(t);Y=y+r*.45*sin(t);d.ellipse((X-12,Y-12,X+12,Y+12),'#e7f3ee')
 d.arc((x-r-8,y-r-8,x+r+8,y+r+8),-55,33,'#00432f',90)
 d.arc((x-r,y-r,x+r,y+r),-51,29,'#04a977',66)
 d.arc((x-r+13,y-r+13,x+r-13,y+r-13),-40,16,'#54f4bb',6)
def header(n):
 box(105,54,72,72,17,'black');logo(141,90,62);tx(197,86,'GearStock',42,ink,2)
 ln(460,68,460,112,'#c6cdd3',2)
 tx(493,90,n,32,'#53606b',1)
 tx(1808,88,'Product demo',30,'#53606b',1,'rm')
def panel():
 y=178+round((0 if i in [2,4] else 74)*(1-ease(u/.43)));box(105,y,1710,710,42,white,line);return y
def cap():
 if not caps[i]:return
 s=[s for at,s in caps[i] if at<=u][-1]
 tx(960,978,s,44,ink,1,'mm')
starts=[0,3.8,7.6,12.2,16.2,20.8,25.4,30.7,35.1,40]
caps=[[(0,'Connect GearStock to ChatGPT or Claude.')],[(0,'Ask about brake pads.'),(1.65,'Five sets are on hand.')],[(0,'Used one on a job?'),(1.73,'Confirm the update.'),(3.01,'Now you have four.')],[(0,'GearStock flags low stock'),(1.75,'and suggests how much to reorder.')],[(0,'Check saved supplier prices,'),(2.18,'availability, and delivery times.')],[(0,'Prepare a draft.'),(1.49,'A manager reviews and approves it internally.')],[(0,'Six sets arrive.'),(1.55,'Record the delivery,'),(2.97,'and 14 remain on the way.')],[(0,'Track inventory value,'),(1.94,'low stock, and open orders.')],[]]
soft='#eef4f5';pale='#e4f8ee';orange='#fff0da'
def tick(x,y,r=25):
 d.ellipse((x-r,y-r,x+r,y+r),mint)
 d.line([(x-r*.51,y),(x-r*.14,y+r*.36),(x+r*.54,y-r*.4)],white,5,joint='curve')
def row(x,y,w,h,title,val,delay=0,bgcol=soft,col=ink):
 y+=round(31*(1-ease((u-delay)/.48)))
 box(x,y,w,h,26,bgcol)
 tx(x+34,y+51,title,34,gray,1)
 tx(x+31,y+h-76,val,68,col,2)
def heading(title,sub):
 tx(184,Y+97,title,68,ink,2);tx(186,Y+190,sub,39,gray,1);ln(186,Y+255,1733,Y+255)
def bar(x,y,n,w,num,delay):
 for j in range(n):
  X=x+j*w
  box(X,y,w-10,36,8,'#dce5e7')
  if j<num:
   a=ease((u-delay-.052*j)/.22)
   if a>.06:box(X,y,max(2,int((w-10)*a)),36,7,mint)
def frame(t):
 global i,u,im,d,Y
 i=bisect.bisect_right(starts,t)-1;u=t-starts[i];dur=starts[i+1]-starts[i]
 im=(bg if i in (0,8,1) else cards).copy();d=ImageDraw.Draw(im)
 if i==8:
  e=ease(u/.84);ring(418,530,round(280+61*e),.12*u+.75*e)
  logo(418,530,round(134+122*e))
  tx(803+105*(1-e),365,'GearStock',150,ink,2)
  box(815,487,round(214*ease(u/.85))+1,8,4,mint)
  for j,s in enumerate(['Parts and purchasing','for independent repair shops.']):
   tx(811+95*(1-ease((u-.17-j*.14)/.62)),597+96*j,s,69,ink if not j else mint,1)
  if u<.33:im=Image.blend(bg,im,sm(u/.33))
  if t>39.68:im=Image.blend(im,Image.new('RGB',(W,H),'white'),sm((t-39.68)/.32))
  return im
 if i==0:
  tx(960,149,'Inventory and purchasing for repair shops',69,ink,2,'mm')
  for j in range(2):
   y=403+j*258
   pts=[(592,530),(866,530),(1006,y),(1220,y)]
   d.line(pts,'#bdd2cf',7,joint='curve')
   q=sm((u-.4-j*.26)/1.54)*3
   for k in range(3):
    if q<k:break
    f=min(1,q-k);x0,y0=pts[k];x1,y1=pts[k+1];a=x0+(x1-x0)*f;b=y0+(y1-y0)*f
    ln(x0,y0,a,b,mint,7);d.ellipse((a-12,b-12,a+12,b+12),mint)
   box(1207,y-86,520,172,38,white,line)
   tx(1272,y-4,['ChatGPT','Claude'][j],57,ink,2)
   if q>=2.99:tick(1650,y,31)
  box(753,477,218,106,53,ink);tx(862,528,'MCP',45,white,2,'mm')
  ring(397,530,248,.12*u+.74*ease(u/.9));logo(397,530,int(126+98*ease(u/.62)))
  tx(397,835,'GearStock',56,ink,2,'mm')
  if u<.32:im=Image.blend(bg,im,sm(u/.32))
 else:
  header(['','ChatGPT   /   MCP','Stock movement','Reorder review','Suppliers','Purchase orders','Receiving','Inventory overview'][i])
  Y=178+round(35*(1-ease(u/.34)))
  if i!=1:box(105,Y,1710,710,42,white,line)
  if i==1:
   a=sm((u-1.17)/.54)
   y=468-238*a
   s='How many brake pad sets do we have?'
   st=s[:int(len(s)*min(1,max(0,(u-.04)/1.18)))]
   box(949-580*(1-a),y-64,831+360*(1-a),128,61,'#e5eeef')
   tx(995-580*(1-a),y-3,st,round(55-16*a),ink,1)
   if a>.64:
    y=342+int(105*(1-ease((u-1.47)/.37)))
    box(110,y,1700,524,36,white,line)
    logo(207,y+78,72);tx(274,y+74,'Parts and stock',50,ink,2)
    tx(180,y+182,'Ceramic brake pad set',54,ink,2);tx(803,y+186,'BRK-101',34,gray,4)
    for j,(k,z) in enumerate([('On hand','5'),('Reserved','0'),('Incoming','0'),('Available','5')]):
     row(173+j*301,y+266,279,207,k,z,1.4+j*.06,pale if not j else soft,green if not j else ink)
    brake(1568,y+264,148,.13*u+.65*a)
   elif u<1.18:
    for j in range(3):box(402+32*j,601-10*sin(u*10+j),16,16,8,mint)
  if i==2:
   heading('Record part usage','BRK-101    /    Ceramic brake pad set')
   tag(1390,Y+98,'Stock ledger')
   on=u>=2.87
   for j,(s,z) in enumerate([('Reason','Front brake service'),('Used','1 set')]):
    tx(186,Y+338+j*88,s,37,gray,1);tx(422,Y+338+j*88,z,41,ink,2)
   box(183,Y+523,853,111,23,pale if on else soft)
   if on:
    tick(242,Y+579);tx(295,Y+575,'Usage recorded',41,green,2)
   else:
    tx(213,Y+575,'Confirm',35,gray,1)
    tx(395,Y+578,'RECORD STOCK MOVEMENT'[:int(max(0,min(1,(u-1.22)/.98))*21)],38,green,4)
   box(1107,Y+291,623,353,32,soft)
   tx(1160,Y+360,'On hand',39,gray)
   tx(1160,Y+474,'5',109,ink,2)
   if on:
    tx(1289,Y+471,'→',80,gray);tx(1454,Y+474,'4',109,green,2)
   bar(1160,Y+568,5,101,4 if on else 5,.11)
  if i==3:
   tx(184,Y+101,'Reorder review',69,ink,2);tag(1435,Y+103,'2 low-stock parts',orange,amber)
   for x,s in zip([190,920,1190,1512],['PART','ON HAND','REORDER AT','SUGGESTED']):label(x,Y+222,s)
   for j,(name,sku,n,r,q) in enumerate([('Ceramic brake pad set','BRK-101','4','8','20'),('Cabin air filter','FLT-310','6','10','18')]):
    y=Y+342+183*j+round(44*(1-ease((u-.16*j)/.59)))
    box(156,y-64,1609,165,25,pale if not j else white,line)
    tx(190,y-7,name,47,ink,2);tx(190,y+55,sku,32,gray,4)
    for x,z in [(992,n),(1280,r),(1594,q)]:tx(x,y+10,z,63,green if x==1594 else ink,2,'mm')
   box(1516,Y+407,round(153*ease((u-1.53)/.65))+1,6,3,mint)
  if i==4:
   heading('Northstar Parts Supply','Ceramic brake pad set    /    BRK-101')
   tag(1414,Y+100,'Saved offer')
   for j,(k,val) in enumerate([('Unit price','$42.45'),('Available','100 sets'),('Lead time','2 days')]):
    high=(u>j*1.2+.38 and (u<(j+1)*1.2+.38 or j==2))
    row(182+525*j,Y+301,501,223,k,val,.14*j,pale if high else soft,green if high else ink)
   tx(187,Y+605,'20 sets  ×  $42.45',40,gray,1);tx(1720,Y+605,'$849.00',53,ink,2,'rm')
  if i==5:
   heading('Purchase order','Northstar Parts Supply')
   tag(1400,Y+106,'Draft',orange,amber)
   for x,s,z in zip([187,910,1180,1495],['PART','QUANTITY','UNIT PRICE','TOTAL'],['Ceramic brake pad set','20','$42.45','$849.00']):
    label(x,Y+324,s);tx(x,Y+410,z,48,ink,2)
   box(179,Y+509,1558,137,26,soft)
   tx(216,Y+549,'Manager confirmation',32,gray,1)
   tx(217,Y+607,'APPROVE PURCHASE ORDER',39,green,4)
   tx(1693,Y+578,'No supplier is contacted.',37,gray,1,'rm')
   box(217,Y+633,round(469*ease((u-1.85)/1.1))+1,4,2,mint)
  if i==6:
   heading('Receive a delivery','Ceramic brake pad set    /    20 ordered')
   tag(1370,Y+99,'Approved order' if u<2.39 else 'Partially received')
   ready=u>=2.39
   for j,(s,z) in enumerate([('Received','6 of 20' if ready else '0 of 20'),('On hand','10' if ready else '4'),('Incoming','14' if ready else '20')]):
    row(180+j*525,Y+298,501,206,s,z,j*.11,pale if ready and j<2 else soft,green if ready else ink)
   bar(185,Y+551,20,78,6 if ready else 0,2.4)
   if ready:tick(209,Y+642,21);tx(253,Y+639,'Stock updated',36,green,2)
   else:tx(185,Y+639,'Confirm receipt of 6 sets',37,ink,1)
  if i==7:
   tx(179,Y+92,'Inventory overview',67,ink,2)
   for j,(s,z) in enumerate(zip(['Active parts','Units on hand','Low-stock parts','Inventory value','Open purchase orders','Open PO value'],['3','48','1','$713.00','1','$849.00'])):
    row(165+(j%3)*537,Y+187+(j//3)*231,516,210,s,z,.11*j,orange if j==2 else pale if j==3 else soft,amber if j==2 else ink)
 if i and i!=1:
  k=round(15*sm(u/dur))
  if k:
   card=im.crop((99,171,1821,897)).resize((1722+2*k,726+round(.84*k)),Image.Resampling.BILINEAR)
   im.paste(card,(99-k,171-round(.42*k)))
 cap()
 box(105,1041,1710,4,2,'#d8dde1');box(105,1041,round(1710*t/35.1),4,2,mint)
 return im
if 'proof' in sys.argv:
 a=Image.new('RGB',(1536,1152))
 for j,t in enumerate([3,5,6.8,10,11.6,15,19,24,26.7,29.4,34,37]):a.paste(frame(t).resize((512,288)),(512*(j%3),288*(j//3)))
 a.save('board.png')
else:
 p=subprocess.Popen('ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgb24 -s 1920x1080 -r 30 -i - -i final.wav -c:v libx264 -preset veryfast -crf 15 -pix_fmt yuv420p -c:a aac -b:a 224k -movflags +faststart complete.mp4'.split(),stdin=subprocess.PIPE)
 for n in range(1200):p.stdin.write(frame(n/30).tobytes())
 p.stdin.close();assert p.wait()==0
