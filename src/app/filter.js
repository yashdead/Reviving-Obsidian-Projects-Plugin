"use strict";

/*
 * Filtering records.
 *
 * A view stores its filter as a list of conditions and a conjunction:
 *
 *   { conjunction: "and",
 *     conditions: [ { field: "status", operator: "is", value: "Doing",
 *                     enabled: true } ] }
 *
 * The operator decides how the value of the field is compared. Which operators
 * are valid for a field depends on its type; a condition whose operator doesn't
 * fit the value it finds simply doesn't match.
 */

const BASE_FILTER_FUNCTIONS = {
  "is-empty": (value) => isEmptyValue(value),
  "is-not-empty": (value) => !isEmptyValue(value),
};

const STRING_FILTER_FUNCTIONS = {
  is: (left, right) => (left ? left === right : false),
  "is-not": (left, right) => (left ? left !== right : true),
  contains: (left, right) => (left ? left.includes(right || "") : false),
  "not-contains": (left, right) => (left ? !left.includes(right || "") : true),
};

const NUMBER_FILTER_FUNCTIONS = {
  eq: (left, right) => left === right,
  neq: (left, right) => left !== right,
  lt: (left, right) => isNumber(left) && isNumber(right) && left < right,
  gt: (left, right) => isNumber(left) && isNumber(right) && left > right,
  lte: (left, right) => isNumber(left) && isNumber(right) && left <= right,
  gte: (left, right) => isNumber(left) && isNumber(right) && left >= right,
};

const BOOLEAN_FILTER_FUNCTIONS = {
  "is-checked": (value) => value === true,
  "is-not-checked": (value) => value === false,
};

const DATE_FILTER_FUNCTIONS = {
  "is-on": (left, right) => (left && right ? left.getTime() === right.getTime() : false),
  "is-not-on": (left, right) => (left && right ? left.getTime() !== right.getTime() : true),
  "is-before": (left, right) => (left && right ? left.getTime() < right.getTime() : false),
  "is-after": (left, right) => (left && right ? left.getTime() > right.getTime() : false),
  "is-on-and-before": (left, right) =>
    left && right ? left.getTime() <= right.getTime() : false,
  "is-on-and-after": (left, right) =>
    left && right ? left.getTime() >= right.getTime() : false,
};

const LIST_FILTER_FUNCTIONS = {
  "has-any-of": (left, right) =>
    right ? right.some((value) => left.includes(value)) : false,
  "has-all-of": (left, right) =>
    right ? right.every((value) => left.includes(value)) : false,
  "has-none-of": (left, right) =>
    !(right ? right.some((value) => left.includes(value)) : false),
  "has-keyword": (left, right) =>
    right ? left.some((value) => String(value).includes(String(right))) : false,
};

/** Returns whether a single condition matches a record. */
function matchesCondition(condition, record) {
  const { operator } = condition;
  const value = record.values[condition.field];

  if (operator === "is-empty" || operator === "is-not-empty") {
    return BASE_FILTER_FUNCTIONS[operator](value);
  }

  if (isOptionalList(value) && operator in LIST_FILTER_FUNCTIONS) {
    if (operator === "has-keyword") {
      return LIST_FILTER_FUNCTIONS[operator](value || [], condition.value);
    }

    return LIST_FILTER_FUNCTIONS[operator](
      value || [],
      condition.value ? parseListFilterValue(condition.value) : undefined
    );
  }

  if (isOptionalString(value) && operator in STRING_FILTER_FUNCTIONS) {
    return STRING_FILTER_FUNCTIONS[operator](value, condition.value);
  }

  if (isOptionalNumber(value) && operator in NUMBER_FILTER_FUNCTIONS) {
    return NUMBER_FILTER_FUNCTIONS[operator](
      value,
      condition.value ? parseFloat(condition.value) : undefined
    );
  }

  if (isOptionalBoolean(value) && operator in BOOLEAN_FILTER_FUNCTIONS) {
    return BOOLEAN_FILTER_FUNCTIONS[operator](value);
  }

  if (isOptionalDate(value) && operator in DATE_FILTER_FUNCTIONS) {
    return DATE_FILTER_FUNCTIONS[operator](
      value,
      condition.value ? parseDate(condition.value) : undefined
    );
  }

  return false;
}

/**
 * The value of a list condition is stored as a JSON array, so that it can hold
 * several entries. Values that aren't valid JSON are treated as one entry.
 */
function parseListFilterValue(value) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (error) {
    return [value];
  }
}

/** Returns whether a record passes the filter of a view. */
function matchesFilter(filter, record) {
  const conditions = (filter.conditions || []).filter(
    (condition) => condition && (condition.enabled === undefined || condition.enabled)
  );

  if (!conditions.length) {
    return true;
  }

  if (filter.conjunction === "or") {
    return conditions.some((condition) => matchesCondition(condition, record));
  }

  return conditions.every((condition) => matchesCondition(condition, record));
}

/** Returns a copy of the frame with only the records that pass the filter. */
function applyFilter(frame, filter) {
  return Object.assign({}, frame, {
    records: frame.records.filter((record) => matchesFilter(filter, record)),
  });
}
