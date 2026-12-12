from pathlib import Path
p=Path('film.py')
s=p.read_text().replace('mark(9,154,133,29,2.63)',"box(X+14*S,Z+179*S,1+round(126*S*ease((u-2.6)/.55)),5,2,mint)").replace('0,224,1590','0,219,1590').replace('0,224 if','0,219 if').replace("tx(1808,88,'Demo data',30,'#53606b',1,'rm')","tag(1589,90,'Demo data','#e7f1ef','#175743')").replace("if u<1.06:point","if u<1.06:point").replace('preset veryfast','preset superfast')
p.write_text(s)
