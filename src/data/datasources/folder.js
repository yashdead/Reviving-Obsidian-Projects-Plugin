"use strict";

/*
 * A project made of the notes in a folder, optionally including subfolders.
 */

class FolderDataSource extends FrontMatterDataSource {
  includes(path) {
    if (this.project.dataSource.kind !== "folder") {
      return false;
    }

    if ((this.project.excludedNotes || []).includes(path)) {
      return false;
    }

    let folder = obsidian.normalizePath(this.project.dataSource.config.path);

    if (folder === "/") {
      folder = "";
    }

    const file = obsidian.normalizePath(path);

    if (!file.startsWith(folder)) {
      return false;
    }

    return this.project.dataSource.config.recursive
      ? folderContainsDeepPath(folder, file)
      : folderContainsPath(folder, file);
  }
}

/** True when the note sits directly in the folder, e.g. Work/Untitled.md. */
function folderContainsPath(folderPath, filePath) {
  const fileElements = filePath.split("/").slice(0, -1);
  const folderElements = folderPath.split("/").filter(Boolean);

  return fileElements.join("/") === folderElements.join("/");
}

/** True when the note sits in the folder or any of its subfolders. */
function folderContainsDeepPath(folderPath, filePath) {
  const fileElements = filePath.split("/").filter(Boolean);
  const folderElements = folderPath.split("/").filter(Boolean);

  if (fileElements.length <= folderElements.length) {
    return false;
  }

  return (
    fileElements.slice(0, folderElements.length).join("/") ===
    folderElements.join("/")
  );
}
