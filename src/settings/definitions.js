"use strict";

/*
 * The shape of the plugin settings, as stored in data.json.
 *
 *   {
 *     "version": 2,
 *     "projects": [ ... ],
 *     "archives": [ ... ],
 *     "preferences": { ... }
 *   }
 *
 * A project:
 *
 *   {
 *     "name": "Demo Project",
 *     "id": "<uuid>",
 *     "dataSource": { "kind": "folder",
 *                     "config": { "path": "Demo", "recursive": false } },
 *     "fieldConfig": { "due": { "time": true } },
 *     "defaultName": "",
 *     "templates": [],
 *     "excludedNotes": [],
 *     "isDefault": false,
 *     "newNotesFolder": "",
 *     "views": [ ... ]
 *   }
 *
 * A view:
 *
 *   {
 *     "name": "Table",
 *     "id": "<uuid>",
 *     "type": "table",
 *     "config": { ... },                     view specific settings
 *     "filter": { "conjunction": "and", "conditions": [] },
 *     "colors": { "conditions": [] },
 *     "sort": { "criteria": [] }
 *   }
 */

const DEFAULT_VIEW = {
  config: {},
  filter: { conjunction: "and", conditions: [] },
  colors: { conditions: [] },
  sort: { criteria: [] },
};

const DEFAULT_PROJECT = {
  fieldConfig: {},
  defaultName: "",
  templates: [],
  excludedNotes: [],
  isDefault: false,
  dataSource: {
    kind: "folder",
    config: {
      path: "",
      recursive: false,
    },
  },
  newNotesFolder: "",
  views: [],
};

const DEFAULT_PREFERENCES = {
  projectSizeLimit: 1000,
  frontmatter: {
    quoteStrings: "PLAIN",
  },
  locale: {
    firstDayOfWeek: "default",
    clockFormat: "24",
  },
  commands: [],
  linkBehavior: "open-note",
};

const DEFAULT_SETTINGS = {
  version: 2,
  projects: [],
  archives: [],
  preferences: DEFAULT_PREFERENCES,
};

/** Creates a project with a single, empty table view. */
function createProject(existingProjects, name) {
  return Object.assign({}, DEFAULT_PROJECT, {
    id: uuid(),
    name: nextUniqueName(
      name || "Untitled project",
      existingProjects.map((project) => project.name)
    ),
    views: [createView("table", "Table")],
  });
}

/** Creates a view of the given type. */
function createView(type, name) {
  return Object.assign({}, DEFAULT_VIEW, {
    id: uuid(),
    name: name || type,
    type,
  });
}

/**
 * The filter operators, grouped by the type of value they apply to. Used to
 * decide which operators to offer for a field, and how to read the value of a
 * condition.
 */
const FILTER_OPERATORS = {
  base: ["is-empty", "is-not-empty"],
  string: ["is", "is-not", "contains", "not-contains"],
  number: ["eq", "neq", "lt", "gt", "lte", "gte"],
  boolean: ["is-checked", "is-not-checked"],
  date: [
    "is-on",
    "is-not-on",
    "is-before",
    "is-after",
    "is-on-and-before",
    "is-on-and-after",
  ],
  list: ["has-any-of", "has-all-of", "has-none-of", "has-keyword"],
};

/** Human readable labels for the filter operators. */
const FILTER_OPERATOR_LABELS = {
  "is-empty": "is empty",
  "is-not-empty": "is not empty",
  is: "is",
  "is-not": "is not",
  contains: "contains",
  "not-contains": "does not contain",
  eq: "=",
  neq: "≠",
  lt: "<",
  gt: ">",
  lte: "≤",
  gte: "≥",
  "is-checked": "is checked",
  "is-not-checked": "is not checked",
  "is-on": "is on",
  "is-not-on": "is not on",
  "is-before": "is before",
  "is-after": "is after",
  "is-on-and-before": "is on and before",
  "is-on-and-after": "is on and after",
  "has-any-of": "has any of",
  "has-all-of": "has all of",
  "has-none-of": "has none of",
  "has-keyword": "has keyword",
};

/** The operators that can be used on a field of the given type. */
function operatorsForType(type) {
  const operators = FILTER_OPERATORS.base.slice();

  switch (type) {
    case DataFieldType.String:
      return operators.concat(FILTER_OPERATORS.string);
    case DataFieldType.Number:
      return operators.concat(FILTER_OPERATORS.number);
    case DataFieldType.Boolean:
      return operators.concat(FILTER_OPERATORS.boolean);
    case DataFieldType.Date:
      return operators.concat(FILTER_OPERATORS.date);
    case DataFieldType.List:
      return operators.concat(FILTER_OPERATORS.list);
    default:
      return operators;
  }
}

/** True when an operator takes no value, e.g. "is empty". */
function isUnaryOperator(operator) {
  return FILTER_OPERATORS.base.includes(operator) ||
    FILTER_OPERATORS.boolean.includes(operator);
}
