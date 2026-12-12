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
 tag(1589,90,'Demo data','#e7f1ef','#175743')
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
starts=[0,6.2,13,18.4,23.2,28.6,33.4,38,44.9,52.3,56.7,62.5,67.5]
caps=[[],[(0,'Connect through ChatGPT or Claude.'),(2.94,'Your sign-in determines which shop’s records you can see.')],[(0,'Search by name or part number.'),(2.67,'Let’s find the ceramic brake pads.')],[(0,'Four sets are on hand.'),(1.96,'None are reserved, and none are on the way.')],[(0,'That’s below our reorder point of eight.'),(2.72,'GearStock suggests 20 sets.')],[(0,'Check the price and delivery time'),(2.24,'from your shop’s saved supplier offer.')],[(0,'Confirm the quantity'),(1.76,'to prepare an internal purchase order draft.')],[(0,'A manager reviews the total and confirms approval.'),(3.51,'GearStock doesn’t send the order to the supplier.')],[(0,'When six sets arrive, confirm the delivery.'),(3.36,'You can also record parts used,'),(5.31,'or correct a stock count.')],[(0,'Now ten sets are on hand,'),(2.09,'with 14 still on the way.')],[(0,'The summary updates to show stock value,'),(3.19,'low items, and open orders.')],[]]
names=['','','Find a part','Check stock','Review low stock','Check the supplier offer','Prepare a draft','Manager approval','Record a delivery','Check the new balance','Inventory summary','']
@lru_cache(28)
def screen(n,top,bot,width):
 a=Image.open(n+'.png').convert('RGB');s=a.width/610
 a=a.crop((0,round(top*s),a.width,min(a.height,round(bot*s)))) if bot else a
 return a.resize((width,round(a.height*width/a.width)),Image.Resampling.LANCZOS)
def view(n,top=0,bot=0,width=1520,cy=530):
 global X,Z,S
 a=screen(n,top,bot,width);S=width/610;X=(1920-width)//2;y=round(cy-a.height/2);Z=y-S*top
 im.paste(a,(X,y))
def mark(x,y,w,h,start):
 z=sm((u-start)/.39)
 if z>0:
  xx=X+x*S;yy=Z+y*S
  box(xx,yy,w*S,h*S,13,None,'#00a976',4)
  box(xx+8,yy+h*S-3,(w*S-16)*z+1,5,2,mint)
def point(x,y,start,click):
 z=ease((u-start)/.85)
 if not z or u>click+.44:return
 xx=X+x*S+97*(1-z);yy=Z+y*S+119*(1-z)
 if click<u<click+.39:
  r=round(12+48*ease((u-click)/.39));d.ellipse((xx-r,yy-r,xx+r,yy+r),outline=mint,width=3)
 pts=[(xx+a,yy+b) for a,b in [(0,0),(2,47),(14,35),(24,56),(34,51),(24,31),(41,30),(0,0)]]
 d.polygon(pts,ink);d.line(pts,white,3)
def confirm(phrase,title,desc,at):
 tx(184,306,title,71,ink,2)
 tx(189,428,desc,46,gray,1)
 ln(188,518,1730,518)
 tx(187,601,'Type exactly:',38,gray,1)
 box(184,665,1548,127,24,'#edf7f2')
 tx(227,726,phrase,53,green,4)
 box(225,773,1+int(font(53,4).getlength(phrase)*ease((u-at)/.86)),5,2,mint)
