"use strict";

/*
 * Access to the vault.
 *
 * Everything that reads or writes notes goes through these two classes, so the
 * rest of the plugin never touches the Obsidian vault API directly.
 */

/** A single Markdown note. */
class VaultFile {
  /**
   * @param {import("obsidian").TFile} file
   * @param {import("obsidian").App} app
   */
  constructor(file, app) {
    this.file = file;
    this.app = app;
  }

  /** The file name without folders or extension, e.g. "Untitled". */
  get basename() {
    return this.file.basename;
  }

  /** The path relative to the vault root, e.g. "Work/Untitled.md". */
  get path() {
    return this.file.path;
  }

  read() {
    return this.app.vault.read(this.file);
  }

  write(content) {
    return this.app.vault.modify(this.file, content);
  }

  delete() {
    return this.app.vault.trash(this.file, true);
  }

  /** Every tag on the note, both inline and in the front matter. */
  readTags() {
    const cache = this.app.metadataCache.getFileCache(this.file);

    if (!cache) {
      return new Set();
    }

    const tags = new Set();

    (cache.tags || []).forEach((tag) => tags.add(tag.tag));

    parseFrontMatterTags(cache.frontmatter && cache.frontmatter["tags"]).forEach(
      (tag) => tags.add(tag)
    );
    parseFrontMatterTags(cache.frontmatter && cache.frontmatter["tag"]).forEach(
      (tag) => tags.add(tag)
    );

    return tags;
  }

  /** The front matter of the note as a plain object. */
  async readValues() {
    try {
      return decodeFrontMatter(await this.read());
    } catch (error) {
      return {};
    }
  }

  /** Merges `values` into the front matter of the note. */
  async writeValues(values, defaultStringType) {
    const data = await this.read();

    await this.write(encodeFrontMatter(data, values, defaultStringType));
  }
}

/** The vault, as a flat collection of Markdown notes. */
class VaultFileSystem {
  /** @param {import("obsidian").App} app */
  constructor(app) {
    this.app = app;
  }

  async create(path, content) {
    const file = await this.app.vault.create(
      obsidian.normalizePath(path),
      content
    );

    return new VaultFile(file, this.app);
  }

  /** Returns the note at `path`, or null when there is no such note. */
  getFile(path) {
    const file = this.app.vault.getAbstractFileByPath(
      obsidian.normalizePath(path)
    );

    if (file instanceof obsidian.TFile && file.extension === "md") {
      return new VaultFile(file, this.app);
    }

    return null;
  }

  /** Every Markdown note in the vault. */
  getAllFiles() {
    return this.app.vault
      .getMarkdownFiles()
      .map((file) => new VaultFile(file, this.app));
  }
}

/**
 * Watches the vault and calls back on changes. Registering through the plugin
 * makes Obsidian clean the listeners up when the plugin unloads.
 */
class VaultWatcher {
  /** @param {import("obsidian").Plugin} plugin */
  constructor(plugin) {
    this.plugin = plugin;
  }

  onCreate(callback) {
    this._onVault("create", callback);
  }

  onDelete(callback) {
    this._onVault("delete", callback);
  }

  onRename(callback) {
    this.plugin.registerEvent(
      this.plugin.app.vault.on("rename", (file, oldPath) => {
        if (isMarkdownFile(file)) {
          callback(new VaultFile(file, this.plugin.app), oldPath);
        }
      })
    );
  }

  /** Fires when the metadata cache picked up a change to a note. */
  onChange(callback) {
    this.plugin.registerEvent(
      this.plugin.app.metadataCache.on("changed", (file) => {
        if (isMarkdownFile(file)) {
          callback(new VaultFile(file, this.plugin.app));
        }
      })
    );
  }

  _onVault(event, callback) {
    this.plugin.registerEvent(
      this.plugin.app.vault.on(event, (file) => {
        if (isMarkdownFile(file)) {
          callback(new VaultFile(file, this.plugin.app));
        }
      })
    );
  }
}

function isMarkdownFile(file) {
  return file instanceof obsidian.TFile && file.extension === "md";
}

/** Normalizes the `tags` and `tag` front matter properties to `#tag` form. */
function parseFrontMatterTags(property) {
  if (typeof property === "string") {
    return property.split(",").map((tag) => "#" + tag.trim());
  }

  if (Array.isArray(property)) {
    return property.filter(notEmpty).map((tag) => "#" + String(tag));
  }

  return [];
}
