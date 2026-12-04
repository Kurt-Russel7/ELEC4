# Bangon Turismo Monitor

Flask web dashboard for analyzing and forecasting Philippine inbound tourism
expenditure by tourism product category.

## Data source

Philippine Statistics Authority (PSA), OpenSTAT: inbound tourism expenditure by tourism
product category, 2000-2025, in millions of pesos (seven categories). The source line shown
in the dashboard footer is set by `DATA_SOURCE_NOTE` at the top of `app.py`.

## How to run

1. Install Python 3.10 or newer.
2. Open a terminal in this folder and install the libraries:

       pip install -r requirements.txt

3. Start the app:

       python app.py

4. Wait for "Ready." (models train once at startup, about 10-20 seconds),
   then open http://127.0.0.1:5000 in your browser.

The charts load Plotly.js from the internet, so you need a connection the first time a page opens.

## Folder structure

    bangon_turismo1/
    ├── app.py              Flask routes: prepares data for each page
    ├── analysis.py         Data cleaning, YoY growth, recovery rates, models, metrics
    ├── requirements.txt
    ├── data/               The dataset (CSV)
    ├── templates/          HTML pages (Jinja2)
    │   ├── base.html       Shared top bar, page header with the filters, footer
    │   ├── overview.html
    │   ├── recovery.html
    │   ├── forecast.html
    │   ├── evaluation.html
    │   └── data.html
    └── static/
        ├── css/style.css   All styling
        ├── js/charts.js    All charts (Plotly.js)
        └── img/            Logo and browser-tab icon

## Pages and proposal features

| Page | Features from the proposal |
|---|---|
| Overview | Trend visualization (COVID period highlighted), share of expenditure by category (donut), growth rate insights (YoY heatmap), recovery status |
| Recovery & comparison | Recovery status, category comparison |
| Forecast | Forecast panel with 95% prediction interval |
| Model evaluation | MAE, RMSE, MAPE on the 2023-2025 test set |
| Data | Upload a replacement CSV and retrain the models without touching the terminal |

Each page shows only the filters it uses, in the page header: Overview has category, forecast
model and year range; Recovery has category and year range; Forecast has category, model and
history start; Model evaluation has category. Filters are page-level: they apply only to the
page they are on, and every tab opens with its own defaults.

Every data table has an **Export CSV** link next to its heading that downloads exactly what's
on screen (same filters, same year/category selection). The forecast and test-period charts also
have a camera icon in their toolbar (hover over the chart) to save a PNG.

## Replacing the dataset from the browser

Open the **Data** tab to see row counts and date range for the file currently loaded, and to
upload a new CSV. The upload must have `Date`, `Tourism_Product_Category` and
`Inbound_Expenditure_Millions_PHP` columns, with the same seven tourism categories already in
`SHORT_NAMES`/`SARIMA_ORDERS` (see `analysis.py`) since the SARIMA orders are tuned per category.
The previous file is copied into `data/backups/` before it's replaced, and if the new file fails
to train (bad data, unknown category, etc.) the upload is rejected and the original file is
restored automatically.

## Running the analysis without the website

    python analysis.py

This prints the accuracy table and saves CSV results to an `outputs/` folder.

## Notes for the paper

- Source: Philippine Statistics Authority (PSA), OpenSTAT.
- Monthly values were derived from the annual totals, so they will not match a monthly table on
  OpenSTAT; describe this step in the methodology section.
- Train: Jan 2000 - Dec 2022. Test: Jan 2023 - Dec 2025. Forecast: Jan 2026 - Dec 2028.
- Every model includes a COVID dummy (Mar 2020 - Dec 2022) and monthly seasonality.
- SARIMA orders were chosen with `auto.arima()` in R and reused in Python (see `SARIMA_ORDERS` in analysis.py).
  Python's statsmodels estimates the coefficients slightly differently, so SARIMA's metrics differ
  a little from the R results. The regression metrics match R exactly.
- The best model per category is the one with the lowest RMSE on the test set.
- Edit `DATA_SOURCE_NOTE` and `UNIT_LABEL` at the top of app.py to match how the data is described in the paper.
