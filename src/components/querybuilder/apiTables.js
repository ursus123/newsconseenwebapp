export const FINANCIAL_TABLES = [
  { table: "stock_quote",      label: "Stock Quote",       desc: "Real-time stock price & signals",      sample: "SELECT * FROM stock_quote WHERE symbol = 'JNJ'" },
  { table: "crypto_price",     label: "Crypto Price",      desc: "Live crypto prices (CoinGecko)",        sample: "SELECT * FROM crypto_price WHERE coin = 'bitcoin'" },
  { table: "fed_rates",        label: "Fed / FRED Data",   desc: "Federal Reserve economic series",       sample: "SELECT * FROM fed_rates WHERE series = 'FEDFUNDS' AND year_from = '2020'" },
  { table: "commodity_price",  label: "Commodity Prices",  desc: "Gold, oil, wheat, copper prices",       sample: "SELECT * FROM commodity_price WHERE commodity = 'gold'" },
];

export const JOB_TABLES = [
  { table: "bls_wages",        label: "BLS Wages",         desc: "Wages by occupation & state (BLS)",     sample: "SELECT * FROM bls_wages WHERE occupation = 'registered_nurse' AND state = 'Iowa'" },
  { table: "salary_benchmark", label: "Salary Benchmark",  desc: "Compare labor costs across states",     sample: "SELECT * FROM salary_benchmark WHERE role = 'registered_nurse' AND states = 'Iowa,Minnesota,Maine,Indiana'" },
];

export const NEWS_TABLES = [
  { table: "news_search",   label: "News Search",    desc: "Global news search via GDELT",        sample: "SELECT * FROM news_search WHERE query = 'home healthcare Iowa' AND limit = 10" },
  { table: "global_events", label: "Global Events",  desc: "World events by country/category",    sample: "SELECT * FROM global_events WHERE country = 'Nigeria' AND days_back = 7" },
];

export const ENV_TABLES = [
  { table: "air_quality",     label: "Air Quality",     desc: "Real-time AQI any city (OpenAQ)",      sample: "SELECT * FROM air_quality WHERE city = 'Des Moines Iowa'" },
  { table: "earthquake_data", label: "Earthquake Data", desc: "USGS seismic history & risk",           sample: "SELECT * FROM earthquake_data WHERE city = 'San Francisco California' AND days_back = 30 AND min_magnitude = 3" },
  { table: "climate_risk",    label: "Climate Risk",    desc: "Full climate risk assessment",          sample: "SELECT * FROM climate_risk WHERE city = 'Miami Florida'" },
];

export const GEO_TABLES = [
  { table: "geo_overview",       label: "Place Overview",       desc: "Quick summary of any location",         sample: "SELECT * FROM geo_overview WHERE place = 'Lagos Nigeria'" },
  { table: "geo_economy",        label: "Country Economy",      desc: "Economic indicators any country",        sample: "SELECT * FROM geo_economy WHERE country = 'Nigeria'" },
  { table: "geo_population",     label: "Population Data",      desc: "Population trends any country",          sample: "SELECT * FROM geo_population WHERE country = 'Kenya'" },
  { table: "geo_competitors",    label: "Business Density",     desc: "Competitors near any city",              sample: "SELECT * FROM geo_competitors WHERE city = 'Kigali Rwanda' AND business_type = 'pharmacy' AND radius_km = 10" },
  { table: "geo_infrastructure", label: "Infrastructure Scan",  desc: "Full facilities scan any city",          sample: "SELECT * FROM geo_infrastructure WHERE city = 'Nairobi Kenya' AND radius_km = 15" },
  { table: "geo_weather_profile",label: "Weather Profile",      desc: "16-day climate profile any city",        sample: "SELECT * FROM geo_weather_profile WHERE city = 'Cape Town South Africa'" },
  { table: "geo_cost_of_living", label: "Cost of Living",       desc: "Cost comparison any country",            sample: "SELECT * FROM geo_cost_of_living WHERE country = 'Rwanda'" },
  { table: "geo_market_size",    label: "Market Opportunity",   desc: "Market size estimation any city",        sample: "SELECT * FROM geo_market_size WHERE city = 'Des Moines Iowa' AND business_type = 'home_healthcare'" },
];

export const US_TABLES = [
  { table: "us_state",        label: "State Demographics",    desc: "Census ACS data any US state",      sample: "SELECT * FROM us_state WHERE state = 'Iowa'" },
  { table: "us_county",       label: "County Breakdown",      desc: "County-level data any US state",    sample: "SELECT * FROM us_county WHERE state = 'Texas' ORDER BY population DESC LIMIT 20" },
  { table: "us_zipcode",      label: "Zip Code Demographics", desc: "Neighborhood demographics by zip",  sample: "SELECT * FROM us_zipcode WHERE zipcode = '50301'" },
  { table: "cms_healthcare",  label: "CMS Provider Ratings",  desc: "Medicare/Medicaid provider data",   sample: "SELECT * FROM cms_healthcare WHERE state = 'Iowa' AND provider_type = 'nursing_home'" },
  { table: "usda_food_access",label: "Food Access & Deserts", desc: "Food access and food desert data",  sample: "SELECT * FROM usda_food_access WHERE state = 'Iowa'" },
];
