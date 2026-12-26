# Intelligence / ETL

This first release runs interactive batches for company administrators. Apply `src/migrations/020_etl.sql` to a test Supabase project before publishing the frontend. It expects existing user_profiles and products tables with their normal access policies. Verify using two companies and a staff account. Staff and other companies must not see or modify a company's snapshots. Deploy the web app to the desktop client's origin to make the new page available there.

## One Pipeline Builder

Open Intelligence ? ETL ? Pipeline Builder. The previous /Pipelines address redirects here. Monitoring shows saved versions and loads, plus system controls for platform administrators.

- Click a step to insert it or drag to position it manually. Connect the side dots. Double-click a line to disconnect. Use the search field to find steps.
- For a join, union, SQL or Python step, connect up to two inputs. Connection order determines left and right. Swap inputs in settings. Python exposes df and inputs["second"]. SQLite exposes source and second.
- Preview this step runs only the selected step and its dependencies. Run preview evaluates each connected step once. Inspect the result tabs, then approve each destination separately. A failed later approval does not undo earlier approvals.
- Saved pipelines ? On this device lists drafts for the current company from the original local editor. Review source mappings and reconnect any external inputs. Saving creates a shared version for company administrators. Local originals remain in the same browser profile. Unavailable inputs must be reselected. Draft steps can be saved but cannot execute.
- Linked Query Builder notebooks use local notebook IDs. Review their current code before running. On a different device, relink the notebook or use an inline script.

## Try a round trip

1. Open Intelligence → ETL → Builder. Choose JSON file and select a file containing `[{"item":"A","price":25,"units":2}]`.
2. Select Raw snapshot, run preview and approve. Open Data Warehouse and choose Use as source on the new version.
3. Select Python and enter `output = df.assign(total=df.price * df.units)`. Preview and check that total is 50. Save the pipeline version, then approve the warehouse load.
4. Choose Use as source on the transformed snapshot. Select Reports, preview and approve. Open Reports → Published datasets and select the saved version to read the result. Reports show frozen tables. They do not auto-refresh.
5. For a SQL alternative use `SELECT item, price * units AS total FROM source`. Additional tables use their database names except persons, which uses people.

## Operating limits

- Database connector previews supply up to ten sample rows. For full imports use the connector sync first and choose the destination app table. This reads the entire authorized table including older imports. A sample is not a saved connection. Save a raw snapshot to reuse it.
- Source and output batches are limited to 1,000 rows and 4.5 MB each in the browser. The catalog shows the latest 200 items. Snapshots are append-only for app users and need a retention plan before high-volume use.
- The Python and SQLite worker downloads Pyodide 0.27.7 and packages from jsDelivr. Allow up to 90 seconds. Inspect scripts before running. Use trusted code only. Never embed credentials in scripts. Administrators in the same company can read saved definitions. Previously copied scripts remain inline. ETL uses one script per transformation.
- Only product descriptions may be changed through the ETL master-table destination. Output must contain id and description. Conflicts abort the batch. Review the recorded before values in Monitoring. There is no automatic undo.
- Saved ETL pipelines run manually. Existing connector schedules and system pipelines keep their own execution and monitoring. There is no unattended Python service.
- Run `node --test src/services/etl.test.js` for batch tests. Check the SQL migration with `node scripts/verify-etl.cjs` in a development environment with @electric-sql/pglite installed. This uses a temporary database and synthetic profiles.

## Connector blocks

Select a Connector on the canvas to browse the same provider directory and forms as ETL ? Connectors. Search names, categories or descriptions. Configured lists providers with a stored schedule. Recent combines recent selections on this device with provider run history. Neither indicates a successful connection test.

- New connection opens the existing setup form. Preview rows can be passed to the selected block when available. Sync and Import are separate operations that can write data immediately.
- For CSV, Excel or JSON files up to 4.5 MB, choose Transform sample locally. Up to ten rows from the first sheet or JSON array enter the pipeline. Save a raw snapshot to reuse those rows later.
- Synced table attaches an existing company table, including rows from other imports. The displayed connection name is a label. Running the pipeline reads that table without logging in to the provider.
- When the connector API cannot be reached the panel shows the built-in catalog. Live operations require the connector API. Passwords and connection strings are not stored in pipeline definitions by these forms.
- Run `node scripts/verify-connector-panel.mjs` with the acceptance test password in ACCEPTANCE_PASSWORD to check catalog selection, setup and local preview without saving records.

## API inputs

In Pipeline Builder select Extract > APIs. Connected API notebooks from Query Builder on this device appear first. Select an individual HTTPS GET cell and confirm the local request at preview time. The shared pipeline stores the notebook and cell identifiers, not the saved credentials or URL. Reconnect on another device if necessary.

