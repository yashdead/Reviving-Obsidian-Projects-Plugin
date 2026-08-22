"use strict";

/*
 * Turning the records of a data frame into the columns of the board.
 *
 * A board groups the notes of a project by the value of one field, the "status"
 * field. Every distinct value becomes a column, and notes without a value end
 * up in a column called "No status". The order, the width and the collapsed
 * state of the columns are stored in the config of the view:
 *
 *   { groupByField: "status",
 *     orderSyncField: "weight",
 *     columns: { Backlog: { weight: 2, records: ["Demo/One.md"] } } }
 */

/** The column that holds the records without a value for the status field. */
const NO_STATUS = "No status";

/** The width of a column when the view does not configure one. */
const DEFAULT_BOARD_COLUMN_WIDTH = 270;

function getFieldByName(fields, name) {
  return fields.find((field) => field.name === name);
}

/** Fields that can be used for grouping, checking or ordering. */
function getFieldsByType(fields, ...types) {
  return fields
    .filter((field) => !field.repeated)
    .filter((field) => types.includes(field.type));
}

/** The distinct values of a field, as the strings used for column names. */
function uniqueValues(records, fieldName) {
  const names = records
    .map((record) => record.values[fieldName])
    .map((value) => (isNumber(value) ? value.toLocaleString() : value))
    .filter((value) => isString(value) && value !== "");

  return Array.from(new Set(names));
}

/**
 * Builds the columns of the board.
 *
 * Columns come from two places: the values the notes actually have, and the
 * options configured for the status field. The configured options are the
 * "pinned" columns, which stay on the board even when they hold no notes.
 *
 * @param {Array<object>} records - The records of the project.
 * @param {object} columnSettings - The `columns` entry of the view config.
 * @param {object} [groupByField] - The field the board groups by.
 * @param {object} [orderSyncField] - Number field mirroring the card order.
 * @param {boolean} [sortByCustomOrder] - False when a sort is active, in which
 *   case the order of the records is left as it was given.
 */
function getBoardColumns(
  records,
  columnSettings,
  groupByField,
  orderSyncField,
  sortByCustomOrder
) {
  const grouped = groupRecordsByField(records, groupByField && groupByField.name);

  const pinned =
    groupByField && groupByField.type === DataFieldType.String
      ? ((groupByField.typeConfig || {}).options || []).slice()
      : [];

  const names = Array.from(new Set(Object.keys(grouped).concat(pinned)));

  return names
    .sort((left, right) => compareColumns(left, right, columnSettings, pinned))
    .map((name) => {
      const columnRecords = (grouped[name] || []).slice();

      if (sortByCustomOrder && columnRecords.length) {
        applyCustomRecordOrder(
          columnRecords,
          columnSettings[name],
          orderSyncField
        );
      }

      return {
        id: name,
        records: columnRecords,
        collapse: !!(columnSettings[name] || {}).collapse,
        pinned: pinned.includes(name),
      };
    });
}

/**
 * Columns are ordered by the weight stored in the config. Columns that have no
 * weight yet fall back to: "No status" first, then the configured options in
 * their configured order, then the remaining names alphabetically.
 */
function compareColumns(left, right, columnSettings, pinned) {
  const leftWeight = (columnSettings[left] || {}).weight || 0;
  const rightWeight = (columnSettings[right] || {}).weight || 0;

  if (leftWeight !== rightWeight) {
    return leftWeight - rightWeight;
  }

  if (left === NO_STATUS) {
    return -1;
  }

  if (right === NO_STATUS) {
    return 1;
  }

  const leftIndex = pinned.indexOf(left);
  const rightIndex = pinned.indexOf(right);

  if (leftIndex >= 0 && rightIndex >= 0) {
    return leftIndex - rightIndex;
  }

  if (leftIndex >= 0) {
    return -1;
  }

  if (rightIndex >= 0) {
    return 1;
  }

  return left.localeCompare(right, undefined, { numeric: true });
}

/** Groups the records by the value of a field. */
function groupRecordsByField(records, fieldName) {
  if (!fieldName) {
    return { [NO_STATUS]: records.slice() };
  }

  const groups = { [NO_STATUS]: [] };

  uniqueValues(records, fieldName).forEach((name) => {
    groups[name] = [];
  });

  records.forEach((record) => {
    const value = record.values[fieldName];

    if (isString(value) && groups[value]) {
      groups[value].push(record);
    } else if (isNumber(value) && groups[value.toLocaleString()]) {
      groups[value.toLocaleString()].push(record);
    } else {
      groups[NO_STATUS].push(record);
    }
  });

  if (!groups[NO_STATUS].length) {
    delete groups[NO_STATUS];
  }

  return groups;
}

/**
 * Sorts the records of a column the way they were dragged. The order is kept
 * either in a number field of the notes themselves, when the view configures an
 * order sync field, or in the config of the view. Records with no known
 * position keep their place at the end. Sorts the array in place.
 */
function applyCustomRecordOrder(records, columnSettings, orderSyncField) {
  let weightOf;

  if (orderSyncField && orderSyncField.type === DataFieldType.Number) {
    weightOf = (record) => {
      const weight = record.values[orderSyncField.name];
      return isNumber(weight) ? weight : Number.POSITIVE_INFINITY;
    };
  } else if (columnSettings) {
    const order = (columnSettings.records || []).reduce((weights, id, index) => {
      weights[id] = index;
      return weights;
    }, {});

    weightOf = (record) =>
      record.id in order ? order[record.id] : Number.POSITIVE_INFINITY;
  } else {
    return records;
  }

  return records.sort((left, right) => weightOf(left) - weightOf(right));
}
