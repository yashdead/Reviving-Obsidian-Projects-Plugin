/*
 * Tests for the parts of the plugin that don't touch Obsidian: the YAML reader
 * and writer, front matter, folder and tag matching, filters and sorting.
 *
 * The sources are loaded into one scope, the same way build.js concatenates
 * them, with a stand-in for the Obsidian API. Run with: node tests/run.js
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.join(__dirname, "..");

/** The little of the Obsidian API the loaded sources need to exist. */
const obsidian = {
  Plugin: class {},
  ItemView: class {},
  Modal: class {},
  PluginSettingTab: class {},
  Setting: class {},
  Menu: class {},
  Notice: class {},
  MarkdownRenderer: { render() {} },
  normalizePath: (value) => value.replace(/\\/g, "/").replace(/^\/+|\/+$/g, ""),
};

/** Loads the built bundle and returns the names asked for. */
function load(names) {
  const source = fs.readFileSync(path.join(root, "main.js"), "utf8");

  const body = source
    .replace('const obsidian = require("obsidian");', "")
    .replace("module.exports = ProjectsPlugin;", "")
    .replace('"use strict";', "");

  const context = { obsidian, window: { setTimeout, clearTimeout }, document: undefined };

  return vm.runInNewContext(
    `"use strict";\n${body}\n({ ${names.join(", ")} })`,
    context
  );
}

const api = load([
  "parseYaml",
  "stringifyYaml",
  "decodeFrontMatter",
  "encodeFrontMatter",
  "detectSchema",
  "matchesFilter",
  "parseDate",
  "sortRecords",
  "getRecordColor",
  "FolderDataSource",
  "TagDataSource",
  "migrateSettings",
  "DEFAULT_PREFERENCES",
  "getBoardColumns",
  "NO_STATUS",
  "computeDateInterval",
  "generateDates",
  "chunkDates",
  "groupRecordsByDate",
  "addInterval",
  "subtractInterval",
  "formatDate",
  "parseObsidianLink",
  "getCoverRealPath",
]);

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

/*
 * YAML.
 */

test("parses scalars, lists and nesting", () => {
  const parsed = api.parseYaml(
    [
      "title: Hello",
      "count: 3",
      "ratio: 1.5",
      "done: true",
      "missing: null",
      "empty:",
      "due: 2024-01-02",
      "tags:",
      "  - book",
      "  - fiction",
      "inline: [a, b]",
      "nested:",
      "  child: value",
    ].join("\n")
  );

  assert.strictEqual(parsed.title, "Hello");
  assert.strictEqual(parsed.count, 3);
  assert.strictEqual(parsed.ratio, 1.5);
  assert.strictEqual(parsed.done, true);
  assert.strictEqual(parsed.missing, null);
  assert.strictEqual(parsed.empty, null);
  assert.strictEqual(parsed.due, "2024-01-02");
  assert.deepEqual(parsed.tags, ["book", "fiction"]);
  assert.deepEqual(parsed.inline, ["a", "b"]);
  assert.deepEqual(parsed.nested, { child: "value" });
});

test("keeps internal links and quoted text as strings", () => {
  const parsed = api.parseYaml(
    ['link: "[[Note]]"', "embed: ![[image.png]]", "colon: 'a: b'"].join("\n")
  );

  assert.strictEqual(parsed.link, "[[Note]]");
  assert.strictEqual(parsed.embed, "![[image.png]]");
  assert.strictEqual(parsed.colon, "a: b");
});

test("writes values back in a readable form", () => {
  const written = api.stringifyYaml({
    title: "Hello",
    count: 3,
    done: false,
    tags: ["book", "fiction"],
    empty: null,
  });

  assert.strictEqual(
    written,
    ["title: Hello", "count: 3", "done: false", "tags:", "  - book", "  - fiction", "empty:"].join(
      "\n"
    ) + "\n"
  );
});

test("quotes text that would otherwise change meaning", () => {
  const written = api.stringifyYaml({ a: "yes", b: "1", c: "a: b", d: "#tag" });

  assert.strictEqual(written, ['a: "yes"', 'b: "1"', 'c: "a: b"', 'd: "#tag"'].join("\n") + "\n");
});

test("reads and writes front matter without touching the body", () => {
  const note = "---\ntitle: Hello\n---\n\nThe body.\n";

  assert.deepEqual(api.decodeFrontMatter(note), { title: "Hello" });

  const updated = api.encodeFrontMatter(note, { title: "Hello", count: 2 });

  assert.strictEqual(updated, "---\ntitle: Hello\ncount: 2\n---\n\nThe body.\n");
});