def frame(t):
 global i,u,im,d
 i=bisect.bisect_right(starts,t)-1;u=t-starts[i];dur=starts[i+1]-starts[i]
 im=(bg if i in [0,1,11] else cards).copy();d=ImageDraw.Draw(im)
 if i in (0,11):
  e=ease(u/.94)
  ring(406,528,round(281+62*e),.11*u+.88*e)
  logo(406,528,round(129+127*e))
  if not i:tx(805,237,'Introducing',67,green,1)
  tx(791+132*(1-e),383,'GearStock',151,ink,2)
  box(805,505,round(217*ease(u/1.04))+1,8,4,mint)
  lines=['Inventory and purchasing','for independent auto repair shops.'] if not i else ['From the parts shelf','to the next delivery.']
  for j,s in enumerate(lines):tx(803+80*(1-ease((u-.44-j*.14)/.67)),616+90*j,s,59 if not i else 76,ink if not j else mint,1)
  if u<.52:im=Image.blend(bg,im,sm(u/.52))
  if t>67:im=Image.blend(im,Image.new('RGB',(W,H),'white'),sm((t-67)/.5))
  return im
 if i==1:
  tx(960,150,'GearStock in your chat',76,ink,2,'mm')
  for j in range(2):
   y=393+j*226
   pts=[(592,505),(860,505),(1006,y),(1207,y)]
   d.line(pts,line,7)
   q=sm((u-.22-j*.39)/1.75)*3
   for k in range(3):
    if q<k:break
    f=min(1,q-k);x0,y0=pts[k];x1,y1=pts[k+1];a=x0+(x1-x0)*f;b=y0+(y1-y0)*f
    ln(x0,y0,a,b,mint,7);d.ellipse((a-10,b-10,a+10,b+10),mint)
   box(1207,y-86,520,172,38,white,line);tx(1272,y-4,['ChatGPT','Claude'][j],57,ink,2)
   if q>=2.99:tick(1650,y,31)
  box(753,452,218,106,53,ink);tx(862,505,'MCP',45,white,2,'mm')
  ring(397,506,213,.14*u);logo(397,506,209)
  if u>2.9:
   yy=823+60*(1-ease((u-2.9)/.62));box(586,yy-52,748,104,52,'#dff6ec');tick(650,yy);tx(711,yy-2,'Access limited to your shop',40,green,2)
 else:
  header(names[i]);box(105,178,1710,710,42,white,line)
  if i==2:
   view('stock' if u<1.06 else 'typed' if u<2.68 else 'found',0,219 if u<2.68 else 0,1590,510)
   if u<1.06:point(89,99,.01,.74)
   elif u<2.68:point(555,98,1.37,2.46)
   else:mark(3,153,201,32,2.93)
  if i in (3,9):
   view('stock' if i==3 else 'updated',0,219,1590)
   mark(5,153,596,33,.32)
   if u>1:
    for j,x in enumerate([225,299,374] if i==3 else [225,374]):
     if u>1+j*.65:box(X+(x-6)*S,Z+179*S,round(65*ease((u-1-j*.65)/.39))+1,5,2,mint)
  if i==4:
   view('review',0,242,1544)
   mark(9,122,348,28,.43);box(X+14*S,Z+179*S,1+round(126*S*ease((u-2.6)/.55)),5,2,mint)
  if i==5:
   view('review',85,240,1594,442)
   mark(208,150,327,37,.42)
   tx(960,766,'$42.45 per set     •     100 available     •     2 days',48,green,2,'mm')
  if i==6:
   if u<2.15:
    view('review',0,241,1544);point(261,205,.27,1.73)
   else:confirm('CREATE PURCHASE ORDER DRAFT','Confirm the draft','20 ceramic brake pad sets   ·   Northstar Parts Supply',2.35)
  if i==7:
   if u<3.42:
    view('draft',78,316,1540);mark(396,117,85,48,.31);point(96,288,1.51,3.04)
   else:confirm('APPROVE PURCHASE ORDER','Manager confirmation','Approve the selected purchase order. No supplier is contacted.',3.71)
  if i==8:
   if u<3:confirm('RECEIVE PURCHASE ORDER','Receive 6 of 20 sets','Ceramic brake pad set    /    BRK-101',.85)
   else:
    view('received',189,355,1596,452);mark(392,269,82,68,3.34)
    tx(960,770,'Stock movements     /     Receipts     ·     Usage     ·     Adjustments',40,gray,1,'mm')
  if i==10:
   view('sum0' if u<2.01 else 'sum1',0,253,1515)
   if u<2.01:point(560,40,.05,1.79)
   else:
    for j,x in enumerate([155,310,465]):mark(x,87,143,67,2.14+j*.17)
  k=round(12*sm(u/dur))
  if k and u<.6:k=0
  if k:
   a=im.crop((99,171,1821,897)).resize((1722+2*k,726+round(.84*k)),Image.Resampling.BILINEAR)
   im.paste(a,(99-k,171-round(.42*k)))
 cap()
 box(105,1041,1710,4,2,'#d8dde1');box(105,1041,round(1710*(t-6.2)/56.3),4,2,mint)
 return im
if 'proof' in sys.argv:
 a=Image.new('RGB',(1536,1440))
 for j,t in enumerate([2,11,16,20,27,30,35,37,40,43,47,49,54,60,65]):a.paste(frame(t).resize((512,288)),(512*(j%3),288*(j//3)))
 a.save('studio-proof.png')
else:
 p=subprocess.Popen('ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgb24 -s 1920x1080 -r 24 -i - -i master.wav -c:v libx264 -preset superfast -crf 14 -pix_fmt yuv420p -c:a aac -b:a 224k -movflags +faststart studio.mp4'.split(),stdin=subprocess.PIPE)
 for n in range(1620):p.stdin.write(frame(n/24).tobytes())
 p.stdin.close();assert p.wait()==0
