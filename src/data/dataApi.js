"use strict";

/*
 * Writing records back to notes.
 *
 * Every change a view makes ends up here, as an edit of the front matter of one
 * or more notes. The data frame kept in memory is updated separately, by the
 * view API, so the interface doesn't have to wait for the vault.
 */

class DataApi {
  /**
   * @param {VaultFileSystem} fileSystem
   * @param {Function} getPreferences - Returns the current preferences.
   */
  constructor(fileSystem, getPreferences) {
    this.fileSystem = fileSystem;
    this.getPreferences = getPreferences;
  }

  /** The quoting style to use when writing strings. */
  get defaultStringType() {
    const preferences = this.getPreferences();

    return (
      (preferences && preferences.frontmatter && preferences.frontmatter.quoteStrings) ||
      "PLAIN"
    );
  }

  async updateRecord(fields, record) {
    await this.updateFile(record.id, (data) =>
      updateRecordInData(data, fields, record, this.defaultStringType)
    );
  }

  async updateRecords(fields, records) {
    await Promise.all(records.map((record) => this.updateRecord(fields, record)));
  }

  async addField(paths, field, value) {
    await Promise.all(
      paths.map((path) =>
        this.updateFile(path, (data) =>
          encodeFrontMatter(
            data,
            Object.assign({}, decodeFrontMatter(data), { [field.name]: value }),
            this.defaultStringType
          )
        )
      )
    );
  }

  async renameField(paths, from, to) {
    await Promise.all(
      paths.map((path) =>
        this.updateFile(path, (data) => {
          const frontmatter = decodeFrontMatter(data);

          return encodeFrontMatter(
            data,
            Object.assign({}, frontmatter, {
              [to]: frontmatter[from],
              [from]: undefined,
            }),
            this.defaultStringType
          );
        })
      )
    );
  }

  async deleteField(paths, name) {
    await Promise.all(
      paths.map((path) =>
        this.updateFile(path, (data) =>
          encodeFrontMatter(
            data,
            Object.assign({}, decodeFrontMatter(data), { [name]: undefined }),
            this.defaultStringType
          )
        )
      )
    );
  }

  /**
   * Creates the note for a new record, optionally from a template, and writes
   * the values of the record into it.
   */
  async createNote(record, fields, templatePath) {
    let content = "";
    const values = Object.assign({}, record.values);

    if (templatePath) {
      const template = this.fileSystem.getFile(templatePath);

      if (template) {
        content = interpolateTemplate(await template.read(), baseName(record.id));

        // Tags from the template and from the record are merged, so that a
        // tag-based project doesn't lose the template's own tags.
        if (values["tags"]) {
          let templateTags = [];

          try {
            templateTags = decodeFrontMatter(content)["tags"] || [];
          } catch (error) {
            templateTags = [];
          }

          values["tags"] = Array.from(
            new Set([].concat(templateTags, values["tags"]))
          );
        }
      }
    }

    const file = await this.fileSystem.create(record.id, content);

    await this.updateFile(file.path, (data) =>
      updateRecordInData(
        data,
        fields,
        { id: record.id, values },
        this.defaultStringType
      )
    );
  }

  async deleteRecord(path) {
    const file = this.fileSystem.getFile(path);

    if (file) {
      await file.delete();
    }
  }

  /**
   * Reads a note, passes its contents through `transform`, and writes the
   * result back. Notes that don't exist are skipped.
   */
  async updateFile(path, transform) {
    const file = this.fileSystem.getFile(path);

    if (!file) {
      return;
    }

    const data = await file.read();

    await file.write(transform(data));
  }
}

/**
 * Merges the values of a record into the front matter of a note.
 *
 * Dates are written as `2024-03-17`, or as `2024-03-17T09:30` when the field is
 * configured to include a time or when the value carries one. Derived fields
 * (`name` and `path`) are never written, since they come from the file itself.
 */
function updateRecordInData(data, fields, record, defaultStringType) {
  const frontmatter = Object.assign(
    {},
    decodeFrontMatter(data),
    record.values
  );

  const derived = new Set(
    fields.filter((field) => field.derived).map((field) => field.name)
  );

  const updated = {};

  Object.entries(frontmatter).forEach(([name, value]) => {
    if (derived.has(name)) {
      return;
    }

    if (isDate(value)) {
      const field = fields.find((candidate) => candidate.name === name);

      const withTime =
        !!field &&
        field.type === DataFieldType.Date &&
        !!((field.typeConfig && field.typeConfig.time) || hasTime(value));

      updated[name] = withTime ? formatDatetime(value) : formatDate(value);

      return;
    }

    updated[name] = value;
  });

  return encodeFrontMatter(data, updated, defaultStringType);
}

/**
 * Fills in the template variables Obsidian's core templates plugin supports:
 * {{title}}, {{date}} and {{time}}, each optionally with a format, e.g.
 * {{date:YYYY-MM-DD}}.
 */
function interpolateTemplate(template, title) {
  return template.replace(
    /{{\s*(title|date|time)\s*(?::\s*([^}]*?)\s*)?}}/g,
    (_match, name, format) => {
      switch (name) {
        case "title":
          return title;
        case "date":
          return obsidian.moment().format(format || "YYYY-MM-DD");
        case "time":
          return obsidian.moment().format(format || "HH:mm");
        default:
          return "";
      }
    }
  );
}

/**
 * Creates a record for a new note in a project. The id of a record is the path
 * of its note, so this decides where the note will be created.
 */
function createDataRecord(name, project, values) {
  let folder = "";

  if (project.dataSource.kind === "folder") {
    folder = project.dataSource.config.path;
  }

  if (project.newNotesFolder) {
    folder = project.newNotesFolder;
  }

  const recordValues = Object.assign({}, values);

  if (project.dataSource.kind === "tag") {
    recordValues.tags = [project.dataSource.config.tag.replace("#", "")];
  }

  return {
    id: obsidian.normalizePath(folder + "/" + name + ".md"),
    values: recordValues,
  };
}
