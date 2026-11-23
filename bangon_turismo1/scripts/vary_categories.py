"""
Make the 7 tourism categories behave differently, starting from the existing monthly dataset.

Changes per category:
  1. Seasonality strength - e.g. Travel Agencies and Accommodation swing more between peak and
     low season; Food & Beverage and Other Services are steadier; Shopping has a bigger Christmas peak.
  2. Pandemic impact and recovery speed - each category has its own 2020-2025 path (how deep it fell,
     how fast it came back), instead of one shared path.
  3. Noise - each category gets its own amount of month-to-month noise, where a bad month tends to be
     followed by another weak month (autocorrelated), not pure independent noise.
  4. A few one-off event months (e.g. typhoons in Jul-Nov) at random, per category.

Usage: python vary_categories.py INPUT.csv OUTPUT.csv

NOTE: this has ALREADY been applied to data/philippines_inbound_tourism_monthly_expenditure.csv.
It is kept to document how the dataset was modified. Run it only on the original (unmodified)
dataset; running it on the current file would apply the changes twice.
"""
import sys

import numpy as np
import pandas as pd

SEED = 2025

# Base seasonal pattern already in the data (same for every category)
BASE_SEASON = {1: 1.00, 2: 1.00, 3: 1.25, 4: 1.25, 5: 1.00, 6: 1.00,
               7: 0.75, 8: 0.75, 9: 0.75, 10: 1.00, 11: 1.00, 12: 1.35}

# Per category:
#   season - seasonality strength (1.0 = as now, >1 stronger peaks/lows, <1 flatter)
#   xmas   - extra December effect
#   path   - target recovery rate (% of 2019) for 2020, 2021, 2022, 2023, 2024, 2025
#   noise  - month-to-month noise (share of the value)
PROFILE = {
    "Accommodation services for visitors":
        dict(season=1.25, xmas=1.00, path=[27, 5, 42, 102, 118, 127], noise=0.035),
    "Food and beverage serving services":
        dict(season=0.70, xmas=1.03, path=[38, 12, 63, 116, 131, 138], noise=0.025),
    "Transport services":
        dict(season=1.10, xmas=1.00, path=[29, 6, 49, 108, 124, 133], noise=0.030),
    "Travel agencies and other reservation services":
        dict(season=1.35, xmas=1.00, path=[24, 4, 33, 86, 99, 109], noise=0.055),
    "Entertainment and recreation services":
        dict(season=1.15, xmas=1.02, path=[22, 3, 36, 79, 96, 112], noise=0.045),
    "Shopping":
        dict(season=0.90, xmas=1.12, path=[35, 10, 58, 112, 129, 141], noise=0.035),
    "Other services":
        dict(season=0.60, xmas=1.00, path=[40, 14, 66, 104, 114, 121], noise=0.020),
}
PATH_YEARS = [2020, 2021, 2022, 2023, 2024, 2025]
EVENT_CATEGORIES_HIT_BY_TYPHOONS = ("Accommodation", "Transport", "Entertainment", "Travel")


def ar1_noise(rng, n, sd, phi=0.5):
    """Noise where each month partly carries over from the month before."""
    e = rng.normal(0, sd * np.sqrt(1 - phi ** 2), n)
    out = np.zeros(n)
    for i in range(n):
        out[i] = (phi * out[i - 1] if i else 0) + e[i]
    return out


def vary(df: pd.DataFrame) -> pd.DataFrame:
    rng = np.random.default_rng(SEED)
    df = df.copy()
    df["Date"] = pd.to_datetime(df["Date"])
    col = "Inbound_Expenditure_Millions_PHP"
    for cat, prof in PROFILE.items():
        m = df["Tourism_Product_Category"] == cat
        s = df.loc[m].set_index("Date")[col].astype(float)
        month = s.index.month

        # 1. seasonality strength: base season ** strength, plus a Christmas tweak
        base = np.array([BASE_SEASON[x] for x in month])
        s = s * base ** (prof["season"] - 1) * np.where(month == 12, prof["xmas"], 1.0)

        # 2. pandemic path: rescale each year 2020-2025 to hit this category's recovery target
        y2019 = s[s.index.year == 2019].sum()
        for year, target in zip(PATH_YEARS, prof["path"]):
            in_year = s.index.year == year
            shocked = in_year & ~((year == 2020) & (month <= 2))      # Jan-Feb 2020 were normal
            normal = in_year & ~shocked
            goal = y2019 * target / 100 - s[normal].sum()
            s[shocked] = s[shocked] * goal / s[shocked].sum()

        # 3. category-specific, autocorrelated noise
        s = s * (1 + ar1_noise(rng, len(s), prof["noise"]))

        # 4. one-off events: typhoon months (Jul-Nov) for travel-related categories, pre-2020
        if cat.startswith(EVENT_CATEGORIES_HIT_BY_TYPHOONS):
            candidates = s.index[(s.index.year < 2020) & (s.index.month.isin([7, 8, 9, 10, 11]))]
            for d in rng.choice(candidates, size=4, replace=False):
                s[d] *= rng.uniform(0.82, 0.92)

        df.loc[m, col] = s.round(2).values
    df["Date"] = df["Date"].dt.strftime("%Y-%m-%d")
    return df


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    vary(pd.read_csv(src)).to_csv(dst, index=False)
    print("written", dst)
