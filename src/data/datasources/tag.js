"use strict";

/*
 * A project made of the notes carrying a tag. With `hierarchy` enabled, nested
 * tags such as #book/fiction are included under #book as well.
 */

class TagDataSource extends FrontMatterDataSource {
  includes(path) {
    if (this.project.dataSource.kind !== "tag") {
      return false;
    }

    if ((this.project.excludedNotes || []).includes(path)) {
      return false;
    }

    const file = this.fileSystem.getFile(path);

    if (!file) {
      return false;
    }

    const { tag, hierarchy } = this.project.dataSource.config;
    const tags = file.readTags();

    if (!hierarchy) {
      return tags.has(tag);
    }

    for (const fileTag of tags) {
      if (fileTag.startsWith(tag)) {
        return true;
      }
    }

    return false;
  }
}
