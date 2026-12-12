import asyncio,edge_tts
lines=[
"Gear Stock. Inventory that’s easier to manage.",
"How many brake pad sets do we have?",
"Four are on the shelf. Your reorder point is eight.",
"So, what should we reorder?",
"Gear Stock suggests twenty sets, based on your shop’s settings.",
"Check the supplier and price, then review the draft purchase order.",
"Only a manager can approve it. Nothing goes to the supplier.",
"See what’s running low, and stay in control of every important change.",
"Gear Stock. Clearer stock decisions for independent repair shops."]
async def main():
 for i,line in enumerate(lines):
  await edge_tts.Communicate(line,'en-US-AndrewNeural',rate='-6%').save(f'v{i}.mp3')
asyncio.run(main())
