import {McpServer} from "@modelcontextprotocol/server";
import {getMcpAuthContext} from "agents/mcp/server";
import {z} from "zod";
import {withTenantDatabase} from "./db";
import type {AuthenticatedUser} from "./types";

function identity():AuthenticatedUser{
 const user=getMcpAuthContext()?.props as AuthenticatedUser|undefined;
 if(!user?.userId||!user.orgId)throw new Error("Missing verified GearStock identity.");
 return user;
}
function failure(message:string,data:Record<string,unknown>){
 return {isError:true,content:[{type:"text" as const,text:message}],structuredContent:data};
}
const cursorSchema=z.object({orderDate:z.string().date(),orderId:z.string().min(1).max(80)});
function encodeCursor(value:z.infer<typeof cursorSchema>):string{
 return btoa(JSON.stringify(value)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
function decodeCursor(value:string):z.infer<typeof cursorSchema>{
 const normalized=value.replace(/-/g,"+").replace(/_/g,"/");
 return cursorSchema.parse(JSON.parse(atob(normalized+"=".repeat((4-normalized.length%4)%4))));
}

export function createServer():McpServer{
 const server=new McpServer({name:"gearstock-production-sales",version:"1.0.0"});

 server.registerTool("who_am_i",{
  title:"Show authenticated company",
  description:"Return the verified user, company and role from the OAuth token. Use this before tenant-scoped checks; never ask the person to supply an ID.",
  inputSchema:z.object({}),
  outputSchema:z.object({userId:z.string(),orgId:z.string(),role:z.enum(["owner","admin","member"])}),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
 },async()=>{
  const user=identity();
  return {content:[{type:"text",text:`Authenticated as ${user.userId} in company ${user.orgId} with role ${user.role}.`}],structuredContent:user};
 });

 server.registerTool("list_orders",{
  title:"List company orders",
  description:"List recent sales orders for the selected company. Filter by status and use the returned cursor for the next page.",
  inputSchema:z.object({
   status:z.enum(["open","completed","cancelled"]).optional(),
   cursor:z.string().max(500).optional(),
   limit:z.number().int().min(1).max(50).optional()
  }),
  outputSchema:z.object({
   orders:z.array(z.object({orderId:z.string(),orderDate:z.string(),status:z.string(),customerName:z.string(),total:z.number()})),
   nextCursor:z.string().nullable()
  }),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
 },async({status,cursor,limit})=>{
  const user=identity();
  try{
   const after=cursor?decodeCursor(cursor):null;
   const pageSize=limit??20;
   const result=await withTenantDatabase(user,async(client)=>{
    const q=await client.query(
     "SELECT o.order_id,o.order_date,o.status,c.customer_name,sum(oi.quantity*oi.unit_price)::numeric AS total "+
     "FROM orders o JOIN customers c USING(org_id,customer_id) JOIN order_items oi USING(org_id,order_id) "+
     "WHERE o.org_id=$1 AND ($2::text IS NULL OR o.status=$2) "+
     "AND ($3::date IS NULL OR (o.order_date,o.order_id)<($3::date,$4::text)) "+
     "GROUP BY o.order_id,o.order_date,o.status,c.customer_name "+
     "ORDER BY o.order_date DESC,o.order_id DESC LIMIT $5",
     [user.orgId,status??null,after?.orderDate??null,after?.orderId??null,pageSize+1]
    );
    return q.rows as Array<{order_id:string;order_date:string;status:string;customer_name:string;total:string}>;
   });
   const hasMore=result.length>pageSize;
   const rows=result.slice(0,pageSize);
   const last=rows[rows.length-1];
   const readableRows=rows.map(row=>`${row.order_id} — ${row.customer_name} — ${row.status} — ${String(row.order_date).slice(0,10)} — ${Number(row.total).toFixed(2)}`).join("; ");
   return {
    content:[{type:"text",text:"Returned "+rows.length+" order(s) for your company: "+readableRows+"."}],
    structuredContent:{
     orders:rows.map(row=>({orderId:row.order_id,orderDate:String(row.order_date).slice(0,10),status:row.status,customerName:row.customer_name,total:Number(row.total)})),
     nextCursor:hasMore&&last?encodeCursor({orderDate:String(last.order_date).slice(0,10),orderId:last.order_id}):null
    }
   };
  }catch(error){
   return failure("Could not list orders: "+(error instanceof Error?error.message:"database error"),{orders:[],nextCursor:null});
  }
 });

 server.registerTool("get_sales_summary",{
  title:"Summarize company sales",
  description:"Summarize the selected company's sales by month, product or customer. Use for totals and trends, not individual order detail.",
  inputSchema:z.object({groupBy:z.enum(["month","product","customer"]),startDate:z.string().date().optional(),endDate:z.string().date().optional(),limit:z.number().int().min(1).max(50).optional()}),
  outputSchema:z.object({groupBy:z.enum(["month","product","customer"]),rows:z.array(z.record(z.string(),z.unknown()))}),
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
 },async({groupBy,startDate,endDate,limit})=>{
  const user=identity();
  const from=startDate??"2000-01-01";
  const to=endDate??"2100-01-01";
  if(from>=to)return failure("startDate must be earlier than endDate.",{groupBy,rows:[]});
  const sql={
   month:"SELECT date_trunc('month',o.order_date)::date AS period,round(sum(i.quantity*i.unit_price)::numeric,2) AS revenue FROM orders o JOIN order_items i USING(org_id,order_id) WHERE o.org_id=$1 AND o.order_date >= $2::date AND o.order_date < $3::date GROUP BY 1 ORDER BY 1 DESC LIMIT $4",
   product:"SELECT p.product_name AS label,sum(i.quantity)::int AS units,round(sum(i.quantity*i.unit_price)::numeric,2) AS revenue FROM products p JOIN order_items i USING(org_id,product_id) JOIN orders o USING(org_id,order_id) WHERE o.org_id=$1 AND o.order_date >= $2::date AND o.order_date < $3::date GROUP BY p.product_id,p.product_name ORDER BY revenue DESC LIMIT $4",
   customer:"SELECT c.customer_name AS label,count(DISTINCT o.order_id)::int AS orders,round(sum(i.quantity*i.unit_price)::numeric,2) AS revenue FROM customers c JOIN orders o USING(org_id,customer_id) JOIN order_items i USING(org_id,order_id) WHERE o.org_id=$1 AND o.order_date >= $2::date AND o.order_date < $3::date GROUP BY c.customer_id,c.customer_name ORDER BY revenue DESC LIMIT $4"
  } as const;
  try{
   const rows=await withTenantDatabase(user,async(client)=>{
    const q=await client.query(sql[groupBy],[user.orgId,from,to,limit??20]);
    return q.rows as Array<Record<string,unknown>>;
   });
   const readableRows=rows.map(row=>Object.entries(row).map(([key,value])=>key+"="+String(value)).join(", ")).join("; ");
   return {content:[{type:"text",text:"Prepared sales summary by "+groupBy+": "+readableRows+"."}],structuredContent:{groupBy,rows}};
  }catch(error){
   return failure("Could not summarize sales: "+(error instanceof Error?error.message:"database error"),{groupBy,rows:[]});
  }
 });

 server.registerTool("create_order",{
  title:"Create a company sales order",
  description:"Create an order for a customer in the selected company. Only use when the user explicitly asks. Product prices come from the company's catalogue and are snapshotted into each order line.",
  inputSchema:z.object({customerId:z.string().min(1).max(80),items:z.array(z.object({productId:z.string().min(1).max(80),quantity:z.number().int().min(1).max(999)})).min(1).max(30)}),
  outputSchema:z.object({orderId:z.string(),status:z.string(),itemCount:z.number()}),
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false}
 },async({customerId,items})=>{
  const user=identity();
  try{
   const order=await withTenantDatabase(user,async(client)=>{
    const customer=await client.query("SELECT customer_id FROM customers WHERE org_id=$1 AND customer_id=$2",[user.orgId,customerId]);
    if(customer.rowCount!==1)throw new Error("Customer was not found in your company's catalogue.");
    const productIds=[...new Set(items.map(item=>item.productId))];
    const productRows=await client.query("SELECT product_id,catalog_price FROM products WHERE org_id=$1 AND product_id=ANY($2::text[])",[user.orgId,productIds]);
    if(productRows.rowCount!==productIds.length)throw new Error("One or more products are missing from your company's catalogue.");
    const prices=new Map(productRows.rows.map(row=>[String(row.product_id),String(row.catalog_price)]));
    const orderId=crypto.randomUUID();
    await client.query("INSERT INTO orders(org_id,order_id,customer_id,order_date,status) VALUES($1,$2,$3,$4,'open')",[user.orgId,orderId,customerId,new Date().toISOString().slice(0,10)]);
    for(let i=0;i<items.length;i+=1){
     const item=items[i];const price=prices.get(item.productId);
     if(price===undefined)throw new Error("A product price could not be resolved.");
     await client.query("INSERT INTO order_items(org_id,order_id,line_no,product_id,quantity,unit_price) VALUES($1,$2,$3,$4,$5,$6)",[user.orgId,orderId,i+1,item.productId,item.quantity,price]);
    }
    return {orderId,status:"open",itemCount:items.length};
   });
   return {content:[{type:"text",text:"Created order "+order.orderId+" with "+order.itemCount+" line(s)."}],structuredContent:order};
  }catch(error){
   return failure("Order was not created: "+(error instanceof Error?error.message:"database error"),{orderId:"",status:"not_created",itemCount:0});
  }
 });

 return server;
}
