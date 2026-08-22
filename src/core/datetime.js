"use strict";

/*
 * Date parsing and formatting.
 *
 * The original plugin used Day.js. We only need a handful of operations, all of
 * them on the ISO-like formats that Obsidian front matter uses:
 *
 *   2024-03-17            a date
 *   2024-03-17T09:30      a date with time
 *   2024-03-17T09:30:15   a date with time and seconds
 *
 * Note that these are always interpreted in, and formatted for, the local time
 * zone. Passing "2024-03-17" to the built-in Date constructor would parse it as
 * UTC and shift the day for anyone west of Greenwich, which is why the parsing
 * below is done by hand.
 */

const DATE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.(\d{1,3}))?)?/;

/** Returns true when a string looks like a date or date and time. */
function looksLikeDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}(T)?(\d{2})?(:\d{2})?(:\d{2})?(.\d{3})?$/.test(value)
  );
}

/**
 * Parses a date string into a Date in the local time zone.
 *
 * @returns {Date|null} null when the string is not a date.
 */
function parseDate(value) {
  if (value instanceof Date) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const match = value.trim().match(DATE_PATTERN);

  if (!match) {
    return null;
  }

  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4] || 0),
    Number(match[5] || 0),
    Number(match[6] || 0),
    Number((match[7] || "0").padEnd(3, "0"))
  );

  return isNaN(date.getTime()) ? null : date;
}

function pad(value, length) {
  return String(value).padStart(length || 2, "0");
}

/** Formats a date as `2024-03-17`. */
function formatDate(date) {
  return (
    pad(date.getFullYear(), 4) +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate())
  );
}

/** Formats a date as `2024-03-17T09:30`. */
function formatDatetime(date) {
  return (
    formatDate(date) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes())
  );
}

/** Returns true when a date carries a time other than midnight. */
function hasTime(date) {
  return (
    date.getHours() !== 0 ||
    date.getMinutes() !== 0 ||
    date.getSeconds() !== 0 ||
    date.getMilliseconds() !== 0
  );
}

/**
 * Formats a date the way it is shown in a cell, honouring the clock format
 * preference for the time part.
 *
 * @param {Date} date
 * @param {boolean} withTime - Include the time part.
 * @param {"12"|"24"} clockFormat
 */
function formatDateForDisplay(date, withTime, clockFormat) {
  if (!withTime) {
    return formatDate(date);
  }

  if (clockFormat === "12") {
    const hours = date.getHours() % 12 || 12;
    const suffix = date.getHours() < 12 ? "AM" : "PM";
    return `${formatDate(date)} ${hours}:${pad(date.getMinutes())} ${suffix}`;
  }

  return `${formatDate(date)} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}