test("adds front matter to a note that has none", () => {
  const updated = api.encodeFrontMatter("The body.\n", { title: "Hello" });

  assert.strictEqual(updated, "---\ntitle: Hello\n---\n\nThe body.\n");
});

/*
 * Field detection.
 */

test("detects the type of every field", () => {
  const fields = api.detectSchema([
    {
      id: "a.md",
      values: {
        name: "[[a|a]]",
        path: "a.md",
        count: 1,
        done: true,
        due: "2024-01-02",
        tags: ["book"],
      },
    },
  ]);

  const byName = {};
  fields.forEach((field) => {
    byName[field.name] = field;
  });

  assert.strictEqual(byName.name.type, "string");
  assert.strictEqual(byName.name.derived, true);
  assert.strictEqual(byName.count.type, "number");
  assert.strictEqual(byName.done.type, "boolean");
  assert.strictEqual(byName.due.type, "date");
  assert.strictEqual(byName.tags.type, "string");
  assert.strictEqual(byName.tags.repeated, true);
});

/*
 * Which notes belong to a project.
 */

function folderSource(config, excludedNotes) {
  const project = {
    dataSource: { kind: "folder", config },
    excludedNotes: excludedNotes || [],
  };

  return new api.FolderDataSource(null, project, api.DEFAULT_PREFERENCES);
}

test("matches the notes directly in a folder", () => {
  const source = folderSource({ path: "Work", recursive: false });

  assert.strictEqual(source.includes("Work/Note.md"), true);
  assert.strictEqual(source.includes("Work/Sub/Note.md"), false);
  assert.strictEqual(source.includes("Workshops/Note.md"), false);
  assert.strictEqual(source.includes("Note.md"), false);
});

test("matches the notes in subfolders when recursive", () => {
  const source = folderSource({ path: "Work", recursive: true });

  assert.strictEqual(source.includes("Work/Sub/Note.md"), true);
  assert.strictEqual(source.includes("Work/Note.md"), true);
  assert.strictEqual(source.includes("Workshops/Note.md"), false);
});

test("treats an empty path as the whole vault", () => {
  const flat = folderSource({ path: "", recursive: false });
  const deep = folderSource({ path: "", recursive: true });

  assert.strictEqual(flat.includes("Note.md"), true);
  assert.strictEqual(flat.includes("Work/Note.md"), false);
  assert.strictEqual(deep.includes("Work/Note.md"), true);
});

test("skips excluded notes", () => {
  const source = folderSource({ path: "Work", recursive: false }, ["Work/Note.md"]);

  assert.strictEqual(source.includes("Work/Note.md"), false);
});

test("matches tags, optionally including nested ones", () => {
  const files = { "a.md": ["book/fiction"], "b.md": ["book"], "c.md": ["film"] };

  const fileSystem = {
    getFile: (notePath) =>
      files[notePath] ? { readTags: () => new Set(files[notePath]) } : null,
  };

  const flat = new api.TagDataSource(
    fileSystem,
    { dataSource: { kind: "tag", config: { tag: "book", hierarchy: false } } },
    api.DEFAULT_PREFERENCES
  );

  const deep = new api.TagDataSource(
    fileSystem,
    { dataSource: { kind: "tag", config: { tag: "book", hierarchy: true } } },
    api.DEFAULT_PREFERENCES
  );

  assert.strictEqual(flat.includes("a.md"), false);
  assert.strictEqual(flat.includes("b.md"), true);
  assert.strictEqual(deep.includes("a.md"), true);
  assert.strictEqual(deep.includes("c.md"), false);
  assert.strictEqual(deep.includes("missing.md"), false);
});

/*
 * Filters, sorting and colors.
 */

// Dates reach a filter as Date objects, the way the data source leaves them.
const record = {
  id: "a.md",
  values: {
    title: "Hello world",
    count: 5,
    done: true,
    due: api.parseDate("2024-01-02"),
    tags: ["book", "old"],
  },
};

