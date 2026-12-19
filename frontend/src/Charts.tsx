import { useEffect, useRef, useState, useMemo } from "react"
import * as echarts from "echarts/core"
import { BarChart, LineChart, HeatmapChart } from "echarts/charts"
import {
  TooltipComponent,
  GridComponent,
  DataZoomComponent,
  LegendComponent,
  VisualMapComponent,
} from "echarts/components"
import { CanvasRenderer } from "echarts/renderers"
import {
  Play,
  Pause,
  CalendarDays,
  ChevronRight,
  ChevronLeft,
  ChartNoAxesCombined,
} from "lucide-react"
import {
  type Info,
  type Metric,
  type Model,
  type Span,
  type Hour,
  date,
  shift,
  within,
  label,
  format,
  forecastNumber,
  compact,
  value,
  metrics,
} from "./data"
echarts.use([
  BarChart,
  LineChart,
  HeatmapChart,
  TooltipComponent,
  GridComponent,
  DataZoomComponent,
  LegendComponent,
  VisualMapComponent,
  CanvasRenderer,
])
const iris = "#b4a4ff",
  axis = {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: "#a7aec6", fontSize: 11 },
  },
  yAxis = {
    ...axis,
    type: "value",
    axisLabel: { ...axis.axisLabel, formatter: compact },
    splitLine: { lineStyle: { color: "#2b3041" } },
  }
