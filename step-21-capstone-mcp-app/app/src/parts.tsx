import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {App} from "@modelcontextprotocol/ext-apps";
import "./styles.css";
function useGearStock(name:string){
 const [app]=useState(()=>new App({name,version:"1.0.0"}));
 const [ready,setReady]=useState(false);
 const [message,setMessage]=useState("Connecting to GearStock…");
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  let live=true;
  app.connect().then(()=>{if(live){setReady(true);setMessage("Connected.");}})
   .catch(error=>{if(live)setMessage(error instanceof Error?error.message:"Could not connect to GearStock.");});
  return()=>{live=false;};
 },[app]);
 async function call(tool:string,args:Record<string,unknown>={},onResult?:(data:Record<string,unknown>)=>void){
  if(!ready){setMessage("The GearStock connection is not ready yet.");return;}
  setBusy(true);setMessage("Working…");
  app.ontoolresult=result=>{
   const data=result.structuredContent as Record<string,unknown>|undefined;
   if(data)onResult?.(data);
   const text=result.content?.find(item=>item.type==="text");
   setMessage(text?.text??(result.isError?"The tool reported an error.":"Done."));
   setBusy(false);
  };
  try{await app.callServerTool({name:tool,arguments:args});}
  catch(error){setBusy(false);setMessage(error instanceof Error?error.message:"Tool call failed.");}
 }
 return {call,busy,message,ready};
}

function Parts(){
 const {call,busy,message,ready}=useGearStock("GearStock Parts and Stock");
 const [rows,setRows]=useState<any[]>([]);const [query,setQuery]=useState("");
 async function refresh(){await call("get_stock_levels",{lowOnly:false},data=>setRows(Array.isArray(data.parts)?data.parts:[]));}
 async function search(){if(query.trim().length<2)return;await call("search_parts",{query,limit:50},data=>setRows(Array.isArray(data.parts)?data.parts:[]));}
 useEffect(()=>{if(ready)void refresh();},[ready]);
 return <main><div className="toolbar"><div><h1>Parts and stock</h1><p>Search by SKU, part name or manufacturer.</p></div><button disabled={busy||!ready} onClick={()=>void refresh()}>Refresh</button></div>
 <div className="toolbar"><input aria-label="Search parts" placeholder="SKU, name or manufacturer" value={query} onChange={e=>setQuery(e.target.value)}/><button disabled={busy||!ready} onClick={()=>void search()}>Search</button></div>
 <div className="table-wrap"><table><thead><tr><th>SKU</th><th>Part</th><th>On hand</th><th>Reserved</th><th>Incoming</th><th>Available</th><th>Reorder at</th></tr></thead>
 <tbody>{rows.map(row=><tr key={row.partId}><td>{row.sku}</td><td>{row.partName}</td><td>{row.onHand??"—"}</td><td>{row.reserved??"—"}</td><td>{row.incoming??"—"}</td><td>{row.available??"—"}</td><td>{row.reorderPoint}</td></tr>)}</tbody></table></div>
 <p>{rows.length} part(s). {message}</p></main>;
}
createRoot(document.getElementById("root")!).render(<Parts/>);
