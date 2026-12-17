export function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem('rich:' + key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
export function saveLocal(key: string, value: unknown) {
  try {
    localStorage.setItem('rich:' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