test("applies the operators of every field type", () => {
  const check = (expected, condition) =>
    assert.strictEqual(
      api.matchesFilter({ conjunction: "and", conditions: [condition] }, record),
      expected,
      `${condition.field} ${condition.operator} ${condition.value}`
    );

  check(true, { field: "title", operator: "contains", value: "world", enabled: true });
  check(false, { field: "title", operator: "is", value: "Hello", enabled: true });
  check(true, { field: "count", operator: "gt", value: "3", enabled: true });
  check(false, { field: "count", operator: "lte", value: "4", enabled: true });
  check(true, { field: "done", operator: "is-checked", enabled: true });
  check(true, { field: "due", operator: "is-before", value: "2024-02-01", enabled: true });
  check(true, { field: "due", operator: "is-on", value: "2024-01-02", enabled: true });
  check(true, { field: "tags", operator: "has-any-of", value: '["book"]', enabled: true });
  check(false, { field: "tags", operator: "has-none-of", value: '["book"]', enabled: true });
  check(true, { field: "missing", operator: "is-empty", enabled: true });
});

test("ignores disabled conditions and honours the conjunction", () => {
  const no = { field: "count", operator: "eq", value: "1", enabled: true };
  const yes = { field: "count", operator: "eq", value: "5", enabled: true };

  assert.strictEqual(
    api.matchesFilter({ conjunction: "and", conditions: [Object.assign({}, no, { enabled: false })] }, record),
    true
  );
  assert.strictEqual(api.matchesFilter({ conjunction: "and", conditions: [no, yes] }, record), false);
  assert.strictEqual(api.matchesFilter({ conjunction: "or", conditions: [no, yes] }, record), true);
});

test("sorts by several criteria, keeping empty values last", () => {
  const records = [
    { id: "b", values: { group: "a", count: 2 } },
    { id: "a", values: { group: "a", count: 1 } },
    { id: "c", values: { group: "b", count: 1 } },
    { id: "d", values: { group: "a" } },
  ];

  const sorted = api.sortRecords(records.slice(), {
    criteria: [
      { field: "group", order: "asc", enabled: true },
      { field: "count", order: "desc", enabled: true },
    ],
  });

  assert.deepEqual(sorted.map((entry) => entry.id), ["b", "a", "d", "c"]);
});

test("uses the color of the first matching rule", () => {
  const colors = {
    conditions: [
      { color: "red", condition: { field: "count", operator: "eq", value: "1", enabled: true } },
      { color: "green", condition: { field: "done", operator: "is-checked", enabled: true } },
      { color: "blue", condition: { field: "count", operator: "eq", value: "5", enabled: true } },
    ],
  };

  assert.strictEqual(api.getRecordColor(colors, record), "green");
  assert.strictEqual(api.getRecordColor({ conditions: [] }, record), null);
});

/*
 * Settings.
 */

test("fills in the defaults when there are no settings", () => {
  const settings = api.migrateSettings(null);

  assert.strictEqual(settings.version, 2);
  assert.deepEqual(settings.projects, []);
  assert.strictEqual(settings.preferences.projectSizeLimit, 1000);
});

test("migrates version 1 settings", () => {
  const settings = api.migrateSettings({
    version: 1,
    projects: [
      {
        id: "p1",
        name: "Demo",
        path: "Demo",
        recursive: true,
        defaultName: "",
        templates: [],
        excludedNotes: [],
        isDefault: true,
        newNotesFolder: "",
        views: [{ id: "v1", name: "Table", type: "table", config: {} }],
      },
    ],
    archives: [],
  });

  assert.strictEqual(settings.version, 2);
  assert.deepEqual(settings.projects[0].dataSource, {
    kind: "folder",
    config: { path: "Demo", recursive: true },
  });
  assert.deepEqual(settings.projects[0].views[0].filter, {
    conjunction: "and",
    conditions: [],
  });
});

test("keeps a single default project and drops stale commands", () => {
  const settings = api.migrateSettings({
    version: 2,
    projects: [
      { id: "p1", name: "A", isDefault: true, views: [{ id: "v1", name: "T", type: "table" }] },
      { id: "p2", name: "B", isDefault: true, views: [] },
    ],
    archives: [],
    preferences: {
      commands: [
        { project: "p1", view: "v1" },
        { project: "p1", view: "v1" },
        { project: "p1", view: "gone" },
        { project: "gone" },
      ],
    },
  });

  assert.deepEqual(
    settings.projects.map((project) => !!project.isDefault),
    [true, false]
  );
  assert.deepEqual(settings.preferences.commands, [{ project: "p1", view: "v1" }]);
});

