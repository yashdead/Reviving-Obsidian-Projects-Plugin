"use strict";

/*
 * The shared behaviour of every data source that reads its data from note front
 * matter. Subclasses only decide which notes are included.
 */

class FrontMatterDataSource extends DataSource {
  constructor(fileSystem, project, preferences) {
    super(project, preferences);
    this.fileSystem = fileSystem;
  }

  async queryAll() {
    const files = this.fileSystem
      .getAllFiles()
      .filter((file) => this.includes(file.path));

    if (files.length > this.preferences.projectSizeLimit) {
      throw new TooManyNotesError(
        files.length,
        this.preferences.projectSizeLimit
      );
    }

    return this.queryFiles(files);
  }

  async queryOne(file, fields) {
    return this.queryFiles([file], fields);
  }

  /**
   * Reads a set of notes into a data frame.
   *
   * @param {Array<VaultFile>} files
   * @param {Array<object>} [predefinedFields] - Fields whose type is already
   *   known from a previous query, so that reading a single note doesn't change
   *   the type of a column.
   */
  async queryFiles(files, predefinedFields) {
    const records = [];
    const errors = [];

    await Promise.all(
      files.map(async (file) => {
        try {
          records.push(await this.readRecord(file));
        } catch (error) {
          errors.push(new RecordError(file.path, error));
        }
      })
    );

    let fields = this.sortFields(detectSchema(records));

    // Field settings configured by the user win over the detected ones, except
    // for properties the detection is authoritative about.
    Object.entries(this.project.fieldConfig || {}).forEach(([name, config]) => {
      fields = fields.map((field) =>
        field.name !== name
          ? field
          : Object.assign({}, field, {
              typeConfig: Object.assign({}, config, field.typeConfig),
            })
      );
    });

    (predefinedFields || []).forEach((predefined) => {
      fields = fields.map((field) =>
        field.name !== predefined.name
          ? field
          : Object.assign({}, field, { type: predefined.type })
      );
    });

    return { fields, records: parseRecords(records, fields), errors };
  }

  /**
   * Reads one note into a record. Besides the front matter, every record gets
   * two derived values: the `path` of the note, and its `name` as an internal
   * link so that views can render it as a clickable title.
   */
  async readRecord(file) {
    const values = decodeFrontMatter(await file.read());

    const defined = Object.fromEntries(
      Object.entries(values).filter(([, value]) => value !== undefined)
    );

    return {
      id: file.path,
      values: Object.assign(defined, {
        path: file.path,
        name: `[[${file.path}|${file.basename}]]`,
      }),
    };
  }

  /** Puts `name` and `path` first, then sorts the rest by name. */
  sortFields(fields) {
    return fields.slice().sort((a, b) => {
      if (a.name === "name" || a.name === "path") {
        return -1;
      }

      if (b.name === "name" || b.name === "path") {
        return 1;
      }

      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
  }
}

/**
 * Detects the fields of a set of records, and marks the two derived fields as
 * such so that views don't offer to edit them.
 */
function detectSchema(records) {
  return detectFields(records).map((field) => {
    if (field.name === "name") {
      return Object.assign({}, field, {
        derived: true,
        typeConfig: Object.assign({ richText: true }, field.typeConfig),
      });
    }

    if (field.name === "path") {
      return Object.assign({}, field, { derived: true });
    }

    return field;
  });
}
