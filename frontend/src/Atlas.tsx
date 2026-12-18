import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import { setWorkerUrl } from "maplibre-gl"
import { useEffect, useRef, useState } from "react"
import { Map as LibreMap, type StyleSpecification } from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"
import { MapboxOverlay } from "@deck.gl/mapbox"
import { H3HexagonLayer } from "@deck.gl/geo-layers"
import { TextLayer, PathLayer, ScatterplotLayer } from "@deck.gl/layers"
import type { Color } from "@deck.gl/core"
import { cellToLatLng } from "h3-js"
import {
  Plus,
  Minus,
  LocateFixed,
  Box,
  Layers,
  ChevronDown,
  Hexagon,
  Info,
  Globe2,
} from "lucide-react"
import { land, places } from "./geography.json"
import {
  type Cell,
  type Metric,
  type Segment,
  format,
  value,
  metrics,
  nearest,
  palette,
  compact,
} from "./data"

setWorkerUrl(workerUrl)
const colors = palette.map(
  (hex) =>
    hex
      .slice(1)
      .match(/../g)!
      .map((v) => parseInt(v, 16)) as unknown as Color,
)
const home: [number, number, number, number] = [-2.8, 31, 9.4, 38.3]
type City = { name: string; position: [number, number]; major: boolean }
function labels(map: LibreMap) {
  const shown: City[] = [],
    screen: number[][] = []
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  for (const [name, x, y, p] of places) {
    const position: [number, number] = [+x, +y]
    const point = map.project(position)
    if (point.x < 42 || point.y < 25 || point.x > w - 42 || point.y > h - 18)
      continue
    if (
      (point.x < 340 && point.y < 95) ||
      (point.x > w - 102 && point.y < 270) ||
      (point.x < 380 && point.y > h - 95)
    )
      continue
    if (
      screen.some(
        ([a, b]) => Math.abs(a - point.x) < 115 && Math.abs(b - point.y) < 62,
      )
    )
      continue
    screen.push([point.x, point.y])
    shown.push({ name: String(name), position, major: +p >= 250000 })
  }
  return shown
}

