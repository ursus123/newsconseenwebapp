const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const esbuild = require("esbuild");

(async () => {
  const app = await esbuild.build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "jsx",
      contents: `
 import React from "react";
 import {createRoot} from "react-dom/client";
 import Builder from "./src/components/pipelines/PipelineBuilder";
 import {pipeline} from "./src/services/etlGraph";
 function Test(){
 const [graph,set]=React.useState(()=>{
 const g=pipeline("FEC",[["snapshot",{source:"sample"}],["pythonInput"],["warehouse"]]);
 g.edges=[];return g;
 });
 window.graph=graph;
 const [execution,update]=React.useState({});
 window.simulateRun=()=>update(Object.fromEntries(graph.nodes.map(n=>[n.id,{status:"success",count:51}])));
 window.resetCanvas=()=>set(old=>{
 const nodes=old.nodes.slice(0,3).map((n,i)=>({...n,selected:false,position:{x:60+i*268,y:i===1?335:170}}));
 return {...old,nodes,edges:[{id:"direct",source:nodes[0].id,target:nodes[2].id}]};
 });
 return <Builder graph={graph} execution={execution} change={values=>set(old=>({...old,...values}))}
 sources={{}} datasets={[]} notebooks={[]} files={{}}/>;
 }
 createRoot(document.body.appendChild(document.createElement("div"))).render(<Test/>)
 `,
    },
    bundle: true,
    write: false,
    outdir: "test",
    alias: { "@": process.cwd() + "/src" },
    define: { "import.meta.env": "{}" },
    plugins: [
      {
        name: "isolate-canvas",
        setup(b) {
          b.onResolve(
            { filter: /^\.\/(ApiPanel|ConnectorPanel|WebInput)$/ },
            (args) => ({ path: args.path, namespace: "panels" }),
          );
          b.onLoad({ filter: /.*/, namespace: "panels" }, () => ({
            contents:
              "export default function Panel(){return null}; export const ProviderMark=Panel",
          }));
        },
      },
    ],
  });
  console.log("Canvas bundled");
  const browser = await chromium.launch({
    channel: process.env.ETL_BROWSER || undefined,
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1500, height: 900 } });
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => console.error(e.message));
    await p.route("http://localhost:4321/", (r) =>
      r.fulfill({ contentType: "text/html", body: "<body></body>" }),
    );
    await p.goto("http://localhost:4321/");
    await p.addStyleTag({
      content:
        "*{box-sizing:border-box}" +
        app.outputFiles.find((f) => f.path.endsWith(".css")).text,
    });
    await p.addScriptTag({
      content: app.outputFiles.find((f) => f.path.endsWith(".js")).text,
    });
    const handle = (i, side) =>
      p
        .locator(".react-flow__node")
        .nth(i)
        .locator(".react-flow__handle-" + side);
    const count = (n) =>
      p.waitForFunction((n) => window.graph.edges.length === n, n);
    await handle(0, "right").waitFor();
    await p.waitForTimeout(500);
    const start = handle(0, "right");
    await start.hover();
    await p.mouse.down();
    const pos = await start.boundingBox();
    await p.mouse.move(pos.x + 85, pos.y + 140, { steps: 12 });
    await p.mouse.up();
    const menu = p.getByLabel("Connect a step");
    await menu.selectOption("validate");
    await count(1);
    await p.getByLabel("Undo", { exact: true }).click();
    await count(0);
    await p.waitForTimeout(550);
    await handle(0, "right").dragTo(handle(1, "left"));
    await count(1);
    await handle(1, "right").dragTo(handle(2, "left"));
    await count(2);
    const dragEnd = async (i) => {
      const updater = p.locator(".react-flow__edgeupdater-source").last();
      await updater.hover({ force: true });
      await p.mouse.down();
      const box = await handle(i, "right").boundingBox();
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
        steps: 15,
      });
      await p.mouse.up();
      await p.waitForFunction(
        (i) => graph.edges[1].source === graph.nodes[i].id,
        i,
      );
    };
    await dragEnd(0);
    await dragEnd(1);
    const edge = p.locator(".react-flow__edge-interaction").first();
    const middle = async () => {
      const r = await edge.boundingBox();
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    await p.mouse.click(...(await middle()));
    await p.getByText("Remove connection").waitFor();
    await p.keyboard.press("Delete");
    await count(1);
    await p.getByLabel("Undo", { exact: true }).click();
    await count(2);
    const python = p.getByRole("button", {
      name: "Python notebook",
      exact: true,
    });
    await python.scrollIntoViewIfNeeded();
    await python.hover();
    await p.mouse.down();
    const [x, y] = await middle();
    await p.mouse.move(x, y, { steps: 18 });
    await p.mouse.move(x + 1, y);
    await p.mouse.up();
    await count(3);
    assert.deepEqual(
      await p.evaluate(() =>
        graph.edges.map((e) =>
          [e.source, e.target].map((id) =>
            graph.nodes.findIndex((n) => n.id === id),
          ),
        ),
      ),
      [
        [0, 3],
        [3, 1],
        [1, 2],
      ],
    );
    await p.getByLabel("Undo", { exact: true }).click();
    await p.evaluate(() => window.resetCanvas());
    await count(1);
    await p.waitForTimeout(550);
    await p.locator(".react-flow__node").nth(1).hover();
    await p.mouse.down();
    const [mx, my] = await middle();
    await p.mouse.move(mx, my, { steps: 15 });
    await p.mouse.up();
    await count(2);
    assert.deepEqual(
      await p.evaluate(() =>
        graph.edges.map((e) =>
          [e.source, e.target].map((id) =>
            graph.nodes.findIndex((n) => n.id === id),
          ),
        ),
      ),
      [
        [0, 1],
        [1, 2],
      ],
    );
    await p.evaluate(()=>window.simulateRun());
    await p.getByText("51 rows",{exact:true}).first().waitFor();
    assert.equal(await p.getByText("51 rows",{exact:true}).count(),2);
    console.log(
      "Passed empty drop, connection, reconnection, selection, deletion, undo and insertion",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