const grid = { left: 52, right: 20, top: 18, bottom: 34 }
const tooltip = {
  trigger: "axis",
  confine: true,
  valueFormatter: (v: number) => (v == null ? "No report" : format(v)),
}
type Event = { dataIndex: number; value: number[]; end: number; start: number }
export function Chart({
  options,
  onClick,
  onZoom,
}: {
  options: object
  onClick?: (v: Event) => void
  onZoom?: (v: Event) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const chart = echarts.init(el.current!, {
      legend: { textStyle: { color: "#d4d8ed" } },
      tooltip: {
        backgroundColor: "#191d2d",
        textStyle: { color: "#f7f8ff" },
        borderColor: "#424861",
      },
    })
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: "Inter Variable, sans-serif" },
      ...options,
    })
    if (onClick) chart.on("click", (e) => onClick(e as unknown as Event))
    if (onZoom) chart.on("datazoom", (e) => onZoom(e as unknown as Event))
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(el.current!)
    return () => {
      resize.disconnect()
      chart.dispose()
    }
  }, [options])
  return <div className="chart" ref={el} />
}
type Linked = {
  info: Info
  range: Span
  change: (s: Span) => void
  metric: Metric
}
export function Timeline({
  info,
  range,
  change,
  metric,
  inspecting,
}: Linked & { inspecting: boolean }) {
  const [playing, play] = useState(false)
  const first = info.days[0][0],
    last = info.days.at(-1)![0]
  const dates = useMemo(() => {
    const available = new Map(info.days.map((d) => [d[0], d]))
    const arr = []
    for (let d = first; d <= last; d = shift(d, 1))
      arr.push({ d, day: available.get(d) })
    return arr
  }, [info])
  const index = (s: string) => dates.findIndex((v) => v.d === s)
  const select = (span: Span) => {
    play(false)
    change(span)
  }
  useEffect(() => {
    if (!playing) return
    const id = setTimeout(() => {
      const next = info.days.find((d) => d[0] > range[1])
      if (!next) {
        play(false)
        return
      }
      change([next[0], next[0]])
    }, 1200)
    return () => clearTimeout(id)
  }, [playing, range])
  const options = useMemo(() => {
    const vals = dates.map(({ day }) =>
      day
        ? {
            value: value(day[metric], metric),
            itemStyle: day[4] ? { color: "#ffb36f" } : undefined,
          }
        : null,
    )
    return {
      tooltip,
      grid: { ...grid, top: 10, bottom: 48 },
      xAxis: {
        ...axis,
        type: "category",
        data: dates.map((d) => d.d),
        axisLabel: {
          ...axis.axisLabel,
          formatter: (d: string) => label(d),
          hideOverlap: true,
        },
      },
      yAxis: { ...yAxis, splitNumber: 2 },
      dataZoom: [
        {
          type: "slider",
          height: 23,
          dataBackground: {
            lineStyle: { color: "#b6bbd4" },
            areaStyle: { color: "#657192" },
          },
          selectedDataBackground: {
            lineStyle: { color: iris },
            areaStyle: { color: iris },
          },
          bottom: 0,
          startValue: index(range[0]),
          endValue: index(range[1]),
          realtime: false,
          brushSelect: true,
          showDataShadow: true,
          fillerColor: "#ab95ff40",
          borderColor: "#474d64",
          handleStyle: { color: iris },
          showDetail: false,
          moveHandleSize: 3,
          moveHandleStyle: { color: iris },
        },
      ],
      series: [
        {
          name: metrics[metric],
          type: "bar",
          data: vals,
          barMaxWidth: 30,
          barWidth: "72%",
          itemStyle: { color: "#9e91fb", borderRadius: [2, 2, 0, 0] },
        },
      ],
    }
  }, [dates, range, metric])
  const prev = info.days.findLast((d) => d[0] < range[0])?.[0]
  const next = info.days.find((d) => d[0] > range[1])?.[0]
  return (
    <section className="timeline" aria-label="Event timeline">
      {inspecting && (
        <h2 className="timelineScope">
          Entire fleet · {metrics[metric].toLowerCase()} per day
        </h2>
      )}
      <div className="row">
        <div className="transport">
          <button
            aria-label="Previous reporting day"
            title="Previous reporting day"
            disabled={!prev}
            onClick={() => prev && select([prev, prev])}
          >
            <ChevronLeft />
          </button>
          <button
            className="play"
            aria-label={playing ? "Pause" : "Play days"}
            onClick={() => {
              if (!playing && range[1] === last) {
                const start = range[0] === last ? first : range[0]
                change([start, start])
              }
              play(!playing)
            }}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button
            aria-label="Next reporting day"
            title="Next reporting day"
            disabled={!next}
            onClick={() => next && select([next, next])}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="dates">
          <CalendarDays />
          {range.map((d, i) => (
            <label key={i}>
              {i === 1 && <span>to</span>}
              {label(d, true)}
              <input
                type="date"
                name={i ? "end" : "start"}
                autoComplete="off"
                aria-label={i ? "End day" : "Start day"}
                min={i ? range[0] : first}
                max={i ? last : range[1]}
                value={d}
                onChange={(e) => {
                  const v = e.target.value
                  if (v && e.target.validity.valid)
                    select(i ? [range[0], v] : [v, range[1]])
                }}
              />
            </label>
          ))}
        </div>
        {!inspecting && <span className="hint">{metrics[metric]} per day</span>}
        {info.days.some((d) => d[4] && within(d[0], range)) && (
          <span className="outlierKey">Unusual day</span>
        )}
        <div className="periods">
          {[7, 30, 90, 0].map((n) => {
            const start = n ? shift(last, 1 - n) : first
            return (
              <button
                key={n}
                className={
                  range[0] === start && range[1] === last ? "active" : ""
                }
                onClick={() => select([start, last])}
              >
                {n ? n + "D" : "All"}
              </button>
            )
          })}
        </div>
      </div>
      <Chart
        options={options}
        onClick={(e) => {
          const d = dates[e.dataIndex]?.d
          if (d) select([d, d])
        }}
        onZoom={(e) => {
          const idx = (v: number) =>
            dates[Math.round((v * (dates.length - 1)) / 100)].d
          select([idx(e.start), idx(e.end)])
        }}
      />
    </section>
  )
}
function profile(hours: Hour[], span: Span, m: Metric) {
  const result = Array<number>(24).fill(0)
  for (const [d, h, ...values] of hours)
    if (within(d, span)) result[h] += value(values[m - 1], m)
  return result
}
// Overlay two magnitude bands on each side of zero. Each band restarts
// at the baseline, leaving the full hourly comparison visible above it.
function Horizon({ delta }: { delta: number[] }) {
  const step = Math.max(...delta.map(Math.abs)) / 2 || 1
  const bands = [1, -1].flatMap((sign) =>
    [0, 1].map((i) => ({
      type: "line",
      symbol: "none",
      lineStyle: { opacity: 0 },
      areaStyle: {
        color: (sign === 1 ? ["#7260bc", "#bfadff"] : ["#aa664d", "#ffb36f"])[
          i
        ],
        opacity: 1,
      },
      data: delta.map((v) => Math.max(0, Math.min(1, (sign * v) / step - i))),
    })),
  )
  return (
    <div className="horizon">
      <p>
        Hourly change · <b style={{ color: iris }}>increase</b> /{" "}
        <b style={{ color: "#ffb36f" }}>decrease</b> · {format(step)} per band
      </p>
      <Chart
        options={{
          grid: { ...grid, top: 5, bottom: 6 },
          tooltip: {
            trigger: "axis",
            confine: true,
            formatter: (e: Event[]) =>
              e[0].dataIndex + "h · " + format(delta[e[0].dataIndex]),
          },
          xAxis: {
            show: false,
            type: "category",
            data: delta.map((_, i) => i),
          },
          yAxis: { show: false, type: "value", max: 1 },
          series: bands,
        }}
      />
    </div>
  )
}
export function Patterns({ info, range, change, metric }: Linked) {
  const first = info.days[0][0],
    last = info.days.at(-1)![0]
  const offset = (date(first).getUTCDay() + 6) % 7
  const dayIndex = (d: string) => (+date(d) - +date(first)) / 86400000 + offset
  const week = (d: string) => Math.floor(dayIndex(d) / 7)
  // Keep individual days large enough to tap on narrow screens.
  const [small, setSmall] = useState(
    () => matchMedia("(max-width:640px)").matches,
  )
  const [allWeeks, showAll] = useState(false)
  const [anchor, move] = useState<string>()
  useEffect(() => {
    const query = matchMedia("(max-width:640px)")
    const resize = () => setSmall(query.matches)
    query.addEventListener("change", resize)
    return () => query.removeEventListener("change", resize)
  }, [])
  const compactCalendar = small && !allWeeks
  const lastWeek = week(last)
  const startWeek = compactCalendar
    ? Math.max(0, Math.min(lastWeek - 7, week(anchor || range[1]) - 7))
    : 0
  const endWeek = compactCalendar ? Math.min(startWeek + 7, lastWeek) : lastWeek
  const monday = (n: number) => shift(first, n * 7 - offset)
  const ceiling = Math.max(...info.days.map((d) => value(d[metric], metric)))
  const days = info.days
    .filter((d) => week(d[0]) >= startWeek && week(d[0]) <= endWeek)
    .map((d) => [
      week(d[0]) - startWeek,
      dayIndex(d[0]) % 7,
      value(d[metric], metric),
      d[0],
    ])
  const prior: Span = [
    shift(range[0], (+date(range[0]) - +date(range[1])) / 86400000 - 1),
    shift(range[0], -1),
  ]
  const now = profile(info.hours, range, metric),
    before = profile(info.hours, prior, metric)
  const count = (s: Span) => info.days.filter((d) => within(d[0], s)).length
  return (
    <div className="history">
      <div className="paper calendar">
        <div className="row">
          <h2>Reporting calendar</h2>
          <div className="ramp">
            0 <i /> {format(ceiling)} {metrics[metric].toLowerCase()}
          </div>
        </div>
        <p>Choose a day to compare hours. Blank dates have no report.</p>
        {small && (
          <div className="calendarNav">
            <button
              aria-pressed={allWeeks}
              onClick={() => {
                showAll(!allWeeks)
                move(undefined)
              }}
            >
              {allWeeks ? "Show 8 weeks" : "All dates"}
            </button>
            {compactCalendar && (
              <>
                <button
                  aria-label="Earlier weeks"
                  title="Earlier weeks"
                  disabled={!startWeek}
                  onClick={() => move(monday(startWeek - 1))}
                >
                  <ChevronLeft />
                </button>
                <span aria-live="polite">
                  {label(monday(startWeek))} to{" "}
                  {label(shift(monday(endWeek), 6), true)}
                </span>
                <button
                  aria-label="Later weeks"
                  title="Later weeks"
                  disabled={endWeek === lastWeek}
                  onClick={() => move(monday(endWeek + 8))}
                >
                  <ChevronRight />
                </button>
              </>
            )}
          </div>
        )}
        <Chart
          options={{
            grid: {
              ...grid,
              top: 12,
              left: small ? 37 : grid.left,
              right: small ? 12 : grid.right,
            },
            xAxis: {
              ...axis,
              type: "category",
              data: Array.from({ length: endWeek - startWeek + 1 }, (_, i) =>
                monday(i + startWeek),
              ),
              axisLabel: {
                ...axis.axisLabel,
                formatter: (v: string) => label(v),
              },
            },
            yAxis: {
              ...axis,
              inverse: true,
              type: "category",
              data: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
            },
            visualMap: {
              min: 0,
              max: ceiling,
              dimension: 2,
              show: false,
              inRange: { color: ["#353556", "#7b6be5", "#ed82be", "#ffda70"] },
            },
            tooltip: {
              confine: true,
              formatter: (e: { value: [number, number, number, string] }) =>
                label(e.value[3], true) + " · " + format(e.value[2]),
            },
            series: [
              {
                type: "heatmap",
                data: days.map((v) => ({
                  value: v,
                  itemStyle: within(String(v[3]), range)
                    ? { borderColor: "#e2dafe", borderWidth: 1 }
                    : undefined,
                })),
                itemStyle: { borderColor: "#171a26", borderWidth: 2 },
              },
            ],
          }}
          onClick={(e) => {
            const d = String(e.value[3])
            change([d, d])
          }}
        />
      </div>
      <div className="paper hourly">
        <h2>Hourly totals</h2>
        <p>
          Selected dates · {count(range)}{" "}
          {count(range) === 1 ? "report" : "reports"}
          {" · "}Previous period · {count(prior)}{" "}
          {count(prior) === 1 ? "report" : "reports"}
        </p>
        {count(range) !== count(prior) && (
          <p className="gapNote">
            Missing reports can explain a difference in totals.
          </p>
        )}
        <Chart
          options={{
            grid: { ...grid, top: 44 },
            tooltip,
            legend: { top: 5 },
            xAxis: {
              ...axis,
              type: "category",
              data: Array.from(
                { length: 24 },
                (_, i) => String(i).padStart(2, "0") + "h",
              ),
            },
            yAxis,
            series: [range, prior].map((span, i) => ({
              name: i ? "Previous" : "Selected",
              type: "line",
              smooth: true,
              showSymbol: false,
              color: i ? "#5ecad0" : iris,
              lineStyle: { type: i ? "dashed" : "solid", width: 2.5 },
              data: count(span) ? (i ? before : now) : [],
            })),
          }}
        />
        {count(range) > 0 && count(range) === count(prior) && (
          <Horizon delta={now.map((n, i) => n - before[i])} />
        )}
      </div>
    </div>
  )
}

