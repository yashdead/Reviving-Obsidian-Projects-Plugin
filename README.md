# Projects for Obsidian

A rewrite of the [Projects](https://github.com/marcusolsson/obsidian-projects)
plugin in plain JavaScript. No frameworks, no bundler, no dependencies: the
plugin is written as a set of small source files that are concatenated into the
`main.js` Obsidian loads.

The settings format of the original plugin (`data.json`, version 2) is kept, so
an existing vault keeps its projects, views, filters, sorts and colors.

## What works so far

- Projects backed by a folder or a tag, with excluded notes and a size limit.
- Note front matter read into typed fields, and written back on edit.
- Filters, sorting and color rules per view.
- The table view: typed cells, editing, column and row ordering, resizing,
  hiding and pinning columns, adding and removing fields and notes.
- The board view: grouping by a field, dragging cards between and inside
  columns, adding, renaming, pinning, collapsing and deleting columns,
  checkboxes, custom card headers and the order sync field.
- The calendar view: month, two week, week, three day and day intervals,
  dragging notes to another day, checkboxes, colours and creating notes on a
  day.
- The gallery view: cover images, fill or fit, the fields shown on a card and
  the card width.
- Creating notes from templates, and project/view management from the toolbar.

The tech tree view is being added next.

## Layout

```
build.js                 concatenates src/ into main.js
src/core/                DOM helpers, observable store, YAML, front matter, dates
src/data/                fields, records, data frames, file system, data sources
src/settings/            settings shape, migrations, settings store
src/app/                 the view that hosts a project: toolbar, dialogs, wiring
src/views/table/         the table view
src/views/board/         the board view
src/views/calendar/      the calendar view
src/views/gallery/       the gallery view
tests/run.js             tests for the parts that don't need Obsidian
```

Every file is loaded into one shared scope, in the order listed in `build.js`,
so anything declared in a file is available to the files after it.

## Developing

```sh
node build.js     # write main.js
node tests/run.js # run the tests
```

To try it in a vault, copy `main.js`, `manifest.json` and `styles.css` into
`<vault>/.obsidian/plugins/obsidian-projects/`.
