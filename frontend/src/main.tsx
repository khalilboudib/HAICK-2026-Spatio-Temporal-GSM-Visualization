import { useMemo, useState, useCallback, useRef } from "react"
import { createRoot } from "react-dom/client"
import {
  Map as MapIcon,
  ChartNoAxesCombined,
  ChartColumn,
  Info,
  Download,
  ChevronRight,
  ArrowLeft,
  Activity,
  Timer,
  Locate,
  TriangleAlert,
  RadioTower,
  X,
  MapPin,
} from "lucide-react"
import { cellToLatLng } from "h3-js"
import "@fontsource-variable/inter/index.css"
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
  value,
  metrics,
  nearest,
  within,
  shift,
  label,
  useData,
} from "./data"

function Spark({ values, id }: { values: number[]; id: number }) {
  const max = Math.max(1, ...values)
  const points = values
    .map((n, i) =>
      [(i * 102) / Math.max(1, values.length - 1), 32 - (30 * n) / max].join(
        ",",
      ),
    )
    .join(" ")
  return (
    <svg className="spark" viewBox="0 0 102 36" aria-hidden="true">
      <defs>
        <linearGradient id={"g" + id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={"0,36 " + points + " 102,36"}
        fill={"url(#g" + id + ")"}
      />
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}
function Summary({
  info,
  range,
  cells,
  select,
  metric,
  loading,
}: {
  info: Overview
  range: Span
  cells: Cell[]
  select: (c: Cell) => void
  metric: Metric
  loading: boolean
}) {
  const days = info.days.filter((d) => within(d[0], range))
  const hours = info.hours.filter((d) => within(d[0], range))
  const missing =
    1 + (Date.parse(range[1]) - Date.parse(range[0])) / 86400000 - days.length
  const total = (m: Metric) =>
    hours.reduce((sum, d) => sum + value(Number(d[m + 1]), m), 0)
  const group =
    days.length === 1
      ? hours.map((d) => d.slice(2) as number[])
      : days.map((d) => d.slice(1, 4) as number[])
  return (
    <>
      <div className="summary">
        <div className="row">
          <h2>Fleet overview</h2>
          <span className="tag">
            <i />
            GSM &lt; 30%
          </span>
        </div>
        {missing > 0 && (
          <p className="gapNote">
            Reports are missing for {missing} {missing === 1 ? "day" : "days"}.
            Events that began earlier still count toward logged hours.
          </p>
        )}
        {([1, 2, 3] as const).map((m, i) => {
          const Icon = [Activity, Timer, Locate][i]
          return (
            <div className={"stat m" + m} key={m}>
              <div className="symbol">
                <Icon />
              </div>
              <div>
                <p>{metrics[m]}</p>
                <b>{format(total(m))}</b>
              </div>
              <Spark values={group.map((d) => d[i])} id={m} />
            </div>
          )
        })}
      </div>
      <div className="tops">
        <div className="row">
          <h2>Hotspots</h2>
          <span>{metrics[metric]}</span>
        </div>
        {loading ? (
          <p>Loading hotspots…</p>
        ) : cells.length === 0 ? (
          <p>No Logged Events (Unobserved or ≥30% Signal)</p>
        ) : cells[0][metric] === 0 ? (
          <p>No {metrics[metric].toLowerCase()} on these dates.</p>
        ) : (
          cells
            .slice(0, 10)
            .filter((c) => c[metric] > 0)
            .map((c, i) => (
              <button
                className="hotspot"
                key={c[0]}
                onClick={() => select(c)}
                title={c[0]}
              >
                <span className="rank">{String(i + 1).padStart(2, "0")}</span>
                <div className="grow">
                  <div className="row">
                    <b>{nearest(c[0])}</b>
                    <strong>{format(value(c[metric], metric))}</strong>
                  </div>
                  <div className="bar">
                    <div
                      style={{
                        width: (c[metric] / cells[0][metric]) * 100 + "%",
                      }}
                    />
                  </div>
                </div>
                <ChevronRight />
              </button>
            ))
        )}
      </div>
    </>
  )
}
function Inspector({
  cell,
  params,
  close,
  segment,
  set,
}: {
  cell: Cell
  params: string
  close: () => void
  segment?: Segment
  set: (s?: Segment) => void
}) {
  const { data, error } = useData<Segment[]>(
    "/api/segments/" + cell[0] + "?" + params,
  )
  const [lat, lon] = cellToLatLng(cell[0])
  return (
    <div className="inspect">
      <button className="back" onClick={close}>
        <ArrowLeft /> Fleet overview
      </button>
      <h2>Near {nearest(cell[0])}</h2>
      <code>
        {cell[0]} · {lat.toFixed(3)}, {lon.toFixed(3)}
      </code>
      <div className="scores">
        <div>
          Event starts<b>{format(cell[1])}</b>
        </div>
        <div>
          Logged hours<b>{format(cell[2] / 3600)}</b>
        </div>
      </div>
      <p>
        This zone logged events on {cell[4]} {cell[4] === 1 ? "day" : "days"}.
        {cell[1] > 0
          ? ` GPS checks flagged ${format(cell[3])} events, ${format((cell[3] / cell[1]) * 100)}% of starts.`
          : " All events started before these dates."}
      </p>
      <h3>Longest events</h3>
      <p>
        Durations include time outside the selected dates. Select an event to
        see where it started and ended. Teal marks the start and orange marks
        the end.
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
                  {label(s.t0.slice(0, 10), true)} · {s.t0.slice(11)}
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
                <div className="details">
                  From {s.t0.replace("T", " ")}
                  <br />
                  To {s.t1.replace("T", " ")}
                  <br />
                  {s.kph != null && (
                    <>
                      Straight-line speed · {format(s.kph)} km/h
                      <br />
                    </>
                  )}
                  Coordinates show latitude first. <br />
                  {s.x0 != null && s.y0 != null && (
                    <>
                      Start · {s.y0}°, {s.x0}°
                      <br />
                    </>
                  )}
                  {s.x1 != null && s.y1 != null && (
                    <>
                      End · {s.y1}°, {s.x1}°
                      <br />
                    </>
                  )}
                  {s.file} · row {s.line}
                </div>
              )}
            </button>
          ))}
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
        title="Data notes"
        onClick={() => dialog.current?.showModal()}
      >
        <Info />
        <span>Data notes</span>
      </button>
      <dialog ref={dialog} aria-labelledby="notes-title">
        <div className="row">
          <h2 id="notes-title">What the fleet recorded</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <h3>
          <RadioTower />
          Why the map has gaps
        </h3>
        <p>
          Trackers log an event when GSM signal drops below 30%. A blank zone
          may have had stronger signal or no fleet traffic. Without vehicle IDs
          or total travel time, we cannot estimate coverage.
        </p>
        <h3>
          <Timer />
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
          <MapPin />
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
          unchanged.
        </p>
      </dialog>
    </>
  )
}
function Dashboard({ info }: { info: Overview }) {
  const [tab, view] = useState(0)
  const [metric, metricSet] = useState<Metric>(1)
  const [res, level] = useState(5)
  const last = info.days.at(-1)![0]
  const [range, span] = useState<Span>([shift(last, -29), last])
  const [selectedId, pick] = useState<string>(),
    [segment, set] = useState<Segment>()
  const select = useCallback((c?: Cell) => {
    pick(c?.[0])
    set(undefined)
  }, [])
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
  const selected = cells.find((c) => c[0] === selectedId)
  const change = (s: Span) => {
    span(s)
    select()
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
  const linked = { info, range, change, metric }
  return (
    <main className={tab === 0 ? "explore" : ""}>
      <nav>
        <div className="brand">
          <div className="mark">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
          Signal Atlas
        </div>
        <div className="tabs">
          {["Explorer", "Patterns", "Forecast"].map((v, i) => {
            const Icon = [MapIcon, ChartColumn, ChartNoAxesCombined][i]
            return (
              <button
                key={v}
                onClick={() => view(i)}
                aria-current={tab === i ? "page" : undefined}
              >
                <Icon />
                {v}
              </button>
            )
          })}
        </div>
        <div className="actions">
          <Notes info={info} />
          {tab === 0 && (
            <button
              className="export"
              title="Export all zones for these dates"
              onClick={download}
              disabled={!cells.length}
            >
              <Download />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </nav>
      {tab === 0 ? (
        <div className="workspace">
          <Atlas
            {...{ cells, metric, res, selected, select, segment }}
            loading={!data && !error}
            setMetric={(v) => {
              metricSet(v)
              select()
            }}
            setRes={(r) => {
              level(r)
              select()
            }}
          />
          <aside key={selected?.[0] || "all"}>
            {error ? (
              <div className="summary">{error}</div>
            ) : selected ? (
              <Inspector
                cell={selected}
                params={params}
                close={() => select()}
                segment={segment}
                set={set}
              />
            ) : (
              <Summary
                {...{ info, range, cells, select, metric }}
                loading={!data}
              />
            )}
          </aside>
        </div>
      ) : tab === 1 ? (
        <Patterns {...linked} />
      ) : (
        <Forecast
          inspect={(id, window, m) => {
            change(window)
            metricSet(m)
            level(5)
            pick(id)
            view(0)
          }}
        />
      )}
      {tab !== 2 && <Timeline {...linked} />}
    </main>
  )
}
function App() {
  const { data, error } = useData<Overview>("/api/overview")
  if (!data)
    return (
      <div className="splash">
        {error ? <TriangleAlert /> : <Activity />}
        {error || "Loading Signal Atlas…"}
      </div>
    )
  return <Dashboard info={data} />
}
createRoot(document.getElementById("root")!).render(<App />)
