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
import { type Theme, themeMeta } from "./theme"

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

const grid = { left: 52, right: 20, top: 18, bottom: 34 }
const tooltip = {
  trigger: "axis",
  confine: true,
  valueFormatter: (v: number) => (v == null ? "No report" : format(v)),
}
type Event = { dataIndex: number; value: number[]; end: number; start: number }

function chartAxes(theme: Theme) {
  const c = themeMeta[theme].chart
  const axis = {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: c.muted, fontSize: 11 },
  }
  const yAxis = {
    ...axis,
    type: "value",
    axisLabel: { ...axis.axisLabel, formatter: compact },
    splitLine: { lineStyle: { color: c.split } },
  }
  return { c, axis, yAxis }
}

export function Chart({
  options,
  theme,
  onClick,
  onZoom,
}: {
  options: object
  theme: Theme
  onClick?: (v: Event) => void
  onZoom?: (v: Event) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const instance = useRef<echarts.ECharts | null>(null)
  const onClickRef = useRef(onClick)
  const onZoomRef = useRef(onZoom)
  onClickRef.current = onClick
  onZoomRef.current = onZoom

  useEffect(() => {
    const chart = echarts.init(el.current!)
    instance.current = chart
    chart.on("click", (e) => onClickRef.current?.(e as unknown as Event))
    chart.on("datazoom", (e) => onZoomRef.current?.(e as unknown as Event))
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(el.current!)
    return () => {
      resize.disconnect()
      chart.dispose()
      instance.current = null
    }
  }, [])

  useEffect(() => {
    const chart = instance.current
    if (!chart) return
    const c = themeMeta[theme].chart
    const opt = options as { legend?: object; tooltip?: object }
    chart.setOption(
      {
        animation: false,
        textStyle: { fontFamily: "Inter Variable, sans-serif", color: c.text },
        ...options,
        legend: opt.legend
          ? { textStyle: { color: c.muted }, ...opt.legend }
          : undefined,
        tooltip: opt.tooltip
          ? {
              backgroundColor: c.tooltipBg,
              textStyle: { color: c.tooltipText },
              borderColor: c.tooltipBorder,
              ...opt.tooltip,
            }
          : undefined,
      },
      true,
    )
  }, [options, theme])

  return <div className="chart" ref={el} />
}

type Linked = {
  info: Info
  range: Span
  change: (s: Span) => void
  metric: Metric
  theme: Theme
}

export function Timeline({
  info,
  range,
  change,
  metric,
  inspecting,
  theme,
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
    const { c, axis, yAxis } = chartAxes(theme)
    const vals = dates.map(({ day }) =>
      day
        ? {
            value: value(day[metric], metric),
            itemStyle: day[4] ? { color: c.barAlert } : undefined,
          }
        : null,
    )
    return {
      tooltip,
      grid: { ...grid, top: 10, bottom: 52 },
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
          height: 22,
          dataBackground: {
            lineStyle: { color: c.shadowLine },
            areaStyle: { color: c.shadowArea },
          },
          selectedDataBackground: {
            lineStyle: { color: c.accent },
            areaStyle: { color: c.accent },
          },
          bottom: 4,
          startValue: index(range[0]),
          endValue: index(range[1]),
          realtime: false,
          brushSelect: true,
          showDataShadow: true,
          fillerColor: c.accentSoft,
          borderColor: c.sliderBorder,
          handleStyle: { color: c.accent },
          showDetail: false,
          moveHandleSize: 3,
          moveHandleStyle: { color: c.accent },
        },
      ],
      series: [
        {
          name: metrics[metric],
          type: "bar",
          data: vals,
          barMaxWidth: 30,
          barWidth: "72%",
          itemStyle: { color: c.bar, borderRadius: [2, 2, 0, 0] },
        },
      ],
    }
  }, [dates, range, metric, theme])
  const prev = info.days.findLast((d) => d[0] < range[0])?.[0]
  const next = info.days.find((d) => d[0] > range[1])?.[0]
  return (
    <section className="timeline" aria-label="Event timeline">
      {inspecting && (
        <h2 className="timelineScope">
          Entire fleet, {metrics[metric].toLowerCase()} per day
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
            <ChevronLeft aria-hidden="true" />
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
            {playing ? (
              <Pause aria-hidden="true" />
            ) : (
              <Play aria-hidden="true" />
            )}
          </button>
          <button
            aria-label="Next reporting day"
            title="Next reporting day"
            disabled={!next}
            onClick={() => next && select([next, next])}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <div className="dates">
          <CalendarDays aria-hidden="true" />
          <label>
            {label(range[0], true)}
            <input
              type="date"
              name="start"
              autoComplete="off"
              aria-label="Start day"
              min={first}
              max={range[1]}
              value={range[0]}
              onChange={(e) => {
                const v = e.target.value
                if (v && e.target.validity.valid) select([v, range[1]])
              }}
            />
          </label>
          <span aria-hidden="true">to</span>
          <label>
            {label(range[1], true)}
            <input
              type="date"
              name="end"
              autoComplete="off"
              aria-label="End day"
              min={range[0]}
              max={last}
              value={range[1]}
              onChange={(e) => {
                const v = e.target.value
                if (v && e.target.validity.valid) select([range[0], v])
              }}
            />
          </label>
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
        theme={theme}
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
function Horizon({ delta, theme }: { delta: number[]; theme: Theme }) {
  const c = themeMeta[theme].chart
  const step = Math.max(...delta.map(Math.abs)) / 2 || 1
  const bands = [1, -1].flatMap((sign) =>
    [0, 1].map((i) => ({
      type: "line",
      symbol: "none",
      lineStyle: { opacity: 0 },
      areaStyle: {
        color: (sign === 1 ? c.horizonUp : c.horizonDown)[i],
        opacity: 1,
      },
      data: delta.map((v) => Math.max(0, Math.min(1, (sign * v) / step - i))),
    })),
  )
  return (
    <div className="horizon">
      <p>
        Hourly change, <b style={{ color: c.accent }}>increase</b> vs.{" "}
        <b style={{ color: c.barAlert }}>decrease</b>, {format(step)} per band
      </p>
      <Chart
        theme={theme}
        options={{
          grid: { ...grid, top: 5, bottom: 6 },
          tooltip: {
            trigger: "axis",
            confine: true,
            formatter: (e: Event[]) =>
              e[0].dataIndex + "h, " + format(delta[e[0].dataIndex]),
          },
          xAxis: {
            show: true,
            type: "category",
            data: delta.map((_, i) => i),
            axisLine: { lineStyle: { color: c.split } },
            axisTick: { show: false },
            axisLabel: { show: false },
          },
          yAxis: { show: false, type: "value", max: 1 },
          series: bands,
        }}
      />
    </div>
  )
}

export function Patterns({ info, range, change, metric, theme }: Linked) {
  const { c, axis, yAxis } = chartAxes(theme)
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
                  <ChevronLeft aria-hidden="true" />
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
                  <ChevronRight aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        )}
        <Chart
          theme={theme}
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
              inRange: { color: c.calendarRamp },
            },
            tooltip: {
              confine: true,
              formatter: (e: { value: [number, number, number, string] }) =>
                label(e.value[3], true) + ": " + format(e.value[2]),
            },
            series: [
              {
                type: "heatmap",
                data: days.map((v) => ({
                  value: v,
                  itemStyle: within(String(v[3]), range)
                    ? { borderColor: c.calendarSelectedBorder, borderWidth: 2 }
                    : undefined,
                })),
                itemStyle: { borderColor: c.calendarBorder, borderWidth: 2 },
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
          {count(range)} {count(range) === 1 ? "report" : "reports"} in selected
          dates, {count(prior)} {count(prior) === 1 ? "report" : "reports"} in
          previous period.
        </p>
        {count(range) !== count(prior) && (
          <p className="gapNote">
            Missing reports can explain a difference in totals.
          </p>
        )}
        <Chart
          theme={theme}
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
              color: i ? c.compareLine : c.accent,
              lineStyle: { type: i ? "dashed" : "solid", width: 2.5 },
              data: count(span) ? (i ? before : now) : [],
            })),
          }}
        />
        {count(range) > 0 && count(range) === count(prior) && (
          <Horizon theme={theme} delta={now.map((n, i) => n - before[i])} />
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
  theme,
}: {
  model: Model
  dates: string[]
  title: string
  unit: string
  day: number
  theme: Theme
}) {
  const { c, axis, yAxis } = chartAxes(theme)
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
          theme={theme}
          options={{
            tooltip: {
              ...tooltip,
              formatter: (params: { dataIndex: number }[]) => {
                const i = params[0].dataIndex
                const p = prediction[i - history.length]
                return (
                  label(dates[i]) +
                  ", " +
                  (p
                    ? forecastNumber(p[1]) +
                      " (range " +
                      forecastNumber(p[0]) +
                      " to " +
                      forecastNumber(p[2]) +
                      " " +
                      unit +
                      ")"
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
              { type: "line", name: "Recorded", color: c.accent, data: history },
              ...lines.map(([name, values], i) => ({
                name,
                type: "line",
                stack: "fan",
                symbol: "none",
                lineStyle: { opacity: 0 },
                areaStyle: { color: i ? c.fanBand : "transparent" },
                data: [...pad, ...values],
              })),
              {
                name: "Forecast",
                symbolSize: (_: unknown, p: { dataIndex: number }) =>
                  p.dataIndex === day + history.length ? 12 : 5,
                type: "line",
                lineStyle: { type: "dashed" },
                color: c.fanLine,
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
            <ChartNoAxesCombined className="inline" aria-hidden="true" /> We
            used {model.method} because it had the lowest average error.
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
