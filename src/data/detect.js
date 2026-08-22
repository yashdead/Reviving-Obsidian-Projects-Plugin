"use strict";

/*
 * Turning untyped front matter into typed fields.
 *
 * Front matter has no schema, so the type of a column is guessed from the
 * values found across all notes in the project. Once the types are known, the
 * values are converted to match, so that a `weight` of "12" in one note and 12
 * in another end up as the same type.
 */

/** The type of a single value. */
function detectCellType(value) {
  if (typeof value === "string") {
    return looksLikeDate(value) ? DataFieldType.Date : DataFieldType.String;
  }

  if (typeof value === "number") {
    return DataFieldType.Number;
  }

  if (typeof value === "boolean") {
    return DataFieldType.Boolean;
  }

  if (Array.isArray(value)) {
    return typeFromValues(value);
  }

  return DataFieldType.Unknown;
}

/**
 * The type of a column, given every value in it. Columns that mix types become
 * strings; columns that are always empty become strings as well.
 */
function typeFromValues(values) {
  const types = values.map(detectCellType);

  if (types.every((type) => type === DataFieldType.Unknown)) {
    return DataFieldType.String;
  }

  const detected = Array.from(new Set(types)).filter(
    (type) => type !== DataFieldType.Unknown
  );

  if (detected.length === 1) {
    return detected[0];
  }

  return detected.length > 1 ? DataFieldType.String : DataFieldType.Unknown;
}

/** Builds the field list for a set of records. */
function detectFields(records) {
  const valuesByField = new Map();

  records.forEach((record) => {
    Object.entries(record.values).forEach(([field, value]) => {
      if (!valuesByField.has(field)) {
        valuesByField.set(field, []);
      }
      valuesByField.get(field).push(value);
    });
  });

  return Array.from(valuesByField.entries()).map(([name, values]) =>
    createDataField({
      name,
      type: typeFromValues(values),
      repeated: values.some(Array.isArray),
    })
  );
}

/**
 * Converts the values of every record to match the detected field types. The
 * records are modified in place, like in the original plugin.
 */
function parseRecords(records, fields) {
  fields.forEach((field) => {
    records.forEach((record) => {
      const value = record.values[field.name];

      switch (field.type) {
        case DataFieldType.Date:
          if (typeof value === "string") {
            record.values[field.name] = parseDate(value);
          }
          break;
        case DataFieldType.Number:
          if (typeof value === "string") {
            record.values[field.name] = parseFloat(value);
          }
          break;
        case DataFieldType.Boolean:
          if (typeof value === "string") {
            record.values[field.name] = stringToBoolean(value);
          }
          break;
        case DataFieldType.String:
          if (value !== null && value !== undefined && typeof value !== "object") {
            record.values[field.name] = value.toLocaleString();
          }
          break;
        default:
          break;
      }
    });
  });

  return records;
}

function stringToBoolean(value) {
  switch (String(value).toLowerCase().trim()) {
    case "true":
    case "yes":
    case "1":
      return true;
    case "false":
    case "no":
    case "0":
      return false;
    default:
      return !!value;
  }
}

/**
 * Thrown when a project matches more notes than the configured limit, to avoid
 * freezing Obsidian on a huge folder.
 */
class TooManyNotesError extends Error {
  constructor(count, limit) {
    const format = (value) => new Intl.NumberFormat().format(value);

    super(
      `This project contains ${format(count)} notes, which is more than the ` +
        `maximum project size (${format(limit)}). You can increase the ` +
        `default limit in the plugin settings, but be aware that doing so may ` +
        `lead to a poor experience, or even cause the plugin to stop responding.`
    );

    this.name = "Too many notes";
  }
}
