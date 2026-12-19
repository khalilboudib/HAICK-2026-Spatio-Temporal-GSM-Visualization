import { cellToLatLng } from "h3-js"
import { places } from "./geography.json"
import { useState, useEffect } from "react"
export type Cell = [
  id: string,
  n: number,
  secs: number,
  flagged: number,
  days: number,
]
export type Day = [
  date: string,
  n: number,
  secs: number,
  flagged: number,
  anomaly: boolean,
  score: number,
]
export type Hour = [
  date: string,
  hour: number,
  n: number,
  secs: number,
  flagged: number,
]
export type Info = { days: Day[]; hours: Hour[]; audit: Record<string, number> }
export type Span = [string, string]
export type Metric = 1 | 2 | 3
export type Segment = {
  file: string
  line: number
  t0: string
  t1: string
  seconds: number
  x0: number | null
  y0: number | null
  x1: number | null
  y1: number | null
  km: number | null
  kph: number | null
  jump: boolean
  fallback: boolean
  bad_end: boolean
}
export type Model = {
  history: number[]
  method: string
  prediction: number[][]
  mae: number
  ols: number
  naive: number
  trees: number
  surge: boolean[]
  reference: number[]
}
export type Region = Model & {
  hours: Model
  minutes: Model
  starts: number
  flags: number
}
export type Prediction = {
  supportDays: number
  dates: string[]
  fleet: Region
  cells: Record<string, Region>
}
export const metrics = ["", "Event starts", "Logged hours", "GPS flags"]
export const format = (v: number) =>
  v.toLocaleString("en-US", { maximumFractionDigits: 1 })
export const forecastNumber = (v: number) =>
  v.toLocaleString("en-US", { maximumFractionDigits: 2 })
export const compact = (v: number) =>
  v.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 })
export const value = (v: number, m: Metric) => (m === 2 ? v / 3600 : v)
export const date = (d: string) => new Date(d + "T00:00:00Z")
export const label = (d: string, year = false) =>
  date(d).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  })
export const shift = (d: string, n: number) =>
  new Date(+date(d) + n * 86400000).toISOString().slice(0, 10)
export const within = (d: string, s: Span) => d >= s[0] && d <= s[1]
export const palette = [
  "#484e9c",
  "#7565e6",
  "#b16cf5",
  "#ec6ab1",
  "#ff8663",
  "#ffda70",
]
export const strength = (v: number, max: number) =>
  Math.log1p(v) / Math.log1p(max || 1)
export const band = (v: number, max: number) =>
  v === 0
    ? -1
    : Math.min(
        palette.length - 1,
        Math.floor(strength(v, max) * palette.length),
      )
export const noEvents = "No Logged Events (Unobserved or ≥30% Signal)"
export function nearest(id: string) {
  const [y, x] = cellToLatLng(id)
  let distance = Infinity,
    name = ""
  for (const [place, lon, lat, , country] of places) {
    if (country !== "DZ") continue
    const d =
      (x - Number(lon)) ** 2 * Math.cos((y * Math.PI) / 180) ** 2 +
      (y - Number(lat)) ** 2
    if (d < distance) {
      distance = d
      name = String(place)
    }
  }
  return distance < 0.25 ? name : y.toFixed(2) + "°N " + x.toFixed(2) + "°"
}
export function useData<T>(url: string): { data?: T; error?: string } {
  const [result, set] = useState<{ url: string; data?: T; error?: string }>({
    url: "",
  })
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    fetch(url, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error(String(r.status))
        return r.json()
      })
      .then((data) => set({ url, data }))
      .catch((e) => {
        if (!controller.signal.aborted)
          set({
            url,
            error:
              "The dashboard could not load the reports. Check that the data server is running and reload the page. Error " +
              e.message,
          })
      })
    return () => controller.abort()
  }, [url])
  return result.url === url ? result : {}
}
