"use strict";

/*
 * The dates a calendar shows.
 *
 * The original view did this with Day.js; here it is done with the built-in
 * Date, always in the local time zone. Everything in this file is a plain
 * function of its arguments, so it can be tested without Obsidian.
 */

/** The intervals the calendar can show, in the order of the dropdown. */
const CALENDAR_INTERVALS = ["month", "2weeks", "week", "3days", "day"];

const CALENDAR_INTERVAL_LABELS = {
  month: "Month",
  "2weeks": "2 weeks",
  week: "Week",
  "3days": "3 days",
  day: "Day",
};

function isCalendarInterval(value) {
  return CALENDAR_INTERVALS.includes(value);
}

/** Midnight of the day a date falls on. */
function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  const result = new Date(date.getTime());
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Moves a date by a number of months, keeping it inside the month it lands in:
 * a month after January 31st is the end of February, not the start of March.
 */
function addMonths(date, months) {
  const result = new Date(date.getFullYear(), date.getMonth() + months, 1);

  result.setDate(Math.min(date.getDate(), endOfMonth(result).getDate()));

  return result;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

/** The first day of the week a date falls in, given which day starts a week. */
function startOfWeek(date, firstDayOfWeek) {
  return addDays(date, -((7 + date.getDay() - firstDayOfWeek) % 7));
}

/** The last day of the week a date falls in. */
function endOfWeek(date, firstDayOfWeek) {
  return addDays(date, (firstDayOfWeek + 6 - date.getDay()) % 7);
}

/** Whether two dates fall on the same day. */
function isSameDay(left, right) {
  return startOfDay(left).getTime() === startOfDay(right).getTime();
}

/** The number of whole days between two dates. */
function daysBetween(from, to) {
  return Math.round(
    (startOfDay(to).getTime() - startOfDay(from).getTime()) / 86400000
  );
}

/** Moves the anchor date one interval forward. */
function addInterval(date, interval) {
  switch (interval) {
    case "month":
      return addMonths(date, 1);
    case "2weeks":
      return addDays(date, 14);
    case "week":
      return addDays(date, 7);
    default:
      return addDays(date, 1);
  }
}

/** Moves the anchor date one interval back. */
function subtractInterval(date, interval) {
  switch (interval) {
    case "month":
      return addMonths(date, -1);
    case "2weeks":
      return addDays(date, -14);
    case "week":
      return addDays(date, -7);
    default:
      return addDays(date, -1);
  }
}

/**
 * The first and the last day the calendar shows for an anchor date. A month is
 * padded to whole weeks, so that its first and last week are complete.
 *
 * @returns {[Date, Date]}
 */
function computeDateInterval(anchor, interval, firstDayOfWeek) {
  switch (interval) {
    case "month":
      return [
        startOfWeek(startOfMonth(anchor), firstDayOfWeek),
        endOfWeek(endOfMonth(anchor), firstDayOfWeek),
      ];
    case "2weeks":
      return [
        startOfWeek(anchor, firstDayOfWeek),
        addDays(endOfWeek(anchor, firstDayOfWeek), 7),
      ];
    case "week":
      return [
        startOfWeek(anchor, firstDayOfWeek),
        endOfWeek(anchor, firstDayOfWeek),
      ];
    case "3days":
      return [startOfDay(anchor), addDays(startOfDay(anchor), 2)];
    default:
      return [startOfDay(anchor), startOfDay(anchor)];
  }
}

/** Every day of an interval, in order. */
function generateDates(dateInterval) {
  const dates = [];
  const days = daysBetween(dateInterval[0], dateInterval[1]);

  for (let offset = 0; offset <= days; offset++) {
    dates.push(addDays(dateInterval[0], offset));
  }

  return dates;
}

/** Splits the days of an interval into rows of a given length. */
function chunkDates(dates, chunks) {
  const rows = [];

  for (let index = 0; index < dates.length; index += chunks) {
    rows.push(dates.slice(index, index + chunks));
  }

  return rows;
}

/**
 * Groups the records of a project by the day of one of their date fields, keyed
 * by `2024-03-17`. Records without a date are left out.
 */
function groupRecordsByDate(records, fieldName) {
  const groups = {};

  records.forEach((record) => {
    const value = record.values[fieldName];

    if (!isDate(value)) {
      return;
    }

    const key = formatDate(value);

    if (!groups[key]) {
      groups[key] = [];
    }

    groups[key].push(record);
  });

  return groups;
}

/**
 * The heading above the calendar: a single date, a range within one year, or a
 * range that spans years.
 */
function generateTitle(dateInterval) {
  const [from, to] = dateInterval;

  if (isSameDay(from, to)) {
    return from.toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  if (from.getFullYear() === to.getFullYear()) {
    const options = { month: "short", day: "numeric" };

    return (
      from.toLocaleDateString(undefined, options) +
      " – " +
      to.toLocaleDateString(undefined, options) +
      ", " +
      from.getFullYear()
    );
  }

  const options = { year: "numeric", month: "short", day: "numeric" };

  return (
    from.toLocaleDateString(undefined, options) +
    " – " +
    to.toLocaleDateString(undefined, options)
  );
}

/** The short name of a weekday, e.g. "Mon". */
function weekdayName(date) {
  return date.toLocaleDateString(undefined, { weekday: "short" });
}

/** Whether a date falls on a Saturday or a Sunday. */
function isWeekend(date) {
  return date.getDay() === 0 || date.getDay() === 6;
}

/**
 * Which day a week starts on, as a number where Sunday is 0. The "default"
 * preference asks the locale, which not every environment knows about.
 */
function getFirstDayOfWeek(preference) {
  if (preference === "sunday") {
    return 0;
  }

  if (preference === "monday") {
    return 1;
  }

  const language =
    (typeof localStorage !== "undefined" && localStorage.getItem("language")) ||
    (typeof navigator !== "undefined" && navigator.language) ||
    "en";

  try {
    const locale = new Intl.Locale(language);
    const weekInfo =
      locale.weekInfo ||
      (typeof locale.getWeekInfo === "function" ? locale.getWeekInfo() : null);

    // Locales count from Monday as 1 through Sunday as 7.
    if (weekInfo && weekInfo.firstDay) {
      return weekInfo.firstDay % 7;
    }
  } catch (error) {
    return 0;
  }

  return 0;
}
