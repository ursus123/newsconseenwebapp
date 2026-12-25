import { requestSeries, mapSeries } from "./apiChain";
import {
  OPEN_DATA_TABLES,
  fetchOpenDataTable,
} from "@/components/querybuilder/openDataAPIs";
import {
  FINANCIAL_TABLES,
  NEWS_TABLES,
  GEO_TABLES,
  ENV_TABLES,
  US_TABLES,
} from "@/components/querybuilder/apiTables";
import { executeVirtualTable } from "@/components/querybuilder/sqlEngine";
import { NotebookStore } from "@/components/querybuilder/NotebookStore";
import { fetchConnection } from "./apiExtraction";

const defaults = {
  exchange_rates: { base: "USD", currency: "" },
  worldbank_indicators: {
    country: "WLD",
    indicator: "SP.POP.TOTL",
    year_from: "2015",
    year_to: "2023",
  },
  countries: { name: "Kenya", region: "", subregion: "" },
  weather_current: { city: "", lat: "41.88", lon: "-87.63" },
  weather_forecast: { city: "", lat: "41.88", lon: "-87.63", days: "7" },
  osm_places: { query: "library", city: "Chicago", country: "" },
  osm_nearby: { lat: "41.88", lon: "-87.63", type: "library", radius_km: "2" },
  fda_food_recalls: { product: "" },
  fda_devices: { product: "", manufacturer: "" },
  medications_api: { name: "" },
  medications_label: { name: "" },
  medications_recalls: { name: "" },
  medications_interactions: { drug1: "", drug2: "" },
};
const direct = new Set([
  "stock_quote",
  "crypto_price",
  "fed_rates",
  "news_search",
  "global_events",
  "cms_healthcare",
]);
function group(category, entries) {
  return entries
    .filter((e) => e.table !== "commodity_price")
    .map(({ table, label, sample, desc }) => ({
      table,
      label,
      category,
      provider: desc,
      railway: !direct.has(table),
      params: Object.fromEntries(
        [...sample.matchAll(/(\w+)\s*=\s*(?:'([^']+)'|([\d.]+))/g)].map((m) => [
          m[1],
          m[2] ?? m[3],
        ]),
      ),
    }));
}
export const apiSources = [
  ...Object.entries(defaults).map(([table, params]) => {
    const { label, provider } = OPEN_DATA_TABLES[table];
    return {
      table,
      params,
      label,
      provider,
      category:
        provider === "Railway API" || provider === "OpenFDA"
          ? "Health & recalls"
          : "Open data",
      railway: provider === "Railway API",
    };
  }),
  ...group("Finance", FINANCIAL_TABLES),
  ...group("News & events", NEWS_TABLES),
  ...group("Geography", GEO_TABLES),
  ...group("Environment", ENV_TABLES),
  ...group("United States", US_TABLES),
];

export async function readApi(data, capture, input, options) {
  if (data.notebookId)
    return fetchConnection(
      data,
      NotebookStore.getAll(),
      (message) => window.confirm(message),
      undefined,
      capture,
      input,
      options,
    );
  const result = await requestSeries(
    { params: data.params },
    input,
    data.inputMode,
    (msg) => window.confirm(msg),
    async (request) => {
      const started = performance.now();
      const rows = await readBuiltin({ ...data, params: request.params });
      return {
        data: rows,
        diagnostics: {
          mode: "Built-in adapter",
          receivedAt: new Date().toISOString(),
          elapsed: Math.round(performance.now() - started),
        },
      };
    },
    apiSources.find((a) => a.table === data.apiTable)?.label || "built-in API",
  );
  capture?.(result);
  return mapSeries(result, data.apiMapping);
}
async function readBuiltin(data) {
  const def = apiSources.find((a) => a.table === data.apiTable);
  if (!def) throw Error("Choose an API first.");
  const params = Object.fromEntries(
    Object.keys(def.params).map((k) => [
      k,
      String(data.params?.[k] ?? def.params[k]).trim(),
    ]),
  );
  if (params.city && def.table.startsWith("weather_")) {
    delete params.lat;
    delete params.lon;
  }
  if (def.table === "osm_nearby" && !/^[\w-]+$/.test(params.type))
    throw Error("Use an OpenStreetMap amenity name such as library.");
  try {
    if (Object.hasOwn(OPEN_DATA_TABLES, def.table))
      return await fetchOpenDataTable(def.table, params);
    const result = await executeVirtualTable(def.table, params);
    if (!result.rows?.length) throw Error(result.message || "No results.");
    return result.rows;
  } catch (error) {
    throw Error(
      def.label +
        " · " +
        (def.railway
          ? "Check the Newsconseen API service and parameters. "
          : "") +
        error.message,
    );
  }
}
