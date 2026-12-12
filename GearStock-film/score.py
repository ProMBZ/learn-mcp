import numpy as np,subprocess as sp,wave
S=48000
T=40
m=np.zeros((int(T*S),2));v=m.copy();fx=m.copy();rng=np.random.default_rng(102)
def add(bus,at,a,p=0):
 i=int(at*S);a=a[:len(bus)-i];bus[i:i+len(a)]+=a[:,None]*np.array([1-p,1+p])
def tm(d):return np.arange(int(S*d))/S
def note(at,k,d,amp,pan=0,bus=m,soft=False):
 t=tm(d);x=2*np.pi*440*2**((k-69)/12)*t
 y=np.sin(x+(.11 if soft else .55)*np.sin(2*x)*np.exp(-5*t))+.18*np.sin(2.001*x)+.065*np.sin(3.002*x)
 add(bus,at,amp*y*np.exp(-3.1*t/d)*(1-np.exp(-t*(65 if soft else 240)))*np.minimum(1,(d-t)*15),pan)
for i,at in enumerate([.19,3.95,7.77,12.39,16.36,20.97,25.56,30.9,35.34]):
 a=np.frombuffer(sp.check_output(['ffmpeg','-v','error','-i',f'new{i}.mp3','-af','highpass=f=80,loudnorm=I=-17:TP=-2:LRA=7','-ar',str(S),'-ac','1','-f','f32le','-']),dtype='<f4')
 add(v,at,a)
# Electric piano, muted bass, brushed percussion 
for b in range(16):
 at=b*2.5
 if b==14:continue
 if b==15:at=37.6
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
for at in [0,5.3,7.6,12.2,16.2,20.8,25.4,30.7,35.1]:
 t=tm(.45);z=np.convolve(rng.normal(size=len(t)),np.ones(32)/32,'same');add(fx,max(0,at-.28),z*np.sin(np.pi*t/.45)**3*.145,-.16)
 note(at+.08,74,.38,.042,-.18,fx);note(at+.18,81,.49,.029,.18,fx)
for at in [3.93,9.05]:
 for j in range(11):
  t=tm(.046);add(fx,at+j*.105+rng.random()*.045,(.035*rng.normal(size=len(t))+.044*np.sin(t*rng.uniform(2300,4800)))*np.exp(-t*115),rng.uniform(-.32,.32))
for at in [2.35,10.49,14.2,19.5,23.4,27.85,32.1,36.4]:
 note(at,69,.22,.044,0,fx);note(at+.09,76,.34,.028,.16,fx)
out=v+m+fx
out*=np.clip((T-np.arange(len(m))/S)/.74,0,1)[:,None]
print(out.max(),np.sqrt(np.mean(out**2)))
with wave.open('final.wav','wb') as w:
 w.setparams((2,2,S,0,'NONE',''));w.writeframes((np.clip(out,-.97,.97)*32767).astype('<i2').tobytes())
