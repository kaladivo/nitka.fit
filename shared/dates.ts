export function shift(date: string, days: number) {
  const day = new Date(date)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

export function monday(date: string) {
  return shift(date, -((new Date(date).getUTCDay() + 6) % 7))
}
