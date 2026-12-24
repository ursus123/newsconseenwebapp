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

In Pipeline Builder select Extract ? APIs. Connected API notebooks from Query Builder on this device appear first. Select an individual HTTPS GET cell and confirm the local request at preview time. The shared pipeline stores the notebook and cell identifiers, not the saved credentials or URL. Reconnect on another device if necessary.

The built-in list uses Query Builder's existing API tables. Search by provider or topic, select a table, review its public parameters and preview the step. Parameters are stored with pipeline versions. Each API block uses its own parameters, even when two blocks call the same provider. Sources marked Via Railway depend on the Newsconseen API service. Provider access, browser cross-origin rules and rate limits can affect individual sources.

## Server execution for new custom APIs

Extract > APIs > Add custom API stores a public GET connection with execution set to server. Testing and subsequent ETL previews post only the URL to /api/etl with the current Supabase session. Use public URLs only. Never include secrets in query strings. Older local connections and connections with custom headers keep browser execution. Built-in sources retain their existing adapters.

Deploy api/etl.py with the Vite site on Vercel. The function uses the same VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY as the frontend. It checks the user and company administrator profile before making requests. A standalone Vite preview does not serve the Python function.

Only HTTPS on port 443 with public IPv4 resolution is supported. The handler pins a validated IP and checks TLS for the original hostname. It follows up to three same-host redirects. Cross-host redirects return an error showing the destination host. Provider requests never receive the app session. Responses must be JSON objects or arrays within 4.5 MB. Existing pipeline batch limits still apply.

Run python -B -m unittest discover -s tests -p test_etl_api.py and node --test src/services/apiExtraction.test.js. For a live metadata preview use https://api.datacite.org/dois/10.7910/DVN/42MVDX. This returns a dataset description, not vote records.
