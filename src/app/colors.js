"use strict";

/*
 * Record colors.
 *
 * A view can colour its records by condition:
 *
 *   { conditions: [ { color: "#a882ff",
 *                     condition: { field: "status", operator: "is",
 *                                  value: "Done", enabled: true } } ] }
 *
 * The first matching condition wins.
 */

/** Returns the colour for a record, or null when no condition matches. */
function getRecordColor(colors, record) {
  for (const rule of (colors && colors.conditions) || []) {
    const condition = rule.condition;

    if (!condition) {
      continue;
    }

    if (condition.enabled === false) {
      continue;
    }

    if (matchesCondition(condition, record)) {
      return rule.color;
    }
  }

  return null;
}
