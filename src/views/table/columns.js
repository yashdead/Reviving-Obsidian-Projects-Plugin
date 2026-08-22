"use strict";

/*
 * Turning the fields and records of a data frame into the columns and rows of
 * the table, as configured by the view:
 *
 *   { fieldConfig: { name: { width: 360 }, path: { hide: true } },
 *     orderFields: [ "name", "due", "status" ],
 *     orderRecords: [ "Demo/One.md", "Demo/Two.md" ] }
 */

const DEFAULT_COLUMN_WIDTH = 180;
const DEFAULT_DATETIME_COLUMN_WIDTH = 230;
const MINIMUM_COLUMN_WIDTH = 100;

/** Orders fields by the stored column order; unknown fields go last. */
function sortFields(fields, order) {
  if (!order.length) {
    return fields;
  }

  return fields.slice().sort((left, right) => {
    if (!order.includes(left.name)) {
      return 1;
    }

    if (!order.includes(right.name)) {
      return -1;
    }

    return order.indexOf(left.name) - order.indexOf(right.name);
  });
}

/**
 * Builds the column definitions. A column is a field plus the presentation
 * settings of this view: its width, whether it is hidden or pinned, and whether
 * its values can be edited.
 */
function buildColumns(fields, fieldConfig) {
  return fields
    .filter((field) =>
      // The table can only show lists of strings.
      field.repeated ? field.type === DataFieldType.String : true
    )
    .map((field) => {
      const config = fieldConfig[field.name] || {};

      return Object.assign({}, field, {
        field: field.name,
        width: config.width || defaultColumnWidth(field),
        hide: !!config.hide,
        pinned: !!config.pinned,
        editable: !field.derived,
      });
    });
}

/** Date fields that include a time need room for the time as well. */
function defaultColumnWidth(field) {
  const withTime =
    field.type === DataFieldType.Date &&
    field.typeConfig &&
    field.typeConfig.time;

  return withTime ? DEFAULT_DATETIME_COLUMN_WIDTH : DEFAULT_COLUMN_WIDTH;
}

/**
 * Orders records by the stored row order. Records that are not in the order,
 * because they were added after the last drag, keep their position at the end.
 */
function orderRecords(records, order) {
  if (!order || !order.length) {
    return records;
  }

  const remaining = records.slice();
  const ordered = [];

  order.forEach((id) => {
    const index = remaining.findIndex((record) => record.id === id);

    if (index >= 0) {
      ordered.push(remaining[index]);
      remaining.splice(index, 1);
    }
  });

  return ordered.concat(remaining);
}

/** The icon shown in a column header for a field. */
function fieldIcon(field) {
  if (field.repeated) {
    return "list";
  }

  switch (field.type) {
    case DataFieldType.Number:
      return "binary";
    case DataFieldType.Boolean:
      return "check-square";
    case DataFieldType.Date:
      return "calendar";
    case DataFieldType.String:
      return "text";
    default:
      return "help-circle";
  }
}

/** The tooltip shown in a column header for a field. */
function fieldDisplayText(field) {
  const names = {
    [DataFieldType.String]: "Text",
    [DataFieldType.Number]: "Number",
    [DataFieldType.Boolean]: "Checkbox",
    [DataFieldType.Date]: "Date",
    [DataFieldType.Unknown]: "Unknown",
  };

  const name = names[field.type] || "Unknown";

  return field.repeated ? `List of ${name.toLowerCase()}` : name;
}
