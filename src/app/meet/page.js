import {
  getAvailableSlotsForDate,
  getMeetingConfig,
  getRelativeDatesInTimezone,
} from '@/lib/microsoftMeetingService'
import MeetBookingClient from './MeetBookingClient'

export const dynamic = 'force-dynamic'

function getFirstBookableDate(timezone = 'UTC', workDays = [0, 1, 2, 3, 4, 6]) {
  const { nowInTz } = getRelativeDatesInTimezone(timezone)
  // Current day (+0) and next day (+1) are always busy -> start at +2 days
  const candidate = new Date(
    nowInTz.getFullYear(),
    nowInTz.getMonth(),
    nowInTz.getDate() + 2
  )
  // Skip Friday (5) or any non-working day
  while (candidate.getDay() === 5 || !workDays.includes(candidate.getDay())) {
    candidate.setDate(candidate.getDate() + 1)
  }
  const y = candidate.getFullYear()
  const m = String(candidate.getMonth() + 1).padStart(2, '0')
  const d = String(candidate.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export default async function MeetPage() {
  const config = getMeetingConfig()
  const { todayStr, tomorrowStr, minPublicBookableDateStr } =
    getRelativeDatesInTimezone(config.timezone)
  const initialDate = getFirstBookableDate(config.timezone, config.workDays)
  const initialData = await getAvailableSlotsForDate(initialDate)

  return (
    <MeetBookingClient
      initialDate={initialDate}
      todayStr={todayStr}
      tomorrowStr={tomorrowStr}
      minBookableDateStr={minPublicBookableDateStr}
      initialData={initialData}
    />
  )
}