test("reads the settings of a real vault", () => {
  const file = path.join(__dirname, "data", "settings.json");
  const settings = api.migrateSettings(JSON.parse(fs.readFileSync(file, "utf8")));

  assert.strictEqual(settings.version, 2);
  assert.ok(settings.projects.length > 0);

  settings.projects.forEach((project) => {
    assert.ok(project.id && project.name);
    assert.ok(project.dataSource.kind);

    project.views.forEach((view) => {
      assert.ok(view.id && view.name && view.type);
      assert.ok(view.filter.conjunction);
      assert.ok(Array.isArray(view.sort.criteria));
      assert.ok(Array.isArray(view.colors.conditions));
    });
  });
});

test("refuses settings from an unknown version", () => {
  assert.throws(() => api.migrateSettings({ version: 99 }));
  assert.throws(() => api.migrateSettings({ projects: [] }));
});

/*
 * The columns of the board.
 */

const boardRecords = [
  { id: "a.md", values: { status: "Doing", weight: 1 } },
  { id: "b.md", values: { status: "Backlog" } },
  { id: "c.md", values: {} },
  { id: "d.md", values: { status: "Doing", weight: 0 } },
];

const statusField = {
  name: "status",
  type: "string",
  typeConfig: { options: ["Backlog", "Doing"] },
};

test("groups records into columns and keeps records without a value apart", () => {
  const columns = api.getBoardColumns(boardRecords, {}, statusField);

  assert.deepEqual(
    columns.map((column) => [column.id, column.records.map((r) => r.id)]),
    [
      [api.NO_STATUS, ["c.md"]],
      ["Backlog", ["b.md"]],
      ["Doing", ["a.md", "d.md"]],
    ]
  );
});

test("keeps configured columns that hold no records", () => {
  const field = {
    name: "status",
    type: "string",
    typeConfig: { options: ["Backlog", "Doing", "Done"] },
  };

  const columns = api.getBoardColumns(boardRecords, {}, field);

  const done = columns.find((column) => column.id === "Done");

  assert.ok(done);
  assert.deepEqual(done.records, []);
  assert.strictEqual(done.pinned, true);
});

test("orders columns by their stored weight", () => {
  const columns = api.getBoardColumns(
    boardRecords,
    { Doing: { weight: 1 }, Backlog: { weight: 2 } },
    statusField
  );

  assert.deepEqual(
    columns.map((column) => column.id),
    [api.NO_STATUS, "Doing", "Backlog"]
  );
});

test("orders cards by the stored order, and by the order sync field", () => {
  const stored = api.getBoardColumns(
    boardRecords,
    { Doing: { records: ["a.md", "d.md"] } },
    statusField,
    undefined,
    true
  );

  assert.deepEqual(
    stored.find((column) => column.id === "Doing").records.map((r) => r.id),
    ["a.md", "d.md"]
  );

  const synced = api.getBoardColumns(
    boardRecords,
    { Doing: { records: ["a.md", "d.md"] } },
    statusField,
    { name: "weight", type: "number" },
    true
  );

  assert.deepEqual(
    synced.find((column) => column.id === "Doing").records.map((r) => r.id),
    ["d.md", "a.md"]
  );
});

test("leaves the order of the cards alone when a sort is active", () => {
  const columns = api.getBoardColumns(
    boardRecords,
    { Doing: { records: ["d.md", "a.md"] } },
    statusField,
    undefined,
    false
  );

  assert.deepEqual(
    columns.find((column) => column.id === "Doing").records.map((r) => r.id),
    ["a.md", "d.md"]
  );
});

test("collapses the columns the view says are collapsed", () => {
  const columns = api.getBoardColumns(
    boardRecords,
    { Backlog: { collapse: true } },
    statusField
  );

  assert.strictEqual(
    columns.find((column) => column.id === "Backlog").collapse,
    true
  );
  assert.strictEqual(
    columns.find((column) => column.id === "Doing").collapse,
    false
  );
});

/*
 * The dates of the calendar.
 */

test("shows whole weeks for a month, and pads the first and last week", () => {
  // A Sunday-first week containing March 2024, which starts on a Friday.
  const [from, to] = api.computeDateInterval(new Date(2024, 2, 17), "month", 0);

  assert.strictEqual(api.formatDate(from), "2024-02-25");
  assert.strictEqual(api.formatDate(to), "2024-04-06");

  const dates = api.generateDates([from, to]);

  assert.strictEqual(dates.length, 42);
  assert.strictEqual(api.chunkDates(dates, 7).length, 6);
});

