import { addDays, format, getDay } from "date-fns";

export interface PatternTimeSlot {
  pattern: string;
  day?: string;
  week?: string;
  date?: string;
  start_time: string;
  end_time: string;
  duration: number;
}

export function parsePatternTimes(raw: unknown): PatternTimeSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is PatternTimeSlot =>
      typeof item === "object" &&
      item !== null &&
      "start_time" in item &&
      "end_time" in item
  );
}

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export function generateScheduleSessionsFromPatterns(params: {
  startDate: Date;
  endDate: Date;
  maxClasses: number;
  classPatterns: string[];
  patternTimes: PatternTimeSlot[];
  defaultDuration: number;
}) {
  const {
    startDate,
    endDate,
    maxClasses,
    classPatterns,
    patternTimes,
    defaultDuration,
  } = params;

  const slots: Array<{
    schedule_date: Date;
    start_time: string;
    end_time: string;
    duration: number;
  }> = [];

  if (!startDate || !endDate || startDate > endDate) return slots;
  const limit = maxClasses > 0 ? Math.min(maxClasses, 200) : 60;

  let cursor = new Date(startDate);
  const end = new Date(endDate);

  while (cursor <= end && slots.length < limit) {
    const weekdayNum = getDay(cursor);
    const weekdayName = format(cursor, "EEEE").toLowerCase();
    const dayOfMonth = cursor.getDate();
    const weekOfMonth = Math.min(4, Math.ceil(dayOfMonth / 7));
    const cursorDateStr = format(cursor, "yyyy-MM-dd");

    for (const pt of patternTimes) {
      if (slots.length >= limit) break;
      const pattern = (pt.pattern || "").toLowerCase();
      const targetDay = (pt.day || "").toLowerCase().trim();
      const targetWeek = Number(pt.week || 0);
      const targetDate = (pt.date || "").trim();

      let matches = false;
      if (pattern === "daily" || (!pattern && classPatterns.includes("daily"))) {
        matches = !targetDay || targetDay === "everyday" || targetDay === weekdayName;
      } else if (pattern === "weekly") {
        if (targetDay in WEEKDAY_INDEX && WEEKDAY_INDEX[targetDay] === weekdayNum) {
          matches = true;
        }
      } else if (pattern === "monthly") {
        if (targetWeek >= 1 && targetWeek <= 4 && targetDay in WEEKDAY_INDEX) {
          matches =
            weekOfMonth === targetWeek &&
            WEEKDAY_INDEX[targetDay] === weekdayNum;
        } else {
          const numericDay = Number(targetDay) || startDate.getDate();
          if (dayOfMonth === numericDay) {
            matches = true;
          }
        }
      } else if (pattern === "custom") {
        if (targetDate) {
          matches = cursorDateStr === targetDate;
        } else if (targetDay in WEEKDAY_INDEX && WEEKDAY_INDEX[targetDay] === weekdayNum) {
          matches = true;
        } else if (Number(targetDay) === dayOfMonth) {
          matches = true;
        }
      }

      if (matches) {
        slots.push({
          schedule_date: new Date(cursor),
          start_time: pt.start_time || "09:00",
          end_time: pt.end_time || "10:00",
          duration: Number(pt.duration || defaultDuration || 60),
        });
      }
    }

    cursor = addDays(cursor, 1);
  }

  return slots;
}
