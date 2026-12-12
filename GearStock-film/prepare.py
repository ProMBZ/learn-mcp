from pathlib import Path
s=Path('score.py').read_text().replace('T=40','T=67.5').replace('.19,3.95,7.77,12.39,16.36,20.97,25.56,30.9,35.34','.22,6.49,13.24,18.68,23.47,28.82,33.65,38.25,45.13,52.59,56.98,62.84').replace("f'new{i}","f'studio{i}").replace('range(16)','range(27)').replace('b==14','b==25').replace('b==15:at=37.6','b==26:at=65').replace('b<15','b<26').replace('b<13','b<24').replace('b>=13','b>=24').replace('0,5.3,7.6,12.2,16.2,20.8,25.4,30.7,35.1','0,6.2,13,18.4,23.2,33.4,38,44.9,52.3,56.7,62.5').replace('3.93,9.05','13.66,45.31').replace('2.35,10.49,14.2,19.5,23.4,27.85,32.1,36.4','1.1,9.08,15.67,20,25,30,35.26,40.65,47.64,54.2,58.8,63.4').replace('final.wav','master.wav').replace('out=v+m+fx','out=(v+m+fx)*.93')
Path('music.py').write_text(s)
s=Path('cut.py').read_text().split('def frame(t):')[0].replace("'Product demo'","'Demo data'")
Path('film.py').write_text(s)
