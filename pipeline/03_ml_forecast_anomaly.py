"""Descriptive outliers plus a seven-day forecast of logged, mapped starts."""
import os
import json

import h3
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
import statsmodels.api as sm

from common import db, OUT, save

os.chdir(OUT)
dates = pd.DatetimeIndex(sorted({row["first_day"] for row in json.loads(
    (OUT / "manifest.json").read_text())}))
daily = db.sql("""
    SELECT bucket::date AS day, sum(n)::INT AS n, sum(secs)::BIGINT AS secs,
        sum(flagged)::INT AS flagged FROM 'timeline.parquet' GROUP BY day ORDER BY day
""").df().set_index("day").loc[dates]
features = pd.DataFrame(dict(volume=np.log1p(daily.n), burden=np.log1p(daily.secs),
                             gps=daily.flagged / daily.n, weekday=dates.day_of_week))
model = IsolationForest(random_state=2026, n_estimators=200, contamination=0.03)
daily["anomaly"] = model.fit_predict(features) == -1
daily["score"] = -model.score_samples(features)
daily.index.name = "day"
daily.to_parquet("anomalies.parquet")

# Use only the uninterrupted tail. Refit at weekly origins with no future data.
tail = pd.date_range(end=dates[-1], periods=84)
if not tail.isin(dates).all():
    raise ValueError("Need 84 consecutive reporting days for validation")
future = pd.date_range(dates[-1] + pd.Timedelta(days=1), periods=7)
design = np.eye(7)[tail.append(future).day_of_week]


def forecast(series):
    def predict(i):
        fit = sm.OLS(series[i-56:i], design[i-56:i]).fit()
        return fit.predict(design[i:i+7])

    errors = series[56:] - np.concatenate([predict(i) for i in range(56, 84, 7)])
    baseline = series[56:] - series[49:77]
    use_ols = abs(errors).mean() <= abs(baseline).mean()
    ols_mae = round(float(abs(errors).mean()), 2)
    point = predict(84) if use_ols else series[-7:]
    if not use_ols:
        errors = baseline
    radius = np.quantile(abs(errors), 0.8, method="higher")
    return dict(method="Weekday OLS" if use_ols else "Seasonal naïve",
                ols=ols_mae, mae=round(float(abs(errors).mean()), 2),
                naive=round(float(abs(series[56:] - series[49:77]).mean()), 2),
                history=series[-21:].tolist(),
                prediction=[[round(max(0, p-radius)), round(p), round(p+radius)] for p in point])


hot = db.sql(f"""
    WITH recent AS (SELECT day,cell,sum(n)::INT AS n FROM 'daily5_*.parquet'
       WHERE day BETWEEN DATE '{tail[0].date()}' AND DATE '{tail[-1].date()}'
       GROUP BY day,cell)
    FROM recent SEMI JOIN (SELECT cell FROM recent GROUP BY cell
      ORDER BY sum(n) DESC,cell LIMIT 10) USING(cell) ORDER BY cell,day
""").df()
by_cell = {h3.int_to_str(int(cell)): forecast(part.set_index("day").n.reindex(tail, fill_value=0).to_numpy())
           for cell, part in hot.groupby("cell")}
save("forecast.json", dict(dates=tail[-21:].append(future).strftime("%Y-%m-%d").tolist(),
                           fleet=forecast(daily.loc[tail].n.to_numpy()), cells=by_cell))
