"""
Bangon Turismo - step 0: turn the annual dataset into the monthly dataset.

Input : data/philippines_inbound_tourism_annual_expenditure_2000_2025.csv
        (one row per tourism category, one column per year, 2000-2025)
Output: data/philippines_inbound_tourism_monthly_expenditure.csv
        (Year, Month, Date, Tourism_Product_Category, Inbound_Expenditure_Millions_PHP)

Each year's annual total is split across its 12 months using:
  - Philippine seasonality: summer/Holy Week peak (Mar-Apr), Christmas peak (Dec),
    southwest monsoon low season (Jul-Sep)
  - the 2020 pandemic shock: normal Jan-Feb, lockdown from March
  - small random noise (seeded, so the result is the same every run)
The 12 monthly values are then rescaled so they add up exactly to the annual figure.

Run this first, then the app:   python make_monthly.py   ->   python app.py
"""
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).parent / "data"
ANNUAL_FILE = DATA_DIR / "philippines_inbound_tourism_annual_expenditure_2000_2025.csv"
MONTHLY_FILE = DATA_DIR / "philippines_inbound_tourism_monthly_expenditure.csv"

TOTAL_ROW = "Total Inbound Tourism Expenditure"   # sum of the 7 categories, not a category itself
SEED = 42                                          # same output every run
NOISE = 0.03                                       # about 3% month-to-month variation


def seasonal_factor(month: int) -> float:
    """How busy a month is compared with a normal month (1.00)."""
    if month in (3, 4):
        return 1.25        # summer and Holy Week peak
    if month == 12:
        return 1.35        # Christmas peak
    if month in (7, 8, 9):
        return 0.75        # southwest monsoon low season
    return 1.00


def pandemic_factor(year: int, month: int) -> float:
    """2020 only: lockdown starts in March, so Jan-Feb keep most of that year's spending."""
    if year == 2020:
        return 1.05 if month <= 2 else 0.15
    return 1.00


def annual_to_monthly(annual: pd.DataFrame, seed: int = SEED) -> pd.DataFrame:
    """annual: one row per category, one column per year. Returns one row per category-month."""
    rng = np.random.default_rng(seed)
    rows = []
    for category, by_year in annual.iterrows():
        for year, total in by_year.items():
            year = int(year)
            months = np.arange(1, 13)
            # Step 1: monthly weights from seasonality and the pandemic shock
            weights = np.array([seasonal_factor(m) * pandemic_factor(year, m) for m in months])
            # Step 2: add small random noise so months are not perfectly regular
            weights = weights * (1 + rng.normal(0, NOISE, 12))
            # Step 3: share the annual total across the months by weight (sums back to the total)
            values = total * weights / weights.sum()
            for m, v in zip(months, values):
                date = pd.Timestamp(year=year, month=m, day=1)
                rows.append({
                    "Year": year,
                    "Month": date.strftime("%B"),
                    "Date": date.strftime("%Y-%m-%d"),
                    "Tourism_Product_Category": category,
                    "Inbound_Expenditure_Millions_PHP": round(float(v), 2),
                })
    return pd.DataFrame(rows)


def load_annual(path=ANNUAL_FILE) -> pd.DataFrame:
    annual = pd.read_csv(path).set_index("Tourism_Product_Category")
    annual.index = annual.index.str.strip()
    return annual.drop(index=TOTAL_ROW, errors="ignore")


if __name__ == "__main__":
    annual = load_annual()
    monthly = annual_to_monthly(annual)
    monthly.to_csv(MONTHLY_FILE, index=False)

    # Check: the months of each year add back up to the annual figure
    check = monthly.groupby(["Tourism_Product_Category", "Year"])["Inbound_Expenditure_Millions_PHP"].sum()
    expected = annual.stack()
    expected.index = expected.index.set_names(["Tourism_Product_Category", "Year"])
    expected.index = expected.index.set_levels(expected.index.levels[1].astype(int), level=1)
    worst = (check - expected.reindex(check.index)).abs().max()

    print(f"Read {len(annual)} categories x {annual.shape[1]} years from {ANNUAL_FILE.name}")
    print(f"Wrote {len(monthly)} monthly rows to {MONTHLY_FILE.name}")
    print(f"Largest gap between 12-month sum and annual figure: {worst:.2f} (rounding only)")
