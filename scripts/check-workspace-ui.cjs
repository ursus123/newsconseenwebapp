const { chromium } = require("@playwright/test");
const esbuild = require("esbuild");
const assert = require("node:assert/strict");
(async () => {
  const records = process.env.FEC_WORKBOOK
    ? (await (await import("./check-fec-workspace.mjs")).profileElection(process.env.FEC_WORKBOOK)).rows
    : Array.from({length:51},(_,i)=>({id:i}));
  const bundle = await esbuild.build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "jsx",
      contents: `
import React from "react";
import {createRoot} from "react-dom/client";
import {BrowserRouter,Routes,Route,Link} from "react-router-dom";
import {QueryClientProvider,QueryClient} from "@tanstack/react-query";
import {WorkspaceRoot,RecentWork,useWorkspace} from "./src/workspace/WorkspaceCore";
import ETL from "./src/pages/ETL";
import QueryBuilder from "./src/pages/QueryBuilder";
import {createRun,traceStep} from "./src/services/etlProvenance";
const records=${JSON.stringify(records)};
const run=createRun("FEC test");
window.fixtureReady=traceStep({run,data:{kind:"snapshot"},id:"node",rows:records,startedAt:new Date().toISOString()}).then(provenance=>window.snapshot={id:"75c12029-c382-4ded-a9fc-1ed2e20d2525",name:"FEC sample",company_id:"org",kind:"raw",row_count:51,source:"fixture",created_at:"2026-12-25T16:26:01Z",definition:{provenance},records});
import IdjwiDockedPanel from "./src/components/layout/IdjwiDockedPanel";
import QuickAddButton from "./src/components/layout/QuickAddButton";
const client=new QueryClient();
function Shell(){
const [user,setUser]=React.useState({id:"admin",company_id:"org",role:"admin"});
return <WorkspaceRoot user={user}><Link to="/ETL">Go ETL</Link><Link to="/Settings">Go Settings</Link><button onClick={()=>setUser({...user,id:"other"})}>Switch</button>
<QuickAddButton currentUser={user}/><IdjwiDockedPanel currentUser={user}/>
<Link to="/QueryBuilder">Go Query Builder</Link>
<Routes><Route path="/ETL" element={<ETL/>}/><Route path="/QueryBuilder" element={<QueryBuilder/>}/><Route path="/Settings" element={<RecentWork settings/>}/></Routes></WorkspaceRoot>
}
createRoot(document.getElementById("root")).render(<BrowserRouter><QueryClientProvider client={client}><Shell/></QueryClientProvider></BrowserRouter>);
`,
    },
    bundle: true,
    write: false,
    outdir: "test",
    define: { "import.meta.env": "{}" },
    alias: { "@": process.cwd() + "/src" },
    plugins: [
      {
        name: "fixture",
        setup(b) {
          b.onResolve(
            {
              filter:
                /supabaseEntityClient|^\.\/(Connectors|IngestionAgent|Pipelines|ApiPanel|ConnectorPanel|WebInput)$|lib\/AuthContext|api\/base44Client|api\/ncClient/,
            },
            (args) => ({ path: args.path, namespace: "mock" }),
          );
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents: `
export default function Blank(){return null}
export const supabaseEntities={},ProviderMark=Blank,base44={},ncClient={auth:{me:async()=>({id:"admin",company_id:"org",role:"admin"})},entities:new Proxy({},{get(){return {list:async()=>[],filter:async()=>[]}}})},useAuth=()=>({});
export const supabase={rpc:async(_,args)=>{
 if(args.operation==="history")return {data:[]};
 if(["read","save"].includes(args.operation)){
   if(!navigator.onLine) throw Error("Offline");
   return window.workspaceServer(args);
 }
 return {data:{}};
},auth:{getUser:async()=>({data:{user:{id:"admin"}}})},from(table){return {select(){return this},eq(){return this},is(){return this},in(){return this},order(){return this},limit:async()=>({data:[await window.fixtureReady]}),single:async()=>({data:table==="etl_assets"?await window.fixtureReady:{company_id:"org",role:window.revoked?"staff":"admin"}})}}};
`,
          }));
        },
      },
    ],
  });
  const browser = await chromium.launch({
    channel: process.env.ETL_BROWSER || undefined,
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const other = await browser.newPage();
    let remote = null;
    function server({operation, item, actor, tenant}) {
      if(actor !== "admin" || tenant !== "org") return {error:{code:"42501"}};
      if(operation === "read") return {data:remote};
      if((remote?.revision || 0) !== item.revision) return {error:{code:"40001"}};
      console.log("Stored",item.graph.name,"revision",item.revision+1);
      remote = {graph:item.graph,revision:item.revision+1,savedAt:new Date().toISOString()};
      return {data:remote};
    }
    const errors = [];
    const devices = [p, other];
    for (const p of devices) {
    await p.exposeFunction("workspaceServer", server);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    p.setDefaultTimeout(15000);
    await p.route("**/*", (route) =>
      route.request().resourceType() === "document"
        ? route.fulfill({
            contentType: "text/html",
            body: '<div id="root"></div>',
          })
        : route.abort(),
    );
    }
    const mount = async (target=p) => {
      const p = target;
      await p.goto("http://localhost:4321/ETL");
      await p.addStyleTag({
        content: bundle.outputFiles.find((x) => x.path.endsWith(".css")).text,
      });
      await p.addScriptTag({
        content: bundle.outputFiles.find((x) => x.path.endsWith(".js")).text,
      });
    };
    await mount();
    const name = p.getByLabel("Pipeline name", { exact: true });
    await name.fill("FEC draft");
    await p
      .getByRole("button", { name: "Python notebook", exact: true })
      .click();
    await p.getByLabel("Python script").fill("output = df.head(51)");
    await p.getByText("Go Settings").click();
    await p.getByText("Go ETL").click();
    assert.equal(await name.inputValue(), "FEC draft");
    assert.equal(
      await p.getByLabel("Python script").inputValue(),
      "output = df.head(51)",
    );
    await mount();
    assert.equal(await name.inputValue(), "FEC draft");
    assert.equal(
      await p.getByLabel("Python script").inputValue(),
      "output = df.head(51)",
    );
    await p.getByRole("button", { name: "Idjwi Chat", exact: true }).click();
    await p
      .getByText("ETL / Builder / Python / FEC draft", { exact: true })
      .waitFor();
    const question = p.getByPlaceholder(/Ask anything/);
    await question.fill("How do I connect two nodes?");
    await question.press("Enter");
    await p
      .getByText(/Drag the output circle/)
      .first()
      .waitFor();
    await p.keyboard.press("Escape");
    await p.waitForTimeout(350);
    await p.getByText("Go Settings").click();
    await p.getByRole("button", { name: "Idjwi Chat", exact: true }).click();
    await p
      .getByText(/Drag the output circle/)
      .first()
      .waitFor();
    await p.keyboard.press("Escape");
    await p.waitForTimeout(350);
    await p.getByText("Go ETL").click();
    await p.locator("nav").getByText("Data Warehouse", { exact: true }).click();
    await p.getByText("Inspect in Query Builder").click();
    await p.getByText("FEC sample · 51 rows").waitFor();
    await p.getByText("75c12029-c382-4ded-a9fc-1ed2e20d2525").waitFor();
    await p.goBack();
    await p.getByRole("button", { name: "View lineage" }).click();
    await p.getByRole("button", { name: "Verify rows" }).click();
    await p.getByText("All 51 rows match the recorded checksum.").waitFor();
    await p.getByRole("button", { name: "Idjwi Chat", exact: true }).click();
    await p.getByRole("button", { name: "Propose transformation" }).click();
    await p.getByRole("button", { name: "Cancel", exact: true }).click();
    await p.getByRole("button", { name: "Idjwi Chat", exact: true }).click();
    await p.getByRole("button", { name: "Propose transformation" }).click();
    await p.evaluate(()=>{window.revoked=true});
    await p.getByRole("button", { name: "Apply draft" }).click();
    await p.getByText(/A company administrator account is required/).first().waitFor();
    await p.getByRole("button", { name: "Cancel", exact:true }).click();
    await p.evaluate(()=>{window.revoked=false});
    await p.getByRole("button", { name: "Idjwi Chat", exact: true }).click();
    await p.getByRole("button", { name: "Propose transformation" }).click();
    await p.getByRole("button", { name: "Apply draft" }).click();
    await p.waitForFunction(
      () => document.querySelectorAll(".flow-card").length === 3,
    );
    assert.equal(await name.inputValue(), "FEC sample - Transformation");
    await p.locator(".flow-card").filter({hasText:/Python/i}).first().dblclick();
    await p.getByLabel("Python script").fill("# review only\noutput = df.head(5)");
    await p.getByText("Go Query Builder").click();
    await p.getByText("Go ETL").click();
    await mount();
    assert.equal(await p.getByLabel("Python script").inputValue(),"# review only\noutput = df.head(5)");
    assert.equal(await p.locator(".flow-card").count(),3);
    await p.getByRole("button", { name: "Idjwi Chat", exact: true }).click();
    await question.fill("Where did I stop?");
    await question.press("Enter");
    await p.getByText(/Resource 75c12029.*Last successful check/).first().waitFor();
    await p.getByRole("button",{name:"Open saved snapshot"}).click();
    await p.getByRole("button",{name:"Verify rows"}).waitFor();
    await p.locator("nav").getByText("Pipeline Builder",{exact:true}).click();
    await p.getByRole("button", { name: "Restore previous draft" }).click();
    assert.equal(await name.inputValue(), "FEC draft");
    await p.getByText("Go Settings").click();
    await p.getByLabel(/Sync new activity/).check();
    await p.getByText("Go ETL").click();
    await p.getByText(/^Synced/).first().waitFor();
    assert.equal(remote.revision,1);
    await p.context().setOffline(true);
    await name.fill("Changed offline");
    await mount(other);
    await other.getByText("Go Settings").click();
    await other.getByLabel(/Sync new activity/).check();
    await other.getByText("Go ETL").click();
    await other.waitForFunction(()=>document.querySelector('[aria-label="Pipeline name"]')?.value === "FEC draft");
    await other.getByLabel("Pipeline name").fill("Other device");
    for (let i=0; i<100 && remote.graph.name!=="Other device"; ++i) await other.waitForTimeout(100);
    assert.equal(remote.graph.name,"Other device");
    await p.context().setOffline(false);
    await p
      .getByRole("button", { name: "Use cloud copy" })
      .click({ timeout: 10000 });
    assert.equal(await name.inputValue(), "Other device");
    await p.getByRole("button", { name: "Restore previous draft" }).click();
    assert.equal(await name.inputValue(), "Changed offline");
    await p.getByText("Switch", { exact: true }).click();
    await p.waitForFunction(
      () =>
        document.querySelector('[aria-label="Pipeline name"]')?.value ===
        "Untitled pipeline",
    );
    await p.setViewportSize({width:390,height:844});
    await p.getByRole("button",{name:"Idjwi Chat",exact:true}).focus();
    await p.keyboard.press("Enter");
    await question.waitFor();
    await p.keyboard.press("Escape");
    await question.waitFor({state:"hidden"});
    assert.deepEqual(errors, []);
    console.log(
      "Passed ETL navigation, selected node, reload, Idjwi context and account isolation",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
