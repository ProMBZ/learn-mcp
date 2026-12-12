from pathlib import Path
p=Path('cut.py')
s=p.read_text().replace('if a>0:', 'if a>.64:').replace('y=342+int(91*(1-a))','y=342+int(105*(1-ease((u-1.47)/.37)))').replace('elif u<1.2:', 'elif u<1.18:').replace('u-1.25)/1.2','u-1.22)/.98').replace("tag(1370,Y+99,'Approved order')","tag(1370,Y+99,'Approved order' if u<2.39 else 'Partially received')").replace("'Partially received',36","'Stock updated',36").replace('if i and i!=1:', 'if i and i!=1:').replace('k=round(18*sm(u/dur))','k=round(15*sm(u/dur))')
p.write_text(s)