test("starts the week on the configured day", () => {
  const sunday = api.computeDateInterval(new Date(2024, 2, 20), "week", 0);
  const monday = api.computeDateInterval(new Date(2024, 2, 20), "week", 1);

  assert.deepEqual(sunday.map(api.formatDate), ["2024-03-17", "2024-03-23"]);
  assert.deepEqual(monday.map(api.formatDate), ["2024-03-18", "2024-03-24"]);
});

test("shows the shorter intervals as they are named", () => {
  const anchor = new Date(2024, 2, 20);

  assert.deepEqual(
    api.computeDateInterval(anchor, "2weeks", 1).map(api.formatDate),
    ["2024-03-18", "2024-03-31"]
  );
  assert.deepEqual(
    api.computeDateInterval(anchor, "3days", 1).map(api.formatDate),
    ["2024-03-20", "2024-03-22"]
  );
  assert.deepEqual(
    api.computeDateInterval(anchor, "day", 1).map(api.formatDate),
    ["2024-03-20", "2024-03-20"]
  );
});

test("moves the calendar one interval at a time", () => {
  const anchor = new Date(2024, 0, 31);

  assert.strictEqual(api.formatDate(api.addInterval(anchor, "week")), "2024-02-07");
  assert.strictEqual(
    api.formatDate(api.subtractInterval(anchor, "2weeks")),
    "2024-01-17"
  );
  // A month after the 31st is the end of the next month, not the one after.
  assert.strictEqual(api.formatDate(api.addInterval(anchor, "month")), "2024-02-29");
});

test("groups records by the day of their date field", () => {
  const grouped = api.groupRecordsByDate(
    [
      { id: "a.md", values: { due: api.parseDate("2024-03-17T09:30") } },
      { id: "b.md", values: { due: api.parseDate("2024-03-17") } },
      { id: "c.md", values: { due: "2024-03-17" } },
      { id: "d.md", values: {} },
    ],
    "due"
  );

  assert.deepEqual(Object.keys(grouped), ["2024-03-17"]);
  assert.deepEqual(
    grouped["2024-03-17"].map((record) => record.id),
    ["a.md", "b.md"]
  );
});

/*
 * The gallery.
 */

test("reads the target of the link a cover field holds", () => {
  assert.strictEqual(api.parseObsidianLink("Untitled"), null);

  assert.deepEqual(api.parseObsidianLink("[[Untitled]]"), {
    linkText: "Untitled",
    displayName: "",
  });

  assert.deepEqual(api.parseObsidianLink("![[Untitled|Foo]]"), {
    linkText: "Untitled",
    displayName: "Foo",
  });

  assert.deepEqual(api.parseObsidianLink("![](obsidian-icon.png)"), {
    linkText: "obsidian-icon.png",
    displayName: "",
  });

  assert.deepEqual(api.parseObsidianLink("[a cover](obsidian-icon.png)"), {
    linkText: "obsidian-icon.png",
    displayName: "a cover",
  });
});

test("resolves a cover to an image in the vault, a url, or nothing", () => {
  const app = {
    metadataCache: {
      getFirstLinkpathDest: (linkText) =>
        linkText === "cover.png"
          ? { extension: "png", path: "images/cover.png" }
          : linkText === "notes.md"
          ? { extension: "md", path: "notes.md" }
          : null,
    },
    vault: { getResourcePath: (file) => `app://local/${file.path}` },
  };

  const cover = { name: "cover", type: "string" };
  const resolve = (value) =>
    api.getCoverRealPath(app, { id: "a.md", values: { cover: value } }, cover);

  assert.strictEqual(resolve("[[cover.png]]"), "app://local/images/cover.png");
  assert.strictEqual(resolve("cover.png"), "app://local/images/cover.png");
  assert.strictEqual(
    resolve("https://example.com/a.png"),
    "https://example.com/a.png"
  );
  assert.strictEqual(resolve("notes.md"), null);
  assert.strictEqual(resolve("missing.png"), null);
  assert.strictEqual(resolve(""), null);
  assert.strictEqual(
    api.getCoverRealPath(app, { id: "a.md", values: {} }, undefined),
    null
  );
});

/*
 * Running.
 */

let failed = 0;

tests.forEach(({ name, fn }) => {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.message}`);
  }
});

console.log(`\n${tests.length - failed}/${tests.length} passed`);

if (failed) {
  process.exit(1);
}
