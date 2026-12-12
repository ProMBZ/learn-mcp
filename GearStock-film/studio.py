import asyncio,edge_tts,os,subprocess
lines=[
"Introducing Gear Stock. Inventory and purchasing for independent auto repair shops.",
"Connect through Chat G P T or Claude. Your sign-in determines which shop’s records you can see.",
"Search by name or part number. Let's find the ceramic brake pads.",
"Four sets are on hand. None are reserved, and none are on the way.",
"That's below our reorder point of eight. Gear Stock suggests twenty sets.",
"Check the price and delivery time from your shop's saved supplier offer.",
"Confirm the quantity to prepare an internal purchase order draft.",
"A manager reviews the total and confirms approval. Gear Stock doesn't send the order to the supplier.",
"When six sets arrive, confirm the delivery. You can also record parts used, or correct a stock count.",
"Now ten sets are on hand, with fourteen still on the way.",
"The summary updates to show stock value, low items, and open orders.",
"Gear Stock. From the parts shelf to the next delivery."]
async def make(i,line):
 for _ in range(3):
  try:
   if not os.path.exists(f'studio{i}.mp3') or os.path.getsize(f'studio{i}.mp3')<100:
    await edge_tts.Communicate(line,'en-US-AndrewNeural',rate='-5%').save(f'studio{i}.mp3')
   print(i,subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'studio{i}.mp3']).decode().strip(),flush=True)
   return
  except Exception as e: print(str(e)[:80])
async def main():
 for j in range(0,12,3):await asyncio.gather(*(make(i,lines[i]) for i in range(j,j+3)))
asyncio.run(main())
