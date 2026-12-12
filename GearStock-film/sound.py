import numpy as np,subprocess as sp,wave
S=48000
T=38.5
m=np.zeros((int(T*S),2));v=m.copy();fx=m.copy();rng=np.random.default_rng(102)
def add(bus,at,a,p=0):
 i=int(at*S);a=a[:len(bus)-i];bus[i:i+len(a)]+=a[:,None]*np.array([1-p,1+p])
def tm(d):return np.arange(int(S*d))/S
def note(at,k,d,amp,pan=0,bus=m,soft=False):
 t=tm(d);x=2*np.pi*440*2**((k-69)/12)*t
 y=np.sin(x+(.11 if soft else .55)*np.sin(2*x)*np.exp(-5*t))+.18*np.sin(2.001*x)+.065*np.sin(3.002*x)
 add(bus,at,amp*y*np.exp(-3.1*t/d)*(1-np.exp(-t*(65 if soft else 240)))*np.minimum(1,(d-t)*15),pan)
for i,at in enumerate([.32,4.24,7.29,11.4,14.38,19.21,24.21,28.67,33.68]):
 a=np.frombuffer(sp.check_output(['ffmpeg','-v','error','-i',f'v{i}.mp3','-af','highpass=f=80,loudnorm=I=-17:TP=-2:LRA=7','-ar',str(S),'-ac','1','-f','f32le','-']),dtype='<f4')
 add(v,at,a)
# Electric piano, muted bass, brushed percussion 
for b in range(16):
 at=b*2.5
 if b==14:continue
 if b==15:at=36.3
 bass,ch=[(38,[54,57,61,64]),(33,[52,56,59,61]),(35,[54,57,61,62]),(31,[50,54,57,59])][b%4 if b<15 else 0]
 for j,k in enumerate(ch):
  note(at+.036*j,k,3,.023,(j-1.5)*.22,soft=True)
  if b<13:note(at+1.56+.025*j,k,1.23,.015,(1.5-j)*.2)
 note(at,bass,2.15,.05,soft=True)
 if b<13:note(at+1.874,bass+7,.57,.025)
 for j in range(3):
  if b<15 or j<2:note(at+[.31,.94,1.87][j],ch[[2,1,3,0][(b+j)%4]]+12,1.3,.013 if b%4 else .023,(-1)**j*.36)
 if b==0 or b>=13:continue
 for k in range(8):
  t=tm(.15);z=rng.normal(size=len(t));add(m,at+k*.3125,np.diff(z,prepend=0)*np.exp(-t*47)*(.003 if k%2 else .0015),.3)
 for off in [0,1.25]:
  t=tm(.29);add(m,at+off,np.sin(2*np.pi*(51*t+1.65*(1-np.exp(-t*35))))*np.exp(-15*t)*.063)
  t=tm(.12);add(m,at+off+.625,(rng.normal(size=len(t))*.012+.022*np.sin(1170*t))*np.exp(-37*t),-.17)
for at in [0,7,14,19,24,28.5,33.5]:
 t=tm(.45);z=np.convolve(rng.normal(size=len(t)),np.ones(32)/32,'same');add(fx,max(0,at-.28),z*np.sin(np.pi*t/.45)**3*.145,-.16)
 note(at+.08,74,.38,.042,-.18,fx);note(at+.18,81,.49,.029,.18,fx)
for at in [4.25,11.26]:
 for j in range(15):
  t=tm(.046);add(fx,at+j*.12+rng.random()*.045,(.035*rng.normal(size=len(t))+.044*np.sin(t*rng.uniform(2300,4800)))*np.exp(-t*115),rng.uniform(-.32,.32))
for at in [8.6,16,21.3,25.8,30.2,34]:
 note(at,69,.22,.044,0,fx);note(at+.09,76,.34,.028,.16,fx)
out=v+m+fx
out*=np.clip((T-np.arange(len(m))/S)/.74,0,1)[:,None]
print(out.max(),np.sqrt(np.mean(out**2)))
with wave.open('mix.wav','wb') as w:
 w.setparams((2,2,S,0,'NONE',''));w.writeframes((np.clip(out,-.97,.97)*32767).astype('<i2').tobytes())