async function roads(map: LibreMap, signal: AbortSignal) {
  // Keep the local coastline and labels visible if the vector server is unavailable.
  try {
    const style: StyleSpecification = await fetch(
      "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
      { signal },
    ).then((r) => r.json())
    if (signal.aborted) return
    for (const [key, source] of Object.entries(style.sources))
      map.addSource(key, source)
    for (const l of style.layers) {
      if (
        l.type === "line" &&
        /^(boundary_state|road_.*fill|boundary_county|waterway)/.test(l.id)
      ) {
        map.addLayer({
          ...l,
          paint: {
            ...l.paint,
            "line-color": l.id.startsWith("boundary") ? "#52617a" : "#394962",
            "line-opacity": 0.65,
          },
        })
      }
    }
  } catch {
    /* Local geography stays available. */
  }
}
export function Atlas({
  cells,
  metric,
  setMetric,
  res,
  setRes,
  selected,
  select,
  segment,
  loading,
}: {
  cells: Cell[]
  metric: Metric
  setMetric: (v: Metric) => void
  res: number
  setRes: (v: number) => void
  selected?: Cell
  select: (c?: Cell) => void
  segment?: Segment
  loading: boolean
}) {
  const container = useRef<HTMLDivElement>(null),
    ref = useRef<LibreMap | null>(null)
  const [overlay, setOverlay] = useState<MapboxOverlay>()
  const [cities, setCities] = useState<City[]>([])
  const [pitch, setPitch] = useState(false)
  const [failed, setFailed] = useState(false)
  const max = cells[0]?.[metric] || 1
  const [hover, setHover] = useState<{ x: number; y: number; c: Cell }>()
  useEffect(() => {
    const controller = new AbortController()
    let map: LibreMap
    try {
      map = new LibreMap({
        container: container.current!,
        bounds: home,
        fitBoundsOptions: { padding: 15 },
        minZoom: 3,
        maxZoom: 16,
        attributionControl: false,
        style: {
          version: 8,
          sources: {
            land: { type: "geojson", data: land as GeoJSON.FeatureCollection },
          },
          layers: [
            {
              id: "sea",
              type: "background",
              paint: { "background-color": "#091522" },
            },
            {
              id: "land",
              type: "fill",
              source: "land",
              paint: { "fill-color": "#1d2d43" },
            },
            {
              id: "borders",
              type: "line",
              source: "land",
              paint: { "line-color": "#51637a", "line-width": 1.15 },
            },
          ],
        },
      })
    } catch {
      setFailed(true)
      return
    }
    ref.current = map
    const deck = new MapboxOverlay({
      interleaved: false,
      useDevicePixels: Math.min(devicePixelRatio, 2),
    })
    map.addControl(deck)
    setOverlay(deck)
    const refresh = () => setCities(labels(map))
    map.on("moveend", refresh)
    map.on("load", () => {
      refresh()
      void roads(map, controller.signal)
    })
    const resize = new ResizeObserver(() => map.resize())
    resize.observe(container.current!)
    return () => {
      controller.abort()
      resize.disconnect()
      map.remove()
    }
  }, [])
  useEffect(() => {
    const map = ref.current
    if (!map || !selected) return
    const [y, x] = cellToLatLng(selected[0])
    map.easeTo({
      center: [x, y],
      zoom: Math.max(map.getZoom(), res + 3.2),
      duration: 550,
    })
  }, [selected, res])
  useEffect(() => {
    const map = ref.current
    if (!map || !segment) return
    if (segment.fallback || segment.bad_end || segment.jump) {
      map.easeTo({
        center: segment.fallback
          ? [segment.x1!, segment.y1!]
          : [segment.x0!, segment.y0!],
        zoom: res + 4,
        duration: 450,
      })
      return
    }
    const { x0, y0, x1, y1 } = segment
    map.fitBounds(
      [
        [Math.min(x0!, x1!), Math.min(y0!, y1!)],
        [Math.max(x0!, x1!), Math.max(y0!, y1!)],
      ],
      { padding: 85, maxZoom: 14, duration: 500 },
    )
  }, [segment, res])
  useEffect(() => {
    setHover(undefined)
    const strength = (c: Cell) => Math.log1p(c[metric]) / Math.log1p(max)
    const points: [number, number][] = []
    if (segment) {
      if (!segment.fallback) points.push([segment.x0!, segment.y0!])
      if (!segment.bad_end && !segment.jump)
        points.push([segment.x1!, segment.y1!])
    }
    overlay?.setProps({
      layers: [
        new H3HexagonLayer<Cell>({
          id: "events",
          data: cells,
          getHexagon: (c) => c[0],
          coverage: 0.87,
          getFillColor: (c) =>
            c[0] === selected?.[0]
              ? [255, 255, 255]
              : c[metric] === 0
                ? [100, 118, 142]
                : colors[Math.min(5, Math.floor(strength(c) * 6))],
          getElevation: (c) => (strength(c) * 35000) / Math.pow(2, res - 5),
          extruded: pitch,
          opacity: segment ? 0.45 : 0.96,
          pickable: true,
          autoHighlight: true,
          highlightColor: [255, 255, 255, 120],
          onClick: ({ object }) => {
            if (object) select(object)
          },
          onHover: ({ object, x, y }) =>
            setHover(object ? { x, y, c: object } : undefined),
          updateTriggers: {
            getFillColor: [metric, max, selected?.[0]],
            getElevation: [metric, max, res],
          },
        }),
        new TextLayer<City>({
          id: "cities",
          characterSet: "auto",
          data: cities,
          getPosition: (d) => d.position,
          getText: (d) => d.name,
          getColor: [239, 245, 255],
          getSize: (d) => (d.major ? 15 : 13),
          background: true,
          getBackgroundColor: [10, 21, 34, 165],
          backgroundPadding: [4, 2],
          getPixelOffset: [0, -14],
          fontFamily: "Arial",
          fontWeight: 600,
          fontSettings: { sdf: true },
          outlineWidth: 4,
          outlineColor: [10, 21, 34, 250],
        }),
        new PathLayer({
          id: "segment",
          data: points.length === 2 ? [points] : [],
          getPath: (d) => d,
          getColor: [255, 255, 255],
          getWidth: 3,
          widthUnits: "pixels",
        }),
        new ScatterplotLayer({
          id: "ends",
          data: points,
          getPosition: (d) => d,
          getFillColor: (_, i) =>
            i.index || segment?.fallback ? [255, 120, 64] : [40, 224, 198],
          radiusUnits: "pixels",
          getRadius: 6,
        }),
      ],
    })
  }, [
    overlay,
    cells,
    metric,
    max,
    pitch,
    res,
    selected,
    segment,
    cities,
    select,
  ])
  function reset(all = false) {
    setPitch(false)
    select()
    ref.current?.fitBounds(all ? [-9, 18, 13, 38] : home, {
      padding: 15,
      pitch: 0,
      bearing: 0,
    })
  }
  return (
    <section className="atlas" aria-label="Map of logged events">
      <div className="absolute inset-0" ref={container} />
      <div className="mapFilters flex">
        <label>
          <Layers />
          <select
            aria-label="Map metric"
            value={metric}
            onChange={(e) => setMetric(+e.target.value as Metric)}
          >
            {metrics.slice(1).map((v, i) => (
              <option key={v} value={i + 1}>
                {v}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label>
          <Hexagon />
          <select
            aria-label="H3 resolution"
            value={res}
            onChange={(e) => setRes(+e.target.value)}
          >
            {[5, 6, 7, 8].map((v) => (
              <option key={v} value={v}>
                H3 level {v}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      </div>
      <div className="mapTools">
        <button title="Zoom in" onClick={() => ref.current?.zoomIn()}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => ref.current?.zoomOut()}>
          <Minus />
        </button>
        <button title="Reset view" onClick={() => reset()}>
          <LocateFixed />
        </button>
        <button title="Show full region" onClick={() => reset(true)}>
          <Globe2 />
        </button>
        <button
          title="Toggle 3D"
          className={pitch ? "active" : ""}
          onClick={() => {
            ref.current?.easeTo({ pitch: pitch ? 0 : 48 })
            setPitch(!pitch)
          }}
        >
          <Box />
        </button>
      </div>
      {(failed || loading || !cells.length) && (
        <div className="notice">
          {failed
            ? "Enable WebGL 2 to view the map"
            : loading
              ? "Loading zones…"
              : "No Logged Events (Unobserved or ≥30% Signal)"}
        </div>
      )}
      {hover && (
        <div
          className="tip"
          style={{
            left: Math.max(
              4,
              Math.min(hover.x + 12, container.current!.clientWidth - 204),
            ),
            top: Math.max(4, hover.y - 112),
          }}
        >
          <b>Near {nearest(hover.c[0])}</b>
          <br />
          {format(hover.c[1])} starts · {format(hover.c[2] / 3600)} h<br />
          {format(hover.c[3])} GPS flags
          <br />
          Select to see events
        </div>
      )}
      <div className="mapKey">
        <div className="flex items-center gap-3">
          <strong>{metrics[metric]}</strong> {metric === 2 ? "1s" : "1"}
          <div className="swatches">
            {palette.map((p) => (
              <i key={p} style={{ background: p }} />
            ))}
          </div>
          {compact(value(cells[0]?.[metric] ?? 0, metric))}
          <span>Log scale</span>
        </div>
        {cells.some((c) => c[metric] === 0) && (
          <div className="bias">
            Grey zones have events but no {metrics[metric].toLowerCase()}.
          </div>
        )}
        <div className="bias">
          <Info />
          No Logged Events (Unobserved or ≥30% Signal)
        </div>
      </div>
      <div className="credit">
        Natural Earth · <a href="https://www.geonames.org/">GeoNames</a> · ©{" "}
        <a href="https://www.openstreetmap.org/copyright">OSM</a> · ©{" "}
        <a href="https://carto.com/">CARTO</a>
      </div>
    </section>
  )
}
