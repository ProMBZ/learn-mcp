from pathlib import Path
s=Path('sound.py').read_text().replace('T=38.5','T=40').replace('.32,4.24,7.29,11.4,14.38,19.21,24.21,28.67,33.68','.19,3.95,7.77,12.39,16.36,20.97,25.56,30.9,35.34').replace("f'v{i}","f'new{i}").replace('0,7,14,19,24,28.5,33.5','0,5.3,7.6,12.2,16.2,20.8,25.4,30.7,35.1').replace('4.25,11.26','3.93,9.05').replace('range(15)','range(11)').replace('j*.12','j*.105').replace('8.6,16,21.3,25.8,30.2,34','2.35,10.49,14.2,19.5,23.4,27.85,32.1,36.4').replace('at=36.3','at=37.6').replace('mix.wav','final.wav')
Path('score.py').write_text(s)
a=Path('light.py').read_text().split('def frame(t):')[0]
Path('cut.py').write_text(a[:a.index('starts=')]+a[a.index('@lru_cache'):])
