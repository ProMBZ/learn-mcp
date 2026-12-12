from playwright.sync_api import sync_playwright
from pathlib import Path
import json,re
from PIL import Image
html=dict((k,json.loads(v)) for k,v in re.findall(r'export const (\w+)_WIDGET_HTML = (.*);',Path('../step-21-capstone-mcp-app/src/generated/widgets.ts').read_text()))
parts=[dict(sku=s,partId=s,partName=n,onHand=a,reserved=0,incoming=0,available=a,projected=a,reorderPoint=r,recommendedQuantity=q,supplierOptions=[dict(supplierId='demo',supplierName='Northstar Parts Supply',unitPrice=p,currency='USD',availableQuantity=100,leadTimeDays=2)]) for s,n,a,r,q,p in [('BRK-101','Ceramic brake pad set',4,8,20,42.45),('FLT-310','Cabin air filter',6,10,18,14.75),('FLT-220','Engine oil filter',32,12,24,10)]]
def data(after):
 po=dict(po_id='demo-po-001',supplier_name='Northstar Parts Supply',status='partially_received' if after else 'draft',total=849,currency='USD',created_at='2026-12-09',lines=[dict(line_number=1,sku='BRK-101',part_name='Ceramic brake pad set',quantity_ordered=20,quantity_received=6 if after else 0,currency='USD',unit_price=42.45)])
 brief=dict(active_parts=3,on_hand=48 if after else 42,low_stock=1 if after else 2,inventory_value=713 if after else 473.30,open_purchase_orders=1,open_purchase_order_value=849,currency='USD')
 return dict(get_stock_levels=[dict(parts=[dict(parts[0],onHand=10,available=10,incoming=14,projected=24)]+parts[1:] if after else parts),'Returned stock levels for 3 part(s).'],search_parts=[dict(parts=[{k:parts[0][k] for k in ['sku','partId','partName','reorderPoint']}]),'Found 1 matching part(s).'],suggest_reorders=[dict(suggestions=parts[:2]),'Prepared 2 low-stock recommendation(s). Supplier options are manually maintained references, not live quotes.'],list_purchase_orders=[dict(purchaseOrders=[po]),'Found 1 purchase order(s).'],get_purchase_order=[dict(purchaseOrder=po),''],get_inventory_summary=[dict(summary=brief),'Prepared inventory summary for the selected shop.'])
host="""<style>*{margin:0;border:0}iframe{width:100%;height:100vh}</style><iframe></iframe><script>
addEventListener('message',e=>{
 const {method,id,params}=e.data;let send=o=>e.source.postMessage({jsonrpc:'2.0',...o},'*');
 if(method==='ui/initialize'){send({id,result:{protocolVersion:params.protocolVersion,hostInfo:{name:'Preview',version:'1.0.0'},hostCapabilities:{serverTools:{}},hostContext:{theme:'light',platform:'web'}}})}
 if(method==='tools/call'){let [structuredContent,text]=window.fixtures[params.name];let result={content:[{type:'text',text}],structuredContent};send({id,result});send({method:'ui/notifications/tool-result',params:result})}
})</script>"""
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome',headless=True,args=['--disable-background-networking'])
 page=b.new_page(viewport={'width':835,'height':760},device_scale_factor=2,locale='en-US')
 page.route('**/*',lambda route:route.abort())
 page.on('pageerror',lambda e:print(str(e)[:200]))
 def show(key,after=False,w=835):
  global fr
  page.set_viewport_size(dict(width=w,height=760))
  page.goto('about:blank');page.set_content(host)
  page.evaluate("([html,f])=>{window.fixtures=f;document.querySelector('iframe').srcdoc=html}",[html[key],data(after)])
  page.wait_for_timeout(650);fr=page.frames[-1]
 def snap(n):
  page.wait_for_timeout(230)
  print(n,fr.locator('body').inner_text()[:80],flush=True)
  fr.locator('main').screenshot(path=n+'.png',timeout=3000)
  a=Image.open(n+'.png');a.thumbnail((610,440));a.save(n+'sm.png')
 show('PARTS');snap('stock')
 if 'Ceramic' not in fr.locator('body').inner_text():raise Exception(fr.locator('body').inner_text())
 fr.locator('input').fill('brake');snap('typed');fr.get_by_text('Search',exact=True).click(timeout=3000);snap('found')
 show('REORDER',w=778);snap('review')
 show('PURCHASE_ORDER',w=782);fr.locator('button.link').first.click(timeout=3000);snap('draft')
 show('PURCHASE_ORDERS',True,788);fr.locator('button.link').first.click(timeout=3000);snap('received')
 show('PARTS',True);snap('updated')
 for j in [0,1]:
  show('INVENTORY_DASHBOARD',j,745);snap('sum'+str(j))
 b.close()