export function ForecastDetail({
  model,
  dates,
  title,
  unit,
  day,
}: {
  model: Model
  dates: string[]
  title: string
  unit: string
  day: number
}) {
  const { history, prediction } = model
  const pad = Array(history.length).fill(null)
  const lines = [
    ["Lower", prediction.map((p) => p[0])],
    ["Band", prediction.map((p) => p[2] - p[0])],
  ] as const
  return (
    <>
      <div className="paper fan">
        <h2>{title}</h2>
        <p>
          The shaded range uses the 80th percentile of absolute forecast errors
          over four weeks. Actual values may fall outside it.
        </p>
        <Chart
          options={{
            tooltip: {
              ...tooltip,
              formatter: (params: { dataIndex: number }[]) => {
                const i = params[0].dataIndex
                const p = prediction[i - history.length]
                return (
                  label(dates[i]) +
                  " · " +
                  (p
                    ? forecastNumber(p[1]) +
                      " · range " +
                      forecastNumber(p[0]) +
                      " to " +
                      forecastNumber(p[2]) +
                      " " +
                      unit
                    : forecastNumber(history[i]))
                )
              },
            },
            grid: { ...grid, top: 40 },
            legend: { data: ["Recorded", "Forecast"], top: 6 },
            xAxis: {
              ...axis,
              type: "category",
              data: dates.map((d) => label(d)),
            },
            yAxis,
            series: [
              { type: "line", name: "Recorded", color: iris, data: history },
              ...lines.map(([name, values], i) => ({
                name,
                type: "line",
                stack: "fan",
                symbol: "none",
                lineStyle: { opacity: 0 },
                areaStyle: { color: i ? "#ffbf7055" : "transparent" },
                data: [...pad, ...values],
              })),
              {
                name: "Forecast",
                symbolSize: (_: unknown, p: { dataIndex: number }) =>
                  p.dataIndex === day + history.length ? 12 : 5,
                type: "line",
                lineStyle: { type: "dashed" },
                color: "#ffbf70",
                data: [
                  ...pad.slice(1),
                  history.at(-1),
                  ...prediction.map((p) => p[1]),
                ],
              },
            ],
          }}
        />
      </div>
      <div className="split">
        <div className="paper">
          <h2>Forecast error by model</h2>
          <p>
            These scores show how far each model missed the recorded value on
            average, in {unit}.
          </p>
          <div className="scores">
            <div>
              Weekday OLS<b>{model.ols}</b>
            </div>
            <div>
              Seasonal naïve<b>{model.naive}</b>
            </div>
            <div>
              Extra Trees<b>{model.trees}</b>
            </div>
          </div>
          <p>
            <ChartNoAxesCombined className="inline" /> We used {model.method}{" "}
            because it had the lowest average error.
          </p>
        </div>
        <div className="paper">
          <h2>Highest daily forecasts</h2>
          {prediction
            .map((p, i) => ({ day: dates[history.length + i], n: p[1] }))
            .sort((a, b) => b.n - a.n)
            .slice(0, 3)
            .map((p) => (
              <div key={p.day} className="row peak">
                {label(p.day, true)}
                <b>
                  {forecastNumber(p.n)} {unit}
                </b>
              </div>
            ))}
          <p>A change in routes or reporting can change these estimates.</p>
        </div>
      </div>
    </>
  )
}