The built-in list uses Query Builder's existing API tables. Search by provider or topic, select a table, review its public parameters and preview the step. Parameters are stored with pipeline versions. Each API block uses its own parameters, even when two blocks call the same provider. Sources marked Via Railway depend on the Newsconseen API service. Provider access, browser cross-origin rules and rate limits can affect individual sources.

## API workspace

Use Extract > APIs > Add custom API for a public request. On an existing step, choose Configure & explore. From a successful preview, Explore response opens the last result without another network request. The expand button switches to full screen.

1. Enter a connection name, a public HTTPS URL and optional query parameters. The method defaults to GET. Use POST only for an endpoint you trust and inspect the JSON before confirming each send. A POST can change external data. No automatic POST redirects or retries are performed.
2. Use public Accept, Accept-Language and supported non-sensitive X- headers. Never enter credentials or secrets in the URL, parameters, headers or body. Drafts and connections are stored unencrypted on the current browser profile. Save draft works before a request succeeds. Editing a saved request creates a separate connection so that existing steps are unaffected.
3. Test connection. Diagnostics includes available HTTP status, timing, response size and selected response headers. The service HTTP code and the provider code can differ. Built-in adapters expose their result rows and elapsed time. Edit their parameters in the original settings panel. Legacy browser connections retain their local settings until a new connection is explicitly configured.
4. In JSON explorer, use an object as one row or an array as multiple rows. All parents collects matching child arrays from each parent. This produces child rows only. In Table, select fields and edit their output names. Nested objects flatten automatically. The Rows control drills into array fields. Schema shows observed types and missing counts. Raw JSON shows the parsed response.
5. Use in pipeline applies the mapping to this node. Review the immediate output and use Save version to keep the mapping. Only path and column metadata plus the custom connection reference are shared. The response stays in memory unless explicitly loaded into a destination.

The browser displays up to 100 sample rows. Field detection scans up to 1,000 records and 250 fields at the selected path. Full execution retains the 1,000-row and 4.5 MB batch limits. Select a narrower path for larger responses. Multi-request pagination and authenticated provider credentials remain outside this release.

### Server operation

Deploy api/etl.py alongside the Vite site on Vercel with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. The function checks the current Supabase user and company administrator role. A standalone Vite preview does not run the Python function. The client sends the URL and public request settings to /api/etl. The provider receives no Supabase session. Request envelopes are limited to 16 KB.

Only HTTPS on port 443 with public IPv4 resolution is supported. The handler pins the validated IP and checks TLS for the original hostname. It follows up to three same-host GET redirects and reports the destination host on blocked cross-host redirects. Supported responses include JSON objects or arrays and tabular files up to 4.5 MB.

Run python -B -m unittest discover -s tests -p test_etl_api.py and node --test src/services/apiExtraction.test.js src/services/apiMapping.test.js. For a live metadata preview use https://api.datacite.org/dois/10.7910/DVN/42MVDX and select data > attributes > titles. The title describes the dataset. Election result records require a separate file download.

### Previewing and editing connections

The Table tab has a Mapped preview and a Raw response view. The raw grid summarizes nested cells. Select a cell to see its full value, or use Raw JSON for the entire document. Hide fields to enlarge the grid. Drag a column divider or focus it and press the arrow keys. Double-click a divider to fit one column, use Auto fit for all columns, or expand the grid for a full-screen preview.

Simplify names uses the last field in each selected path, converts it to snake_case and adds numeric suffixes to resolve duplicates. Source paths stay unchanged. Use in pipeline immediately shows the mapped result using the current response and invalidates previously computed downstream outputs. Run the pipeline again to recompute downstream steps. Save version to keep the mapping.

Public GET connections can run in the browser or on the Newsconseen server. Switch Execution in the request pane, review the public values, test and choose Use in pipeline. A changed connection is saved separately on this device. Legacy connections with private settings offer a blank public copy. POST remains server-only. Changing the endpoint or method resets the proposed mapping. Switching execution mode retains it.

## Phase 10 / Connecting pipeline steps

Drag from a right output circle to a left input circle. Green inputs accept the connection. Red inputs explain the conflict on hover or drop. Drop an output on open canvas to choose the next step. To branch, drag another line from the same output. A preview executes a shared upstream step once.

Click a line to insert a transformation or remove the connection. Drag its endpoint to reconnect it. Delete and Backspace remove the selection. Ctrl+Z or Cmd+Z undoes the change. You can also drop a transformation from the sidebar or an unconnected transformation from the canvas onto a line. Raw snapshots must stay directly connected to an extract step.

Python notebook can create a DataFrame in `output` without a connection. With incoming data, `df` contains the first input. Read later inputs using `get_table("second")`, `get_table("input_3")` and so on. SQL queries use the same table names starting with `source`. Check the input order in the step panel before running. Union stacks two or more inputs in that order. Python and SQL still require an interactive session.

