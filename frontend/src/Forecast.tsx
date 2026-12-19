import { createPortal } from "react-dom"
import { useEffect, useRef } from "react"
import * as echarts from "echarts/core"
import { ScatterChart } from "echarts/charts"
import { GeoComponent } from "echarts/components"
import { cellToLatLng } from "h3-js"
import {
  ArrowRight,
  TriangleAlert,
  Download,
  ChevronDown,
} from "lucide-react"
import { land } from "./geography.json"
import { Chart, ForecastDetail } from "./Charts"
import {
  label,
  format,
  forecastNumber,
  nearest,
  noEvents,
  shift,
  useData,
  type Span,
  type Region,
  type Prediction,
  type Metric,
} from "./data"
import { type Theme, themeMeta } from "./theme"

echarts.use([GeoComponent, ScatterChart])
echarts.registerMap("study", land as Parameters<typeof echarts.registerMap>[1])

const targets = {
  starts: { name: "Event starts", unit: "starts" },
  hours: { name: "Logged hours", unit: "h" },
  minutes: { name: "Median duration", unit: "min" },
}
type Target = keyof typeof targets
type Filters = { target: string; day: number; region: string }

export function Forecast({
  inspect,
  filters,
  update,
  theme,
}: {
  filters: Filters
  update: (v: Filters) => void
  inspect: (id: string, span: Span, metric: Metric) => void
  theme: Theme
}) {
  const { data, error } = useData<Prediction>("/api/forecast")
  const id =
    data && Object.hasOwn(data.cells, filters.region) ? filters.region : ""
  const target = Object.hasOwn(targets, filters.target)
    ? (filters.target as Target)
    : "hours"
  const day =
    Number.isInteger(filters.day) && filters.day >= 0 && filters.day < 7
      ? filters.day
      : 0
  const set = (region: string) => update({ ...filters, region })
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    const rail = list.current
    if (!rail || window.matchMedia("(max-width:840px)").matches) return
    const row = rail.querySelector<HTMLElement>(
      ".watchRows [aria-pressed=true]",
    )
    if (!row) rail.scrollTop = 0
    else row.scrollIntoView({ block: "nearest" })
  }, [id, day, target])
  const stage = useRef<HTMLDivElement>(null)
  function inspectZone(cell: string) {
    set(cell)
    if (window.matchMedia("(max-width: 840px)").matches)
      stage.current?.scrollIntoView()
    else stage.current?.scrollTo(0, 0)
  }
  if (!data)
    return (
      <div id="analysis" className="page" role="status">
        {error || "Loading forecast…"}
      </div>
    )
  const c = themeMeta[theme].chart
  const { name, unit } = targets[target]
  const forecast = (r: Region) => (target === "starts" ? r : r[target])
  const regions = data.cells
  const region = id ? data.cells[id] : data.fleet
  const model = forecast(region)
  const future = data.dates.slice(-7),
    cutoff = data.dates.at(-8)!
  const trends = Object.entries(data.cells).map(([cell, r]) => {
    const m = forecast(r)
    const [lat, lon] = cellToLatLng(cell)
    return {
      cell,
      place: nearest(cell),
      surge: m.surge[day],
      point: m.prediction[day][1],
      lon,
      lat,
      reference: m.reference[day],
    }
  })
  // Draw flagged and selected zones last when their symbols overlap.
  const options = [...trends].sort(
    (a, b) => a.place.localeCompare(b.place) || a.cell.localeCompare(b.cell),
  )
  trends.sort(
    (a, b) =>
      Number(a.cell === id) - Number(b.cell === id) ||
      Number(a.surge) - Number(b.surge) ||
      b.point - a.point,
  )
  const alerts = future.map(
    (_, i) =>
      Object.values(data.cells).filter((r) => forecast(r).surge[i]).length,
  )
  const order = [...trends].sort(
    (a, b) => Number(b.surge) - Number(a.surge) || b.point - a.point,
  )
  const max = Math.max(
    ...Object.values(data.cells).flatMap((r) =>
      forecast(r).prediction.map((p) => p[1]),
    ),
  )
  const [lo, point, hi] = model.prediction[day]
  const weekday = new Date(future[day] + "T00:00:00Z").toLocaleDateString(
    "en-GB",
    {
      weekday: "long",
      timeZone: "UTC",
    },
  )
  const usual = model.reference[day]
  const change = point - usual
  const support =
    Object.values(data.cells).reduce((sum, r) => sum + r.starts, 0) /
    data.fleet.starts
  const title =
    (id ? "Near " + nearest(id) : "Entire fleet") + ", " + name.toLowerCase()
  function exportWatch() {
    const rows = [
      [
        "date",
        "h3",
        "latitude",
        "longitude",
        "metric",
        "unit",
        "forecast",
        "lower",
        "upper",
        "weekday_median",
        "surge_review",
        "method",
        "validation_mae",
        "prior_starts",
        "gps_flags",
      ],
    ]
    for (const d of future.keys()) {
      for (const t of order) {
        const r = regions[t.cell]
        const m = forecast(r)
        const [low, p, high] = m.prediction[d]
        rows.push(
          [
            future[d],
            t.cell,
            t.lat,
            t.lon,
            target,
            unit,
            p,
            low,
            high,
            m.reference[d],
            m.surge[d],
            m.method,
            m.mae,
            r.starts,
            r.flags,
          ].map(String),
        )
      }
    }
    const link = document.createElement("a")
    link.href = URL.createObjectURL(
      new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }),
    )
    link.download = "forecast-" + target + "-" + future[0] + ".csv"
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return (
    <div className="workspace forecast">
      {createPortal(
        <button
          className="export"
          aria-label="Export week"
          onClick={exportWatch}
        >
          <Download aria-hidden="true" />
          <span>Export week</span>
        </button>,
        document.getElementById("weekly-export")!,
      )}
      <aside
        ref={list}
        className="watch"
        tabIndex={-1}
        aria-label="Zones to review"
      >
        <div className="watchHeader">
          <h2>Zones to review</h2>
          <p>
            {name} on {label(future[day], true)}. Surge flags appear first.
          </p>
          <button
            className="fleet"
            aria-pressed={!id}
            onClick={() => inspectZone("")}
          >
            Entire fleet{" "}
            <strong>
              {forecastNumber(forecast(data.fleet).prediction[day][1])} {unit}
            </strong>
          </button>
        </div>
        <div className="watchRows">
          {order.map((t) => (
            <button
              key={t.cell}
              aria-pressed={id === t.cell}
              onClick={() => inspectZone(t.cell)}
            >
              <span>
                {t.surge && (
                  <>
                    <TriangleAlert
                      aria-hidden="true"
                      className="warning inline"
                    />
                    <span className="sr-only">Surge flag: </span>{" "}
                  </>
                )}
                {t.place}
                <small>{t.cell}</small>
              </span>
              <span>
                {forecastNumber(t.point)} {unit}
                <small>
                  {weekday} median {forecastNumber(t.reference)} {unit}
                </small>
              </span>
            </button>
          ))}
        </div>
      </aside>
      <div className="projections" id="analysis" tabIndex={-1} ref={stage}>
        <header>
          <div>
            <h1>Seven-day forecast</h1>
            <p>
              {trends.length} qualifying zones from reports through{" "}
              {label(cutoff, true)}
            </p>
          </div>
          <button
            className="jump"
            onClick={() => {
              list.current?.focus()
              list.current?.scrollIntoView()
            }}
          >
            Review zones <ArrowRight aria-hidden="true" />
          </button>
          <div className="targets">
            {(Object.keys(targets) as Target[]).map((k) => (
              <button
                key={k}
                aria-pressed={k === target}
                onClick={() => update({ ...filters, target: k })}
              >
                {targets[k].name}
              </button>
            ))}
          </div>
        </header>
        <div className="forecastDays">
          {future.map((d, i) => (
            <button
              key={d}
              aria-pressed={day === i}
              onClick={() => update({ ...filters, day: i })}
            >
              <strong>{label(d)}</strong>
              <span className={alerts[i] ? "warning" : ""}>
                {alerts[i]
                  ? alerts[i] + (alerts[i] === 1 ? " flag" : " flags")
                  : "No flags"}
              </span>
            </button>
          ))}
        </div>
        <div className="split outlook">
          <div className="paper zoneMap">
            <div className="row">
              <h2>
                {name}, {label(future[day], true)}
              </h2>
              <span>H3 level 5</span>
            </div>
            <Chart
              theme={theme}
              options={{
                geo: {
                  map: "study",
                  boundingCoords: [
                    [-10, 39],
                    [13, 18],
                  ],
                  aspectScale: 0.85,
                  roam: true,
                  scaleLimit: { min: 1, max: 15 },
                  silent: true,
                  layoutCenter: ["50%", "55%"],
                  layoutSize: "88%",
                  itemStyle: {
                    areaColor: c.geoArea,
                    borderColor: c.geoBorder,
                    borderWidth: 1,
                  },
                  emphasis: { disabled: true },
                },
                tooltip: {
                  confine: true,
                  renderMode: "richText",
                  formatter: (e: { dataIndex: number }) => {
                    const t = trends[e.dataIndex]
                    return (
                      "Near " +
                      t.place +
                      ", " +
                      forecastNumber(t.point) +
                      " " +
                      unit +
                      "\n" +
                      t.cell
                    )
                  },
                },
                series: [
                  {
                    type: "scatter",
                    coordinateSystem: "geo",
                    data: trends.map((t) => ({
                      name: t.place,
                      value: [t.lon, t.lat, t.point],
                      symbolSize: Math.max(8, 30 * Math.sqrt(t.point / max)),
                      itemStyle: {
                        color: t.surge ? c.geoAlert : c.geoPoint,
                        opacity: 0.94,
                        borderColor:
                          t.cell === id
                            ? c.geoSelectedBorder
                            : c.geoPointBorder,
                        borderWidth: t.cell === id ? 3 : 1,
                      },
                      label: {
                        show: t.cell === (id || order[0]?.cell),
                        position: "top",
                        color: c.geoLabelText,
                        backgroundColor: c.geoLabelBg,
                        borderRadius: 3,
                        padding: [3, 5],
                        formatter: "{b}",
                      },
                    })),
                    labelLayout: { hideOverlap: true },
                  },
                ],
              }}
              onClick={(e) => {
                if (trends[e.dataIndex]) inspectZone(trends[e.dataIndex].cell)
              }}
            />
            <div className="mapCaption">
              <span>Larger circles mean higher forecasts.</span>
              <span>Orange marks surge flags.</span> Natural Earth
            </div>
          </div>
          <div className="paper review" aria-live="polite">
            <div className="row">
              <div className="selectField">
                <select
                  value={id}
                  aria-label="Forecast region"
                  onChange={(e) => set(e.target.value)}
                >
                  <option value="">Entire fleet</option>
                  {options.map((t) => (
                    <option value={t.cell} key={t.cell}>
                      {t.place}, {t.cell}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </div>
              <button
                className="back"
                onClick={() =>
                  inspect(
                    id,
                    [shift(cutoff, 1 - data.supportDays), cutoff],
                    target === "starts" ? 1 : 2,
                  )
                }
              >
                Inspect {data.supportDays}-day history{" "}
                <ArrowRight aria-hidden="true" />
              </button>
            </div>
            <div className="scores">
              <div>
                {label(future[day], true)}
                <b>
                  {forecastNumber(point)} {unit}
                </b>
              </div>
              <div>
                Forecast range
                <b>
                  {forecastNumber(lo)} to {forecastNumber(hi)} {unit}
                </b>
              </div>
              <div>
                {weekday} median
                <b>
                  {forecastNumber(usual)} {unit}
                </b>
              </div>
            </div>
            <p>
              {format(region.starts)} starts in {data.supportDays} days,{" "}
              {format((100 * region.flags) / region.starts)}% with GPS flags
            </p>
            <p>
              {target === "minutes"
                ? "We group events by the day they ended. Their median duration cannot tell us how long a network outage lasted."
                : target === "hours"
                  ? "We add up the time each event lasts that day. Overlapping events can push the total above 24 hours."
                  : "One tracker can report several events. Busier routes may have more starts."}
            </p>
            <p>
              <strong className={model.surge[day] ? "warning" : ""}>
                {model.surge[day]
                  ? "Surge flag. Check the reports and repeat the drive."
                  : "No surge flag."}
              </strong>{" "}
              {change === 0
                ? "The forecast matches the median"
                : `The forecast is ${forecastNumber(Math.abs(change))} ${unit} ${change > 0 ? "above" : "below"} the median`}{" "}
              for the last eight {weekday}s. We flag increases of at least 25%
              that also exceed the validation mean absolute error of {model.mae}{" "}
              {unit}.
            </p>
          </div>
        </div>
        <ForecastDetail
          {...{ model, title, unit, day, theme }}
          dates={data.dates}
        />{" "}
        <div className="biasPanel">
          <h2>Why some zones have no forecast</h2>
          <p>
            A blank zone may still have logged events. We only forecast zones
            with event starts and completions on each of the last{" "}
            {data.supportDays} days. The {trends.length} qualifying zones
            account for {format(100 * support)}% of mapped starts during that
            period.
          </p>
          <small>
            In Explorer, <strong>{noEvents}</strong> means the fleet recorded no
            events there for the selected dates.
          </small>
        </div>
      </div>
    </div>
  )
}
