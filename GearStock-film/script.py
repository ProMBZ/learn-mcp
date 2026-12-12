from pathlib import Path
s=Path('narration.py').read_text()
s=s[:s.index('lines=')]+'''lines=[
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
''' +s[s.index('async def make'):]
Path('studio.py').write_text(s.replace('new{i}','studio{i}').replace('range(0,9,3)','range(0,12,3)').replace("rate='+1%'","rate='-5%'"))