Preview lines show the upstream row count. Gray means ready, blue indicates execution, green indicates success, orange indicates a warning and red marks a failed step's connections. Dashed lines flag incomplete steps. A successful preview still requires approval to save an output.

## Phase 9 / Scheduling and monitoring

Save a pipeline in Builder, then open Monitoring and choose New schedule. Select one of the 200 most recent saved versions. Choose hourly, daily or weekly execution and a database time zone such as America/Chicago. Review the sources and destinations before enabling. Later edits to the canvas or local API notebook do not change the schedule. Create a replacement schedule for a new version.

The worker supports workspace tables, stored snapshots and reviewed server GET requests. Use saved credentials for authentication. Only public API results can supply chained request values. Filters, visual cleanup, validation and unions can write raw, warehouse or report snapshots. Product mutations, local files and executable notebooks need interactive review.

Monitoring refreshes every 15 seconds and lists your last 100 runs. Run now queues one execution, including when the timer is paused. Pause and Remove cancel active work. Already issued requests may finish, but cancelled workers cannot publish. Retry creates a new run. Temporary errors and expired workers get up to three attempts in total. Refresh the asset list to see new outputs.

For deployment, apply migration 023 after 020 and 021 on Supabase with pg_cron and pg_net available. Deploy both API endpoints with the existing vault gateway and Supabase environment variables. Set the trusted HTTPS origin in etl_private.scheduler (one row, no trailing slash). Never use a client-supplied host. Check the heartbeat and verify a timer run before enabling business schedules. Cron checks every minute. A missed interval is coalesced, and a schedule with an active job skips overlapping runs. The heartbeat alone does not confirm worker availability.

## Phase 4 / Chained API requests

Double-click a configured API step and choose Chain API to add a connected API node. Alternatively drag from any source or transformation output to the left handle on an API. Each API accepts one incoming edge. Insert a filter or notebook upstream when you need to select or reshape the inputs.

- Open Add custom API or Configure & explore on the downstream step. Enter a fixed public HTTPS endpoint. Choose Load input to run the upstream branch, then choose a scalar field from its first row. The field picker supports mapped column names and nested object paths. Turn arrays into rows upstream first.
- Choose URL path to append a single encoded segment, Query parameter to create an editable name and value pair, or JSON property for a POST object. You can move the inserted token within the URL path or value. For example, an input called file_id can appear in https://example.org/files/{{file_id}}/details. The request host and headers stay fixed. An exact JSON value token preserves its number or boolean type. On built-in APIs choose a supported parameter from the step panel.
- First row only sends one request. Each row sends sequential GET requests for up to 20 rows per step. The input is checked before sending. If any row is invalid, narrow or correct it upstream. POST is limited to a single confirmed request. Review the destination and fields before confirming. Use only public values.
- Test connection runs the selected requests. Use the request selector to inspect each response, input values and diagnostics. Select a consistent path and fields. Use in pipeline applies the mapping to every response and combines rows in input order. The combined limit is 1,000 rows and 4.5 MB. A failed request stops the step. A fresh pipeline run evaluates upstream steps again.
- Save version keeps the graph, input mode and output mappings. Custom endpoint templates are saved in the local Query Builder connection referenced by the step. Reconnect on other devices. Chained downloads can use the file settings below.

Run node --test src/services/apiChain.test.js to check field resolution, request confirmation, limits and pipeline execution.

## API file downloads

In Extract > APIs > Add custom API, enter a public HTTPS download endpoint and choose Auto, CSV, TSV or Excel. Existing JSON connections retain JSON mode until edited. Test connection downloads the file and opens a table preview. Browser execution requires the provider to permit browser access. Server GET can follow same-host redirects.

- Choose Import settings to set the worksheet, header row, first data row and inclusive last data row. Row numbers start at one. For delimited files choose a delimiter and UTF-8 or Windows-1252 as needed. Text values such as postal codes keep leading zeros.
- Apply settings reuses the cached file. Download original saves the unmodified bytes. Diagnostics includes the detected file name, size, selected worksheet and SHA-256 digest. These downloads stay in memory unless explicitly saved. Pipeline versions only reference the connection on this device.
- Use in pipeline sends the selected rows and columns downstream. Subsequent runs download fresh content. Chained requests share one set of import options. The request selector switches between downloaded files. The combined limit remains 4.5 MB and 1,000 records per step, with up to 250 columns per file.
- Verified example: https://www.fec.gov/documents/5645/2024presgeresults.xlsx. For the tested version, use header 1, first data row 2 and last data row 52. Review any new version before reusing those numbers. Totals, percentages and explanatory notes follow the 51 jurisdiction rows.
