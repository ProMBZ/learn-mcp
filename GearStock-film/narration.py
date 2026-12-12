import asyncio,edge_tts,os,subprocess
lines=[
"Connect Gear Stock to Chat G P T or Claude.",
"Ask about brake pads. Five sets are on hand.",
"Used one on a job? Confirm the update. Now you have four.",
"Gear Stock flags low stock and suggests how much to reorder.",
"Check saved supplier prices, availability, and delivery times.",
"Prepare a draft. A manager reviews and approves it internally.",
"Six sets arrive. Record the delivery, and fourteen remain on the way.",
"Track inventory value, low stock, and open orders.",
"Gear Stock. Parts and purchasing for independent repair shops."]
async def make(i,line):
 for _ in range(3):
  try:
   if not os.path.exists(f'new{i}.mp3') or os.path.getsize(f'new{i}.mp3')<100:
    await edge_tts.Communicate(line,'en-US-AndrewNeural',rate='+1%').save(f'new{i}.mp3')
   print(i,subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'new{i}.mp3']).decode().strip(),flush=True)
   return
  except Exception as e: print(str(e)[:80])
async def main():
 for j in range(0,9,3):await asyncio.gather(*(make(i,lines[i]) for i in range(j,j+3)))
asyncio.run(main())
