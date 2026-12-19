import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import { setWorkerUrl } from "maplibre-gl"
import { useEffect, useRef, useState } from "react"
import { Map as LibreMap, type StyleSpecification } from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"
import { MapboxOverlay } from "@deck.gl/mapbox"
import { H3HexagonLayer } from "@deck.gl/geo-layers"
import { TextLayer, PathLayer, ScatterplotLayer } from "@deck.gl/layers"
import { cellToLatLng } from "h3-js"
import {
  Plus,
  Minus,
  LocateFixed,
  Box,
  Search,
  Maximize,
  Minimize,
  MapPin,
  X,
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
  band,
  strength,
  noEvents,
  compact,
} from "./data"
import { type Theme, palettes, deckPalettes, themeMeta } from "./theme"

setWorkerUrl(workerUrl)

const home: [number, number, number, number] = [-2.45, 31.4, 9.15, 38.65]
type City = { name: string; position: [number, number]; major: boolean }

function inset(el: HTMLElement | null) {
  return el && el.clientWidth < 640
    ? { left: 14, right: 68, top: 48, bottom: 85 }
    : 15
}

function labels(map: LibreMap) {
  const shown: City[] = [],
    screen: number[][] = []
  const { clientWidth: w, clientHeight: h } = map.getContainer()
  for (const [name, x, y, p] of places) {
    const position: [number, number] = [+x, +y]
    const point = map.project(position)
    if (point.x < 42 || point.y < 25 || point.x > w - 42 || point.y > h - 24)
      continue
    if (
      (point.x < 420 && point.y < 82) ||
      (point.x > w - 98 && point.y < 315) ||
      (point.x < 405 && point.y > h - 90)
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

async function roads(
  map: LibreMap,
  signal: AbortSignal,
  themeRef: { current: Theme },
  added: string[],
) {
  // Keep the local coastline and labels visible if the vector server is unavailable.
  try {
    const style: StyleSpecification = await fetch(
      themeMeta[themeRef.current].map.cartoStyle,
      { signal },
    ).then((r) => r.json())
    if (signal.aborted) return
    const colors = themeMeta[themeRef.current].map
    for (const [key, source] of Object.entries(style.sources)) {
      if (!map.getSource(key)) map.addSource(key, source)
    }
    for (const l of style.layers) {
      if (
        l.type === "line" &&
        /^(boundary_state|road_.*fill|boundary_county|waterway)/.test(l.id) &&
        !map.getLayer(l.id)
      ) {
        map.addLayer({
          ...l,
          paint: {
            ...l.paint,
            "line-color": l.id.startsWith("boundary")
              ? colors.boundary
              : colors.road,
            "line-opacity": 0.65,
          },
        })
        added.push(l.id)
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
  preview,
  expanded,
  expand,
  res,
  setRes,
  selectedId,
  select,
  segment,
  error,
  loading,
  theme,
}: {
  cells: Cell[]
  metric: Metric
  setMetric: (m: Metric) => void
  preview?: string
  expanded: boolean
  expand: (v: boolean) => void
  res: number
  setRes: (v: number) => void
  selectedId?: string
  error?: string
  select: (c?: Cell) => void
  segment?: Segment
  loading: boolean
  theme: Theme
}) {
  const container = useRef<HTMLDivElement>(null),
    ref = useRef<LibreMap | null>(null)
  const themeRef = useRef(theme)
  themeRef.current = theme
  const vectorLayers = useRef<string[]>([])
  const priorView = useRef<{ center: [number, number]; zoom: number } | null>(
    null,
  )
  const [query, search] = useState("")
  const [activeMatch, setActiveMatch] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const normalize = (v: string) =>
    v.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()
  const term = normalize(query)
  const matches = term
    ? places
        .filter(
          ([name, , , , country]) =>
            country === "DZ" && normalize(String(name)).includes(term),
        )
        .sort(
          (a, b) =>
            Number(normalize(String(b[0])).startsWith(term)) -
            Number(normalize(String(a[0])).startsWith(term)),
        )
        .slice(0, 5)
    : []
  const match =
    term.length === 15 ? cells.find((c) => term === c[0]) : undefined
  function locate(n = 0) {
    if (match) select(match)
    else if (matches[n]) {
      priorView.current = null
      select()
      ref.current?.easeTo({
        center: [+matches[n][1], +matches[n][2]],
        zoom: res + 3.5,
      })
    } else return
    search("")
    setActiveMatch(-1)
    input.current?.blur()
  }
  useEffect(() => {
    setActiveMatch(-1)
  }, [query])
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !document.querySelector("dialog[open]") &&
        !(e.target instanceof HTMLInputElement)
      ) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    document.addEventListener("keydown", focus)
    return () => document.removeEventListener("keydown", focus)
  }, [])
  const [overlay, setOverlay] = useState<MapboxOverlay>()
  const [cities, setCities] = useState<City[]>([])
  const [pitch, setPitch] = useState(false)
  const [failed, setFailed] = useState(false)
  const max = cells[0]?.[metric] || 1
  const [hover, setHover] = useState<{ x: number; y: number; c: Cell }>()
  useEffect(() => {
    const controller = new AbortController()
    const initialMap = themeMeta[themeRef.current].map
    let map: LibreMap
    try {
      map = new LibreMap({
        container: container.current!,
        bounds: home,
        fitBoundsOptions: { padding: inset(container.current) },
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
              paint: { "background-color": initialMap.sea },
            },
            {
              id: "land",
              type: "fill",
              source: "land",
              paint: { "fill-color": initialMap.land },
            },
            {
              id: "borders",
              type: "line",
              source: "land",
              paint: { "line-color": initialMap.border, "line-width": 1.15 },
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
      const current = themeMeta[themeRef.current].map
      map.setPaintProperty("sea", "background-color", current.sea)
      map.setPaintProperty("land", "fill-color", current.land)
      map.setPaintProperty("borders", "line-color", current.border)
      refresh()
      void roads(map, controller.signal, themeRef, vectorLayers.current)
    })
    const resize = new ResizeObserver(() => map.resize())
    resize.observe(container.current!)
    return () => {
      controller.abort()
      vectorLayers.current = []
      resize.disconnect()
      setOverlay(undefined)
      try {
        map.removeControl(deck)
      } catch {
        /* Overlay already removed. */
      }
      map.remove()
    }
  }, [])
  useEffect(() => {
    const map = ref.current
    if (!map || !map.isStyleLoaded()) return
    const colors = themeMeta[theme].map
    map.setPaintProperty("sea", "background-color", colors.sea)
    map.setPaintProperty("land", "fill-color", colors.land)
    map.setPaintProperty("borders", "line-color", colors.border)
    for (const id of vectorLayers.current) {
      if (map.getLayer(id)) {
        map.setPaintProperty(
          id,
          "line-color",
          id.startsWith("boundary") ? colors.boundary : colors.road,
        )
      }
    }
  }, [theme])
  useEffect(() => {
    const map = ref.current
    if (!map) return
    if (!selectedId) {
      if (priorView.current) map.easeTo({ ...priorView.current, duration: 450 })
      priorView.current = null
      return
    }
    priorView.current ??= {
      center: map.getCenter().toArray(),
      zoom: map.getZoom(),
    }
    const [y, x] = cellToLatLng(selectedId)
    map.easeTo({
      center: [x, y],
      zoom: Math.max(map.getZoom(), res + 3.2),
      duration: 550,
    })
  }, [selectedId, res])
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
    const mapColors = themeMeta[theme].map
    const fillColors = deckPalettes[theme]
    const [py, px] = preview ? cellToLatLng(preview) : [0, 0]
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
          coverage: 0.85,
          getFillColor: (c) =>
            c[0] === selectedId
              ? mapColors.selectedCell
              : c[metric] === 0
                ? mapColors.zeroCell
                : fillColors[band(c[metric], max, palettes[theme])],
          getElevation: (c) =>
            (strength(c[metric], max) * 35000) / Math.pow(2, res - 5),
          extruded: pitch,
          opacity: segment ? 0.45 : 0.96,
          pickable: true,
          autoHighlight: true,
          highlightColor: mapColors.highlight,
          onClick: ({ object }) => {
            if (object) select(object)
          },
          onHover: ({ object, x, y }) =>
            setHover(
              object
                ? {
                    x: Math.max(
                      4,
                      Math.min(
                        x + 12,
                        (container.current?.clientWidth || 220) - 218,
                      ),
                    ),
                    y: Math.max(4, y - 112),
                    c: object,
                  }
                : undefined,
            ),
          updateTriggers: {
            getFillColor: [metric, max, selectedId, theme],
            getElevation: [metric, max, res],
          },
        }),
        new H3HexagonLayer<string>({
          id: "selected-boundary",
          data:
            selectedId && !cells.some((c) => c[0] === selectedId)
              ? [selectedId]
              : [],
          getHexagon: (id) => id,
          filled: false,
          stroked: true,
          getLineColor: mapColors.selectedBoundary,
          lineWidthMinPixels: 2,
          updateTriggers: {
            getLineColor: [theme],
          },
        }),
        new TextLayer<City>({
          id: "cities",
          characterSet: "auto",
          data: cities,
          getPosition: (d) => d.position,
          getText: (d) => d.name,
          getColor: (d) => (d.major ? mapColors.cityMajor : mapColors.cityMinor),
          getSize: (d) => (d.major ? 16 : 12),
          getPixelOffset: [0, -14],
          fontFamily: "Arial",
          fontWeight: 600,
          fontSettings: { sdf: true },
          outlineWidth: 6,
          outlineColor: mapColors.cityOutline,
          updateTriggers: {
            getColor: [theme],
          },
        }),
        new ScatterplotLayer({
          id: "locator",
          data: preview ? [[px, py] as [number, number]] : [],
          getPosition: (d) => d,
          getRadius: 15,
          radiusUnits: "pixels",
          filled: false,
          stroked: true,
          getLineWidth: 2.5,
          lineWidthUnits: "pixels",
          getLineColor: mapColors.locator,
          updateTriggers: {
            getLineColor: [theme],
          },
        }),
        new PathLayer({
          id: "segment",
          data: points.length === 2 ? [points] : [],
          getPath: (d) => d,
          getColor: mapColors.segmentPath,
          getWidth: 3,
          widthUnits: "pixels",
          updateTriggers: {
            getColor: [theme],
          },
        }),
        new ScatterplotLayer({
          id: "ends",
          data: points,
          getPosition: (d) => d,
          getFillColor: (_, i) =>
            i.index || segment?.fallback
              ? mapColors.endMarker
              : mapColors.startMarker,
          radiusUnits: "pixels",
          getRadius: 6,
          updateTriggers: {
            getFillColor: [theme, segment],
          },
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
    selectedId,
    segment,
    cities,
    preview,
    select,
    theme,
  ])
  function reset(all = false) {
    priorView.current = null
    setPitch(false)
    select()
    ref.current?.fitBounds(all ? [-9, 18, 13, 38] : home, {
      padding: inset(container.current),
      pitch: 0,
      bearing: 0,
    })
  }
  const hasDropdown = Boolean(term)
  const palette = palettes[theme]
  return (
    <section className="atlas" aria-label="Map of logged events">
      <div className="absolute inset-0" ref={container} />

      <div className="mapFilters">
        <form
          className="search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            locate(activeMatch >= 0 ? activeMatch : 0)
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              search("")
              setActiveMatch(-1)
            }
          }}
        >
          <Search aria-hidden="true" />
          <input
            ref={input}
            value={query}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={hasDropdown}
            aria-controls="place-results"
            aria-activedescendant={
              activeMatch >= 0 ? "place-option-" + activeMatch : undefined
            }
            aria-label="Find town or H3 zone"
            placeholder="Find town or H3 zone…"
            name="place"
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                search("")
                setActiveMatch(-1)
                input.current?.blur()
                e.stopPropagation()
              } else if (e.key === "ArrowDown" && matches.length) {
                e.preventDefault()
                setActiveMatch((i) => (i + 1) % matches.length)
              } else if (e.key === "ArrowUp" && matches.length) {
                e.preventDefault()
                setActiveMatch(
                  (i) => (i <= 0 ? matches.length - 1 : i - 1),
                )
              }
            }}
          />
          {query ? (
            <button
              aria-label="Clear search"
              type="button"
              onClick={() => {
                search("")
                setActiveMatch(-1)
                input.current?.focus()
              }}
            >
              <X aria-hidden="true" />
            </button>
          ) : (
            <kbd aria-hidden="true">/</kbd>
          )}
          {hasDropdown && (
            <div className="results" id="place-results" role="listbox">
              {match ? (
                <button type="submit" role="option" aria-selected={true}>
                  <Hexagon aria-hidden="true" />
                  {nearest(match[0])}
                </button>
              ) : matches.length ? (
                matches.map(([name, x, y], i) => (
                  <button
                    key={String(name) + x + y}
                    id={"place-option-" + i}
                    role="option"
                    aria-selected={i === activeMatch}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => locate(i)}
                  >
                    <MapPin aria-hidden="true" />
                    {name}
                    <small>
                      {Number(y).toFixed(2)}°, {Number(x).toFixed(2)}°
                    </small>
                  </button>
                ))
              ) : (
                <p role="status">No town or visible zone found.</p>
              )}
            </div>
          )}
        </form>
        <label>
          <Hexagon aria-hidden="true" />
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
          <ChevronDown aria-hidden="true" />
        </label>
      </div>
      <div className="mapTools" role="group" aria-label="Map controls">
        <button
          aria-label={expanded ? "Exit full map" : "Expand map"}
          title={expanded ? "Exit full map" : "Expand map"}
          aria-pressed={expanded}
          onClick={() => expand(!expanded)}
        >
          {expanded ? (
            <Minimize aria-hidden="true" />
          ) : (
            <Maximize aria-hidden="true" />
          )}
        </button>
        <div>
          <button
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => ref.current?.zoomIn()}
          >
            <Plus aria-hidden="true" />
          </button>
          <button
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => ref.current?.zoomOut()}
          >
            <Minus aria-hidden="true" />
          </button>
        </div>
        <div>
          <button
            aria-label="Reset view"
            title="Reset view"
            onClick={() => reset()}
          >
            <LocateFixed aria-hidden="true" />
          </button>
          <button
            aria-label="Show full region"
            title="Show full region"
            onClick={() => reset(true)}
          >
            <Globe2 aria-hidden="true" />
          </button>
          <button
            aria-label="Toggle 3D"
            title="Toggle 3D"
            aria-pressed={pitch}
            className={pitch ? "active" : ""}
            onClick={() => {
              ref.current?.easeTo({ pitch: pitch ? 0 : 48 })
              setPitch(!pitch)
            }}
          >
            <Box aria-hidden="true" />
          </button>
        </div>
      </div>
      {(failed || error || loading || !cells.length) && (
        <div className="notice" role="status">
          {failed
            ? "Enable WebGL 2 to view the map."
            : error
              ? "Zone data unavailable. Reload to retry."
              : loading
                ? "Loading zones…"
                : noEvents}
        </div>
      )}
      {hover && (
        <div className="tip" style={{ left: hover.x, top: hover.y }}>
          <b>Near {nearest(hover.c[0])}</b>
          <span>
            {format(hover.c[1])} starts, {format(hover.c[2] / 3600)} h
          </span>
          <span>{format(hover.c[3])} GPS flags</span>
          <span className="tipAction">Select to see events</span>
        </div>
      )}
      {!error && (
        <div className="mapKey">
          <div className="keyScale">
            <label className="layerPick">
              <select
                aria-label="Map metric"
                value={metric}
                onChange={(e) => setMetric(+e.target.value as Metric)}
              >
                {metrics.slice(1).map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
            {cells[0]?.[metric] ? (metric === 2 ? "1s" : "1") : "0"}
            <div className="swatches" aria-label="Log scale">
              {palette.map((p) => (
                <i key={p} style={{ background: p }} />
              ))}
            </div>
            {compact(value(cells[0]?.[metric] ?? 0, metric))}
            <span>Log scale</span>
          </div>
          {cells.some((c) => c[metric] === 0) && (
            <div className="bias">
              Grey zones have events, with no {metrics[metric].toLowerCase()}.
            </div>
          )}
          <div className="bias">
            <Info aria-hidden="true" />
            {noEvents}
          </div>
        </div>
      )}
      <div className="credit">
        Natural Earth · <a href="https://www.geonames.org/">GeoNames</a> · ©{" "}
        <a href="https://www.openstreetmap.org/copyright">OSM</a> · ©{" "}
        <a href="https://carto.com/">CARTO</a>
      </div>
    </section>
  )
}
