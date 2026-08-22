"use strict";

/*
 * Sorting records.
 *
 * A view stores its sorting as an ordered list of criteria:
 *
 *   { criteria: [ { field: "status", order: "asc", enabled: true },
 *                 { field: "name", order: "desc", enabled: true } ] }
 *
 * The first criteria that produces a difference decides the order, so later
 * criteria only break ties of the earlier ones. Empty values always sort last,
 * regardless of the direction.
 */

/** Sorts records in place and returns the same array. */
function sortRecords(records, sort) {
  const criteria = (sort.criteria || []).filter((entry) => entry.enabled);

  return records.sort((a, b) => {
    for (const entry of criteria) {
      const result = compareByCriteria(a, b, entry);

      if (result !== 0) {
        return result;
      }
    }

    return 0;
  });
}

/** Returns a copy of the frame with its records sorted. */
function applySort(frame, sort) {
  return Object.assign({}, frame, {
    records: sortRecords(frame.records.slice(), sort),
  });
}

function compareByCriteria(a, b, criteria) {
  let left = a.values[criteria.field];
  let right = b.values[criteria.field];

  const ascending = criteria.order === "asc";

  if (!isEmptyValue(left) && isEmptyValue(right)) {
    return -1;
  }

  if (isEmptyValue(left) && !isEmptyValue(right)) {
    return 1;
  }

  if (isEmptyValue(left) && isEmptyValue(right)) {
    return 0;
  }

  if (isNumber(left) && isNumber(right)) {
    return compareNumbers(left, right, ascending);
  }

  if (isDate(left) && isDate(right)) {
    return compareNumbers(left.getTime(), right.getTime(), ascending);
  }

  if (isBoolean(left) && isBoolean(right)) {
    return compareNumbers(left ? 1 : 0, right ? 1 : 0, ascending);
  }

  left = String(left).toLocaleLowerCase();
  right = String(right).toLocaleLowerCase();

  // The name field holds an internal link; sort on the title it displays.
  if (criteria.field === "name") {
    left = displayName(left);
    right = displayName(right);
  }

  return ascending
    ? left.localeCompare(right, undefined, { numeric: true })
    : right.localeCompare(left, undefined, { numeric: true });
}

function compareNumbers(left, right, ascending) {
  if (left < right) {
    return ascending ? -1 : 1;
  }

  if (left > right) {
    return ascending ? 1 : -1;
  }

  return 0;
}
