"""Descriptive outliers plus seven-day forecasts of low-signal telemetry."""
import os
import json

import h3
import numpy as np
import pandas as pd
from sklearn.ensemble import ExtraTreesRegressor, IsolationForest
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


def forecast(series, decimals):
    """Predict one week at a time. No feature uses a lag shorter than seven days."""
    series = np.asarray(series, dtype=float)
    horizon = np.arange(28, 91)
    lags = series[horizon[:, None] - np.array([7, 14, 21, 28])]
    features = np.column_stack((design[horizon], lags, lags.mean(axis=1)))

    def predict(i):
        fit = sm.OLS(series[i-56:i], design[i-56:i]).fit()
        forest = ExtraTreesRegressor(n_estimators=48, min_samples_leaf=2, random_state=2026)
        forest.fit(features[:i-28], series[28:i])
        return np.array([fit.predict(design[i:i+7]), series[i-7:i],
                         forest.predict(features[i-28:i-21])])

    errors = series[56:] - np.concatenate([predict(i) for i in range(56, 84, 7)], axis=1)
    mae = abs(errors).mean(axis=1)
    best = mae.argmin()
    point = predict(84)[best]
    radius = np.quantile(abs(errors[best]), 0.8, method="higher")
    interval = np.column_stack([np.maximum(0, point-radius), point, point+radius])
    reference = np.median(series[-56:].reshape(8, 7), axis=0)
    # An operational review rule. The comparison is against the same weekday.
    surge = (point >= 1.25 * reference) & (point-reference > mae[best])
    return dict(method=["Weekday OLS", "Seasonal naïve", "Extra Trees"][best],
                mae=round(float(mae[best]), 3), ols=round(float(mae[0]), 3),
                naive=round(float(mae[1]), 3), trees=round(float(mae[2]), 3),
                history=series[-21:].round(decimals).tolist(),
                prediction=interval.round(decimals).tolist(),
                reference=reference.round(3).tolist(), surge=surge.tolist())


# Completion-day medians exclude still-open events at each validation origin.
# Total event-hours, in contrast, come from actual hourly overlaps.
window = f"BETWEEN DATE '{tail[0].date()}' AND DATE '{tail[-1].date()}'"
recent = db.sql(f"""
    WITH starts AS (
      SELECT day,cell,sum(n)::INT AS n,sum(secs)/3600 AS hours,sum(flagged)::INT AS flags
      FROM 'daily5_*.parquet' WHERE day {window} GROUP BY day,cell
    ), completed AS (
      SELECT t1::date AS day,h5 AS cell,median(seconds)/60 AS minutes
      FROM 'events_*.parquet' WHERE t1::date {window} GROUP BY day,cell
    )
    SELECT * FROM starts JOIN completed USING(day,cell) WHERE n>0 ORDER BY cell,day
""").df()
fleet = daily.loc[tail].copy()
fleet["hours"] = fleet.secs / 3600
fleet["minutes"] = db.sql(f"""
    SELECT t1::date AS day,median(seconds)/60 AS minutes
    FROM 'events_*.parquet' WHERE t1::date {window} GROUP BY day
""").df().set_index("day").minutes
fleet["flags"] = fleet.flagged


def models(frame):
    return dict(**forecast(frame.n, 0), hours=forecast(frame.hours, 3),
                minutes=forecast(frame.minutes, 3), starts=int(frame.n.sum()),
                flags=int(frame["flags"].sum()))


by_cell = {h3.int_to_str(int(cell)): models(part)
           for cell, part in recent.groupby("cell") if len(part) == len(tail)}
save("forecast.json", dict(dates=tail[-21:].append(future).strftime("%Y-%m-%d").tolist(),
                           supportDays=len(tail), fleet=models(fleet), cells=by_cell))
