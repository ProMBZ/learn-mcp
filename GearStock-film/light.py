from PIL import Image,ImageDraw,ImageFont,ImageFilter
from functools import lru_cache
import numpy as np,math,sys,subprocess,bisect
from math import pi,sin,cos
W,H=1920,1080
L=Image.open('../step-21-capstone-mcp-app/public/gearstock-logo.png').convert('RGB')
white='#ffffff';ink='#151a22';gray='#59636f';mint='#00845f';green='#007953';line='#dee3e8';amber='#914407'
starts=[0,4,7,11,14,19,24,28.5,33.5,38.5]
caps=[[],[(0,'How many brake pad sets do we have?')],[(0,'Four are on the shelf.'),(1.85,'Your reorder point is eight.')],[(0,'So, what should we reorder?')],[(0,'GearStock suggests 20 sets,'),(2.37,'based on your shop’s settings.')],[(0,'Check the supplier and price,'),(2.24,'then review the draft purchase order.')],[(0,'Only a manager can approve it.'),(2.33,'Nothing goes to the supplier.')],[(0,'See what’s running low,'),(1.78,'and stay in control of every important change.')],[]]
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
def frame(t):
 global im,d,u,i
 i=bisect.bisect_right(starts,t)-1;u=t-starts[i];dur=starts[i+1]-starts[i]
 im=(bg if i in (0,8) else ask if i in (1,3) else cards).copy();d=ImageDraw.Draw(im)
 if i in [0,8]:
  e=ease(u/.8);x=426;y=531
  ring(x,y,round(290+53*e),.13*u+e*.84)
  w=round(256*(.42+.58*e));box(x-w//2-4,y-w//2-4,w+8,w+8,25,'black');logo(x,y,w)
  dx=round(120*(1-ease((u-.1)/.66)))
  tx(814+dx,365,'GearStock',150,ink,2)
  box(820,487,round(195*ease(u/.85))+1,8,4,mint)
  lines=['Inventory that’s','easier to manage.'] if i==0 else ['Clearer stock decisions','for independent repair shops.']
  for j,s in enumerate(lines):
   tx(816+round(120*(1-ease((u-.29-j*.13)/.6))),597+96*j,s,81 if i==0 else 69,ink if j==0 else mint,1)
  if u<.52:im=Image.blend(bg,im,sm(u/.52))
  if t>38.12:im=Image.blend(im,Image.new('RGB',(W,H),'white'),sm((t-38.12)/.38))
  return im
 header(['','ChatGPT   /   MCP','Parts and stock','ChatGPT   /   MCP','Reorder review','Purchase orders','Manager review','Inventory overview'][i])
 if i in [1,3]:
  s=['How many brake pad sets do we have?','What should we reorder?'][i==3]
  for j in range(81):
   a=j/80;h=4+int((10+52*(.5+.5*sin(23*a+u*5))**2)*sin(a*pi)**2*(.52+.48*sin(j*7+u*10)))
   box(396+14*j,237-h,6,h*2,3,green if a<min(1,u/2.3) else '#bbc6ce')
  ty=round(52*(1-ease(u/.48)));grow=sm((u-2.65)/.35);box(137-32*grow,319+ty-141*grow,1646+64*grow,406+304*grow,44,white,line)
  logo(244,419+ty,78);tx(312,416+ty,'GearStock',40,ink,2)
  st=s[:int(len(s)*min(1,max(0,(u-.18)/1.89)))]
  tx(202,554+ty,st,72,ink,1);x=205+font(72,1).getlength(st)
  if u<2.45:ln(x,517+ty,x,601+ty,green,4)
  if u>2.3:
   for j in range(3):box(205+39*j,649+ty-9*sin(10*u-j),17,17,8,green)
 else:
  Y=panel()
  if i==2:
   tx(184,Y+104,'Ceramic brake pad set',73,ink,2);tx(187,Y+193,'BRK-101',39,gray,4);tag(390,Y+193,'Low stock','#ffead1',amber)
   ln(188,Y+266,1200,Y+266);label(188,Y+345,'ON HAND');label(710,Y+345,'REORDER POINT')
   tx(181,Y+467,'4',144,ink,2);tx(703,Y+467,'8',144,ink,2)
   for j in range(8):
    box(190+122*j,Y+592,107,39,10,'#dae8e2')
    if j<4:box(190+122*j,Y+592,round(106*ease((u-.4-j*.13)/.45)),39,9,'#00a875')
   brake(1460,Y+353,212,.09*u+.62*ease(u/1.2))
  if i==4:
   tx(179,Y+95,'Reorder review',68,ink,2);tag(1443,Y+97,'2 low-stock parts')
   for j,(x,s) in enumerate(zip([187,986,1280,1570],['PART','ON HAND','REORDER AT','SUGGESTED'])):label(x,Y+224,s)
   for j,(name,sku,n,r,q) in enumerate([('Ceramic brake pad set','BRK-101','4','8','20'),('Cabin air filter','FLT-310','6','10','18')]):
    y=Y+341+190*j+round(30*(1-ease((u-.14*j)/.6)))
    box(155,y-64,1610,167,25,'#f1f9f6' if not j else white,'#b3d9ca' if not j else line)
    tx(188,y-7,name,47,ink,2);tx(190,y+55,sku,31,gray,4)
    for x,z in [(1050,n),(1370,r),(1650,q)]:tx(x,y+10,z,64,green if x==1650 else ink,2,'mm')
   box(1575,Y+411,round(147*ease((u-1.55)/.54))+1,6,3,'#00b880')
  if i==5:
   tx(180,Y+97,'Purchase order',70,ink,2);tag(1540,Y+100,'Draft','#ffeacd',amber)
   tx(184,Y+200,'Northstar Parts Supply',47,gray,1)
   ln(185,Y+266,1720,Y+266)
   for x,s in zip([187,936,1194,1510],['PART','QUANTITY','UNIT PRICE','TOTAL']):label(x,Y+340,s)
   for x,s in zip([187,954,1194,1508],['Ceramic brake pad set','20','$42.45','$849.00']):tx(x,Y+444,s,49,ink,2)
   box(180,Y+548,1556,100,21,'#f2f6f8');tx(220,Y+594,'Internal draft',39,green,2);tx(1695,Y+594,'Awaiting manager approval',38,green,1,'rm')
  if i==6:
   tx(186,Y+100,'Confirm approval',68,ink,2);tag(1495,Y+101,'Draft','#ffeacd',amber)
   tx(188,Y+226,'Approve the selected purchase order and add its quantities',46,ink,1)
   tx(188,Y+298,'to incoming stock. No supplier is contacted.',46,ink,1)
   ln(187,Y+383,1714,Y+383)
   tx(188,Y+470,'Type exactly:',39,gray,1)
   box(186,Y+531,970,106,17,'#eff4f7')
   tx(221,Y+583,'APPROVE PURCHASE ORDER',49,green,4)
   box(189,Y+652,round(962*ease((u-1.55)/.92))+1,5,2,'#09ae7b')
  if i==7:
   tx(179,Y+92,'Inventory overview',67,ink,2)
   for j,(s,z) in enumerate(zip(['Active parts','Units on hand','Low-stock parts','Inventory value','Open purchase orders','Open PO value'],['3','42','2','$473.30','1','$849.00'])):
    x=165+(j%3)*537;y=Y+187+(j//3)*231+round(45*(1-ease((u-.08*j)/.45)))
    box(x,y,516,210,24,'#ffedd8' if j==2 else white,line)
    tx(x+32,y+54,s,34,gray,1);tx(x+29,y+132,z,72,amber if j==2 else ink,2)
 if i in (2,4,5,6,7) and u>.5:
  k=round(17*sm((u-.5)/(dur-.5)))
  if k:
   card=im.crop((99,171,1821,897)).resize((1722+2*k,726+round(.84*k)),Image.Resampling.BILINEAR)
   im.paste(card,(99-k,171-round(.42*k)))
 if i==5:
  box(1506,Y+499,round(184*ease((u-1.86)/.55))+1,5,2,green)
 cap()
 box(105,1041,1710,4,2,'#d8dde1');box(105,1041,round(1710*(t-4)/29.5),4,2,mint)
 return im
if 'proof' in sys.argv:
 a=Image.new('RGB',(1440,810))
 for j,t in enumerate([2,6.15,9,13.1,16,21,26,30,36]):a.paste(frame(t).resize((480,270)),(480*(j%3),270*(j//3)))
 a.save('proof.png')
else:
 p=subprocess.Popen('ffmpeg -loglevel error -y -f rawvideo -pix_fmt rgb24 -s 1920x1080 -r 30 -i - -i mix.wav -c:v libx264 -preset ultrafast -crf 16 -pix_fmt yuv420p -c:a aac -b:a 224k -movflags +faststart white.mp4'.split(),stdin=subprocess.PIPE)
 for n in range(1155):p.stdin.write(frame(n/30).tobytes())
 p.stdin.close();assert p.wait()==0
