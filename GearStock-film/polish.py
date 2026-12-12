from pathlib import Path
p=Path('render.py')
s=p.read_text().replace('ring(960,530,585,.07*t)','ring(960,530,373,.07*t)').replace('ty=round(52*(1-ease(u/.48)));box(137,319+ty,1646,406,44)','ty=round(52*(1-ease(u/.48)));grow=sm((u-2.65)/.35);box(137-32*grow,319+ty-141*grow,1646+64*grow,406+304*grow,44)').replace('y=178+round(74*(1-ease(u/.43)))','y=178+round((0 if i in [2,4] else 74)*(1-ease(u/.43)))').replace(' cap()',''' if i in (2,4,5,6,7):
  k=round(24*sm(u/dur))
  if k:
   card=im.crop((99,171,1821,897)).resize((1722+2*k,726+round(.84*k)),Image.Resampling.BILINEAR)
   im.paste(card,(99-k,171-round(.42*k)))
 cap()''')
p.write_text(s)
