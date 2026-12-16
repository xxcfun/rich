const origin = (import.meta.env.VITE_RISING_API_ORIGIN ?? '').replace(/\/+$/, '')

export const hasService = Boolean(origin) || import.meta.env.MODE === 'api'

export function gameApi(game: string) {
  return origin + '/api/v1/' + game
}
