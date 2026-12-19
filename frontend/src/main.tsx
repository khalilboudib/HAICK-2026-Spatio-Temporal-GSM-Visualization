import { memo, useEffect, useMemo, useState, useCallback, useRef } from "react"
import { createRoot } from "react-dom/client"
import {
  Map as MapIcon,
  ChartNoAxesCombined,
  ChartColumn,
  Info,
  Download,
  ChevronRight,
  Circle,
  CircleDot,
  ArrowLeft,
  Activity,
  Timer,
  Locate,
  TriangleAlert,
  RadioTower,
  X,
  MapPin,
  Sun,
  Moon,
} from "lucide-react"
import {
  cellToLatLng,
  gridDisk,
  cellToBoundary,
  isValidCell,
  getResolution,
} from "h3-js"
import "@fontsource-variable/inter/index.css"
import "@fontsource-variable/manrope/index.css"
import "./style.css"
import { Atlas } from "./Atlas"
import { Forecast } from "./Forecast"
import { Patterns, Timeline } from "./Charts"
import {
  type Info as Overview,
  type Metric,
  type Cell,
  type Span,
  type Segment,
  format,
  band,
  noEvents,
  value,
  metrics,
  nearest,
  within,
  shift,
  label,
  useData,
} from "./data"
import {
  type Theme,
  palettes,
  themeMeta,
  readTheme,
  applyTheme,
} from "./theme"

function BrandMark() {
  return (
    <svg
      className="brandMark"
      viewBox="0 0 36 36"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="3.1"
      aria-hidden="true"
    >
      <path d="M3 24 18 32 33 24" stroke="var(--brand-1)" />
      <path d="m3 17 15 8 15-8" stroke="var(--brand-2)" />
      <path d="m3 10 15 8 15-8-15-8Z" stroke="var(--brand-3)" />
    </svg>
  )
}

const Neighborhood = memo(function Neighborhood({
  cell,
  values,
  max,
  theme,
}: {
  cell: string
  values: Map<string, number>
  max: number
  theme: Theme
}) {
  const [lat, lon] = cellToLatLng(cell)
  const scale = Math.cos((lat * Math.PI) / 180)
  const polygons = gridDisk(cell, 1).map((id) => ({
    id,
    points: cellToBoundary(id).map(([y, x]) => [(x - lon) * scale, lat - y]),
  }))
  const radius = Math.max(
    ...polygons.flatMap((p) => p.points.map(([x, y]) => Math.hypot(x, y))),
  )
  const colors = palettes[theme]
  const meta = themeMeta[theme]
  return (
    <svg className="neighborhood" viewBox="-50 -50 100 100" aria-hidden="true">
      {polygons.map(({ id, points }) => {
        const v = values.get(id)
        const fill =
          v === undefined
            ? meta.hexEmpty
            : v === 0
              ? meta.hexZero
              : (colors[band(v, max, colors)] ?? meta.hexZero)
        return (
          <polygon
            key={id}
            points={points
              .map((pair) => pair.map((x) => (47 * x) / radius).join(","))
              .join(" ")}
            fill={fill}
            stroke={meta.hexStroke}
            strokeWidth="2.5"
          />
        )
      })}
    </svg>
  )
})

