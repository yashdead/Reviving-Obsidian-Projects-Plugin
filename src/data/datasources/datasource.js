"use strict";

/*
 * A data source decides which notes belong to a project, and turns them into a
 * data frame. Each kind of project (folder, tag) has its own subclass.
 */

class DataSource {
  /**
   * @param {object} project - The project definition.
   * @param {object} preferences - The plugin preferences.
   */
  constructor(project, preferences) {
    this.project = project;
    this.preferences = preferences;
  }

  /** Returns a data frame with every record in the project. */
  async queryAll() {
    throw new Error("not implemented");
  }

  /** Returns a data frame with a single record, for one note. */
  async queryOne(_file, _fields) {
    throw new Error("not implemented");
  }

  /** Returns whether the note at `path` belongs to this project. */
  includes(_path) {
    return false;
  }

  /**
   * Read-only sources produce records that can't be written back, because the
   * original field names are unknown.
   */
  readonly() {
    return false;
  }
}

/** Creates the data source a project is configured to use. */
function createDataSource(fileSystem, project, preferences) {
  switch (project.dataSource.kind) {
    case "tag":
      return new TagDataSource(fileSystem, project, preferences);
    default:
      return new FolderDataSource(fileSystem, project, preferences);
  }
}
