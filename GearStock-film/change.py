from pathlib import Path
s=Path('render.py').read_text()
for a,b in {'#092822':'#151a22','#516e68':'#59636f','#52f9bc':'#00845f','#d0e4dd':'#dee3e8','#104c3d':'#cbd3d8','#278568':'#8a9aa6','#124c3d':'#c1cbd2','#30715d':'#96a6af','#42796b':'#c6cdd3','#cbebe1':'#53606b','#c5e9dd':'#53606b','#f6fbf9':'#ffffff','#24463f':'#d8dde1','#dbf9ec':'#f1f9f6','#85dab8':'#b3d9ca','#def6eb':'#f2f6f8','#e2f1eb':'#eff4f7',',42,white,2':',42,ink,2',',44,white,1':',44,ink,1',',150,white,2':',150,ink,2',',white if j==0 else mint':',ink if j==0 else mint',"Image.new('RGB',(W,H))":"Image.new('RGB',(W,H),'white')",'../GearStock.mp4':'white.mp4','veryfast':'ultrafast','-crf 15':'-crf 16'}.items():s=s.replace(a,b)
s=s[:s.index('def bgmake')]+'''def bgmake():
 y,x=np.mgrid[0:H,0:W]
 z=np.exp(-((x-1600)**2+(y-860)**2)/720000)
 return Image.fromarray(np.stack([251-10*z,250-5*z,248-1*z],-1).astype('uint8'))
bg=bgmake()
def shadow(rect):
 m=Image.new('L',(W,H));ImageDraw.Draw(m).rounded_rectangle(rect,45,52)
 return Image.composite(Image.new('RGB',(W,H),'#75839a'),bg,m.filter(ImageFilter.GaussianBlur(35)))
cards=shadow((109,201,1811,903))
ask=shadow((142,344,1778,745))
'''+s[s.index('def ring'):]
s=s.replace('im=bg.copy()', 'im=(bg if i in (0,8) else ask if i in (1,3) else cards).copy()')
s=s.replace('ring(960,530,373,.07*t)','''for j in range(81):
   a=j/80;h=4+int((10+52*(.5+.5*sin(23*a+u*5))**2)*sin(a*pi)**2*(.52+.48*sin(j*7+u*10)))
   box(396+14*j,237-h,6,h*2,3,green if a<min(1,u/2.3) else '#bbc6ce')''')
s=s.replace('box(105,y,1710,710,42,\'#ffffff\')','box(105,y,1710,710,42,white,line)')
s=s.replace('44)\n  logo(244','44,white,line)\n  logo(244')
s=s.replace(' if i in (2,4,5,6,7):',' if i in (2,4,5,6,7) and u>.5:').replace('k=round(24*sm(u/dur))','k=round(17*sm((u-.5)/(dur-.5)))')
s=s.replace(' cap()\n',''' if i==5:
  box(1506,Y+499,round(184*ease((u-1.86)/.55))+1,5,2,green)
 cap()
''')
Path('light.py').write_text(s)
