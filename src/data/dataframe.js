"use strict";

/*
 * The data model.
 *
 * A DataFrame is the tabular view of a project: a list of fields (the columns)
 * and a list of records (the rows). One record is one note.
 *
 *   {
 *     fields: [
 *       { name: "name", type: "string", repeated: false, identifier: false,
 *         derived: true, typeConfig: { richText: true } },
 *       { name: "status", type: "string", ... }
 *     ],
 *     records: [
 *       { id: "Work/Untitled.md",
 *         values: { name: "[[Work/Untitled.md|Untitled]]", status: "Doing" } }
 *     ],
 *     errors: []
 *   }
 *
 * Field properties:
 *   name         the front matter key, or "name"/"path" for derived fields
 *   type         one of DataFieldType
 *   repeated     the value is a list of `type`
 *   identifier   the field identifies the record
 *   derived      the value comes from the file itself, so it can't be edited
 *   typeConfig   per-field settings, e.g. { time: true } or { options: [...] }
 */

const DataFieldType = {
  String: "string",
  Number: "number",
  Boolean: "boolean",
  Date: "date",
  List: "multitext",
  Unknown: "unknown",
};

/** Creates a field, filling in the defaults. */
function createDataField(field) {
  return Object.assign(
    {
      name: "",
      type: DataFieldType.Unknown,
      typeConfig: {},
      repeated: false,
      identifier: false,
      derived: false,
    },
    field
  );
}

/** Creates an empty data frame. */
function emptyDataFrame() {
  return { fields: [], records: [], errors: [] };
}

/** Returns a copy of a record with `values` merged into its values. */
function updateRecordValues(record, values) {
  return { id: record.id, values: Object.assign({}, record.values, values) };
}

/** A record error, reported in the project inspector. */
class RecordError extends Error {
  constructor(recordId, cause) {
    super(cause.message);
    this.name = "Record error";
    this.recordId = recordId;
    this.cause = cause;
  }
}

/*
 * Value predicates. Front matter is untyped, so every value has to be checked
 * before it is used.
 */

function isEmptyValue(value) {
  return value === null || value === undefined;
}

function isString(value) {
  return typeof value === "string";
}

function isNumber(value) {
  return typeof value === "number" && !isNaN(value);
}

function isBoolean(value) {
  return typeof value === "boolean";
}

function isDate(value) {
  return value instanceof Date;
}

function isList(value) {
  return Array.isArray(value);
}

function isOptional(predicate) {
  return (value) => isEmptyValue(value) || predicate(value);
}

const isOptionalString = isOptional(isString);
const isOptionalNumber = isOptional(isNumber);
const isOptionalBoolean = isOptional(isBoolean);
const isOptionalDate = isOptional(isDate);
const isOptionalList = isOptional(isList);