function Summary({
  info,
  range,
  cells,
  select,
  metric,
  setMetric,
  loading,
  error,
  preview,
  patterns,
  theme,
}: {
  info: Overview
  range: Span
  cells: Cell[]
  select: (c: Cell) => void
  metric: Metric
  setMetric: (m: Metric) => void
  loading: boolean
  error?: string
  preview: (id?: string) => void
  patterns: boolean
  theme: Theme
}) {
  const days = info.days.filter((d) => within(d[0], range))
  const missing =
    1 + (Date.parse(range[1]) - Date.parse(range[0])) / 86400000 - days.length
  const hours = info.hours.filter((d) => within(d[0], range))
  const total = (m: Metric) =>
    hours.reduce((sum, d) => sum + value(Number(d[m + 1]), m), 0)
  const values = useMemo(
    () => new Map(cells.map((c) => [c[0], c[metric]])),
    [cells, metric],
  )
  const [limit, show] = useState(10)
  const ranked = cells.slice(0, limit).filter((c) => c[metric] > 0)
  return (
    <>
      <section className="summary">
        <div className="row">
          <h1>Fleet overview</h1>
          <span className="tag">
            <RadioTower aria-hidden="true" />
            GSM &lt; 30%
          </span>
        </div>
        <p>
          {label(range[0], true)}
          {range[0] !== range[1] && " to " + label(range[1], true)}
        </p>
        {missing > 0 && (
          <p className="gapNote">
            {missing} {missing === 1 ? "report is" : "reports are"} missing.
            Hours include events still running from earlier dates.
          </p>
        )}
        <div
          className="metricList"
          aria-live="polite"
          role="group"
          aria-label="Display metric"
        >
          {([1, 2, 3] as const).map((m, i) => {
            const Icon = [Activity, Timer, Locate][i]
            return (
              <button
                key={m}
                aria-pressed={metric === m}
                onClick={() => setMetric(m)}
              >
                <Icon aria-hidden="true" />
                {metrics[m]}
                <strong>{format(total(m))}</strong>
                {metric === m ? (
                  <CircleDot aria-hidden="true" />
                ) : (
                  <Circle aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>
      </section>
      {!patterns && (
        <section className="tops">
          <div className="row">
            <h2>Hotspots</h2>
            {!loading && !error && <span>{format(cells.length)} zones</span>}
          </div>
          <div className="row headings">
            <span>Rank &amp; nearest town</span>
            <span>{metrics[metric]}</span>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : loading ? (
            <p>Loading hotspots…</p>
          ) : !cells.length ? (
            <p>{noEvents}</p>
          ) : !ranked.length ? (
            <p>No {metrics[metric].toLowerCase()} on these dates.</p>
          ) : (
            ranked.map((c, i) => (
              <button
                className="hotspot"
                key={c[0]}
                onClick={() => select(c)}
                onMouseEnter={() => preview(c[0])}
                onMouseLeave={() => preview()}
                onFocus={() => preview(c[0])}
                onBlur={() => preview()}
                title={c[0] + ", centre zone and six neighbours"}
              >
                <span className="rank">{i + 1}</span>
                <Neighborhood
                  cell={c[0]}
                  values={values}
                  max={cells[0][metric]}
                  theme={theme}
                />
                <span className="place">{nearest(c[0])}</span>
                <strong>{format(value(c[metric], metric))}</strong>
                <ChevronRight aria-hidden="true" />
              </button>
            ))
          )}
          {cells[limit]?.[metric] > 0 && (
            <button className="back more" onClick={() => show(limit + 10)}>
              Show 10 more
            </button>
          )}
        </section>
      )}
    </>
  )
}

function Inspector({
  id,
  message,
  cell,
  params,
  close,
  segment,
  set,
}: {
  id: string
  message?: string
  cell?: Cell
  params: string
  close: () => void
  segment?: Segment
  set: (s?: Segment) => void
}) {
  const { data, error } = useData<Segment[]>(
    cell ? "/api/segments/" + id + "?" + params : "",
  )
  const [lat, lon] = cellToLatLng(id)
  return (
    <div className="inspect">
      <button className="back" onClick={close}>
        <ArrowLeft aria-hidden="true" /> Fleet overview
      </button>
      <h1>Near {nearest(id)}</h1>
      <div className="coords">
        <code>{id}</code>
        <span>
          {lat.toFixed(3)}, {lon.toFixed(3)}
        </span>
      </div>
      {!cell ? (
        <div className="emptyZone" role="status">
          {message || (
            <>
              <p>No records for this zone on the selected dates.</p>
              <p>{noEvents}</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="scores" aria-live="polite">
            <div>
              Event starts<b>{format(cell[1])}</b>
            </div>
            <div>
              Logged hours<b>{format(cell[2] / 3600)}</b>
            </div>
          </div>
          <p>
            This zone logged events on {cell[4]}{" "}
            {cell[4] === 1 ? "day" : "days"}.
            {cell[1] > 0
              ? ` GPS checks flagged ${format(cell[3])} events, ${format((cell[3] / cell[1]) * 100)}% of starts.`
              : " All events started before these dates."}
          </p>
          <h2>Longest events</h2>
          <p>
            Durations include time outside the selected dates. Select an event
            to see where it started and ended. Teal marks the start and orange
            marks the end. GPS jumps show only the start.
          </p>
          {!data
            ? error || "Loading events…"
            : data.map((s) => (
                <button
                  className={"interval " + (s === segment ? "chosen" : "")}
                  aria-expanded={s === segment}
                  key={s.file + s.line}
                  onClick={() => set(segment === s ? undefined : s)}
                >
                  <div className="row">
                    <b>
                      {label(s.t0.slice(0, 10), true)} at {s.t0.slice(11)}
                    </b>
                    <strong>{format(s.seconds / 60)} min</strong>
                  </div>
                  <span>
                    {s.jump
                      ? "GPS flag. Implied speed exceeds 200 km/h."
                      : s.fallback
                        ? "Only the end location is usable."
                        : s.bad_end
                          ? "Only the start location is usable."
                          : format(s.km!) + " km between locations"}
                  </span>
                  {s === segment && (
                    <dl className="detailsGrid">
                      <dt>Start</dt>
                      <dd>{s.t0.replace("T", " ")}</dd>
                      <dt>End</dt>
                      <dd>{s.t1.replace("T", " ")}</dd>
                      {s.kph != null && (
                        <>
                          <dt>Speed</dt>
                          <dd>{format(s.kph)} km/h</dd>
                        </>
                      )}
                      {s.x0 != null && s.y0 != null && (
                        <>
                          <dt>Start GPS</dt>
                          <dd>
                            {s.y0}°, {s.x0}°
                          </dd>
                        </>
                      )}
                      {s.x1 != null && s.y1 != null && (
                        <>
                          <dt>End GPS</dt>
                          <dd>
                            {s.y1}°, {s.x1}°
                          </dd>
                        </>
                      )}
                      <dt>Source</dt>
                      <dd>
                        {s.file}, row {s.line}
                      </dd>
                    </dl>
                  )}
                </button>
              ))}
        </>
      )}
    </div>
  )
}

function Notes({ info }: { info: Overview }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const a = info.audit
  return (
    <>
      <button
        className="notes"
        aria-label="Data notes"
        title="Data notes"
        onClick={() => dialog.current?.showModal()}
      >
        <Info aria-hidden="true" />
        <span>Data notes</span>
      </button>
      <dialog ref={dialog} aria-labelledby="notes-title">
        <div className="row">
          <h2 id="notes-title">What the fleet recorded</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" />
          </button>
        </div>
        <h3>
          <RadioTower aria-hidden="true" />
          Why the map has gaps
        </h3>
        <p>
          Trackers log an event when GSM signal drops below 30%. A blank zone
          may have had stronger signal or no fleet traffic. Without vehicle IDs
          or total travel time, we cannot estimate coverage.
        </p>
        <h3>
          <Timer aria-hidden="true" />
          How we count events and hours
        </h3>
        <p>
          The fleet logged {format(a.raw)} records over {info.days.length}{" "}
          reporting days. We excluded {format(a.raw - a.accepted)} records with
          missing times, reversed times or zero duration.
        </p>
        <p>
          We count each event once when it starts. Logged hours include the time
          each event overlaps the selected dates. A blank day on the timeline
          means the report is missing. Times match the source files.
        </p>
        <h3>
          <MapPin aria-hidden="true" />
          How we place events
        </h3>
        <p>
          We mapped {format(a.mapped)} events and could not locate{" "}
          {format(a.unlocated)}. We used the end location for{" "}
          {format(a.fallback)} events with no usable start location. GPS checks
          flag missing locations, points outside the study area and implied
          speeds above 200 km/h.
        </p>
        <p>
          Each zone is an H3 hexagon. Town names help you locate it. The map
          uses a logarithmic colour scale. The highest value in your selection
          sets the top of that scale. Zooming leaves fleet totals and rankings
          unchanged. Each small map in the ranking shows the zone in the centre
          and the six zones around it.
        </p>
      </dialog>
    </>
  )
}

function Dashboard({
  info,
  theme,
  toggleTheme,
}: {
  info: Overview
  theme: Theme
  toggleTheme: () => void
}) {
  const first = info.days[0][0],
    last = info.days.at(-1)![0]
  function readLocation() {
    const q = new URLSearchParams(location.search)
    const d = (s: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      s >= first &&
      s <= last &&
      Number.isFinite(Date.parse(s)) &&
      shift(s, 0) === s
    const start = q.get("start") || "",
      end = q.get("end") || ""
    const res = [5, 6, 7, 8].find((v) => String(v) === q.get("res")) || 5
    const zone = q.get("zone") || ""
    return {
      tab:
        q.get("view") === "forecast" ? 2 : q.get("view") === "patterns" ? 1 : 0,
      metric:
        q.get("metric") === "hours" ? 2 : q.get("metric") === "flags" ? 3 : 1,
      res,
      range: (d(start) && d(end) && start <= end
        ? [start, end]
        : [shift(last, -29), last]) as Span,
      zone: isValidCell(zone) && getResolution(zone) === res ? zone : undefined,
      forecast: {
        target: q.get("target") || "hours",
        day: Number(q.get("day")) || 0,
        region: q.get("region") || "",
      },
    }
  }
  const [initial] = useState(readLocation)
  const [forecast, setForecast] = useState(initial.forecast)
  const [tab, view] = useState(initial.tab)
  const [metric, metricSet] = useState<Metric>(initial.metric as Metric)
  const [res, level] = useState(initial.res)
  const [range, span] = useState<Span>(initial.range)
  const [selectedId, pick] = useState(initial.zone)
  const [segment, set] = useState<Segment>()
  const [preview, highlight] = useState<string>()
  const [expanded, expand] = useState(false)
  const select = useCallback((c?: Cell) => {
    highlight(undefined)
    pick(c?.[0])
    set(undefined)
    if (c) expand(false)
  }, [])
  const setMetric = (m: Metric) => {
    metricSet(m)
    highlight(undefined)
    set(undefined)
  }
  const url = (i: number) => {
    const q = new URLSearchParams({
      view: ["explorer", "patterns", "forecast"][i],
      start: range[0],
      end: range[1],
      metric: ["", "starts", "hours", "flags"][metric],
      res: String(res),
    })
    if (selectedId) q.set("zone", selectedId)
    if (i === 2) {
      q.set("target", forecast.target)
      q.set("day", String(forecast.day))
      if (forecast.region) q.set("region", forecast.region)
    }
    return "?" + q
  }
  useEffect(() => {
    history.replaceState(null, "", url(tab))
  }, [tab, range, metric, res, selectedId, forecast])
  useEffect(() => {
    function restore() {
      const state = readLocation()
      view(state.tab)
      setForecast(state.forecast)
      span(state.range)
      metricSet(state.metric as Metric)
      level(state.res)
      select()
      pick(state.zone)
      expand(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") expand(false)
    }
    window.addEventListener("popstate", restore)
    window.addEventListener("keydown", escape)
    return () => {
      window.removeEventListener("popstate", restore)
      window.removeEventListener("keydown", escape)
    }
  }, [select])
  function navigate(i: number) {
    if (i !== tab) history.pushState(null, "", url(i))
    view(i)
    expand(false)
    highlight(undefined)
    window.scrollTo(0, 0)
  }
  const params = new URLSearchParams({
    start: range[0],
    end: range[1],
  }).toString()
  const { data, error } = useData<Cell[]>(
    "/api/cells?" + params + "&res=" + res,
  )
  const cells = useMemo(
    () =>
      data
        ?.slice()
        .sort((a, b) => b[metric] - a[metric] || a[0].localeCompare(b[0])) ||
      [],
    [data, metric],
  )
  const selected = selectedId
    ? cells.find((c) => c[0] === selectedId)
    : undefined
  useEffect(() => {
    if (selectedId && tab === 0) {
      document
        .querySelector<HTMLButtonElement>(".inspect .back")
        ?.focus({ preventScroll: true })
      if (window.matchMedia("(max-width:840px)").matches)
        document.querySelector(".atlas")?.scrollIntoView()
    }
  }, [selectedId, tab])
  const change = (s: Span) => {
    span(s)
    highlight(undefined)
    set(undefined)
  }
  function download() {
    const csv = [
      "h3,starts,overlap_seconds,gps_flags,active_days",
      ...cells.map((c) => c.join(",")),
    ].join("\n")
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
    a.download = "gsm-h3-" + res + "-" + range.join("-") + ".csv"
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const linked = { info, range, change, metric, theme }
  const themeLabel =
    theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
  return (
    <main className={expanded ? "expanded" : ""}>
      <a className="skip" href="#analysis">
        Skip to analysis
      </a>
      <nav aria-label="Main">
        <div className="brand" translate="no">
          <BrandMark />
          Signal Atlas
        </div>
        <div className="tabs">
          {["Explorer", "Patterns", "Forecast"].map((v, i) => {
            const Icon = [MapIcon, ChartColumn, ChartNoAxesCombined][i]
            return (
              <a
                key={v}
                href={url(i)}
                aria-current={tab === i ? "page" : undefined}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault()
                    navigate(i)
                  }
                }}
              >
                <Icon aria-hidden="true" />
                {v}
              </a>
            )
          })}
        </div>
        <div className="actions">
          <button
            className="themeToggle"
            aria-label={themeLabel}
            title={themeLabel}
            onClick={toggleTheme}
          >
            {theme === "dark" ? (
              <Sun aria-hidden="true" />
            ) : (
              <Moon aria-hidden="true" />
            )}
            <span>{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
          <Notes info={info} />
          {tab !== 2 ? (
            <button
              className="export"
              title="Export all zones for these dates"
              aria-label="Export CSV"
              disabled={!cells.length}
              onClick={download}
            >
              <Download aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          ) : (
            <div id="weekly-export" />
          )}
        </div>
      </nav>
      {tab === 2 ? (
        <Forecast
          filters={forecast}
          update={setForecast}
          theme={theme}
          inspect={(id, window, m) => {
            change(window)
            metricSet(m)
            level(5)
            pick(id || undefined)
            navigate(0)
          }}
        />
      ) : (
        <div
          className={
            "workspace " +
            (tab === 1 ? "patterns" : selectedId ? "inspecting" : "explorer")
          }
        >
          <aside key={tab === 0 && selectedId ? selectedId : "all"}>
            {tab === 0 && selectedId ? (
              <Inspector
                id={selectedId}
                message={error || (!data ? "Loading zone…" : undefined)}
                cell={selected}
                params={params}
                close={() => select()}
                segment={segment}
                set={set}
              />
            ) : (
              <>
                <Summary
                  {...{ info, range, cells, select, metric, setMetric, theme }}
                  patterns={tab === 1}
                  error={error}
                  preview={highlight}
                  loading={!data && !error}
                />
                {tab === 1 && error && <p role="alert">{error}</p>}
                {tab === 1 && (
                  <section className="anomalies">
                    <h2>Unusual days</h2>
                    <p>
                      Isolation Forest ranks all reports by volume, duration,
                      GPS flags and weekday. Higher scores mean more unusual
                      activity.
                    </p>
                    <div className="row headings">
                      <span>Report date</span>
                      <span>Score</span>
                    </div>
                    {info.days
                      .filter((d) => d[4])
                      .sort((a, b) => b[5] - a[5])
                      .map((d) => (
                        <button
                          key={d[0]}
                          aria-pressed={range[0] === d[0] && range[1] === d[0]}
                          onClick={() => change([d[0], d[0]])}
                        >
                          {label(d[0], true)}
                          <span>
                            {format(value(d[metric], metric))}{" "}
                            {metrics[metric].toLowerCase()}
                          </span>
                          <strong>{d[5].toFixed(3)}</strong>
                          <ChevronRight aria-hidden="true" />
                        </button>
                      ))}
                  </section>
                )}
              </>
            )}
          </aside>
          <div className="stage" id="analysis" tabIndex={-1}>
            {tab === 1 ? (
              <Patterns {...linked} />
            ) : (
              <Atlas
                {...{
                  cells,
                  metric,
                  res,
                  selectedId,
                  error,
                  select,
                  segment,
                  preview,
                  setMetric,
                  expanded,
                  expand,
                  theme,
                }}
                loading={!data && !error}
                setRes={(r) => {
                  level(r)
                  select()
                }}
              />
            )}
            <Timeline {...linked} inspecting={tab === 0 && !!selectedId} />
          </div>
        </div>
      )}
    </main>
  )
}

function App() {
  const [theme, setTheme] = useState<Theme>(readTheme)
  useEffect(() => {
    applyTheme(theme)
  }, [theme])
  const toggleTheme = useCallback(
    () => setTheme((t) => (t === "dark" ? "light" : "dark")),
    [],
  )
  const { data, error } = useData<Overview>("/api/overview")
  if (!data)
    return (
      <div className="splash" role="status">
        {error ? (
          <TriangleAlert aria-hidden="true" />
        ) : (
          <Activity aria-hidden="true" />
        )}
        {error || "Loading Signal Atlas…"}
      </div>
    )
  return <Dashboard info={data} theme={theme} toggleTheme={toggleTheme} />
}

createRoot(document.getElementById("root")!).render(<App />)
