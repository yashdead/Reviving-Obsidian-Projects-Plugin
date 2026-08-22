"use strict";

/*
 * Reading and writing the YAML front matter of a note.
 *
 * Front matter is the block between the first two `---` lines of a note:
 *
 *   ---
 *   status: Doing
 *   ---
 *
 *   The body of the note.
 */

const FRONTMATTER_DELIMITER = "---";

/**
 * Locates the front matter block in a note.
 *
 * @returns {{hasFrontMatter: boolean, start: number, end: number}} `start` is
 *   the offset just after the opening delimiter, `end` the offset of the
 *   closing delimiter.
 */
function findFrontMatter(data) {
  const start = data.indexOf(FRONTMATTER_DELIMITER) + FRONTMATTER_DELIMITER.length;
  const end = data.slice(start).indexOf(FRONTMATTER_DELIMITER) + start;

  const startsWithDelimiter =
    data.slice(0, start).trim() === FRONTMATTER_DELIMITER;

  return {
    hasFrontMatter: startsWithDelimiter && end > start,
    start,
    end,
  };
}

/**
 * Returns the metadata of a note as a plain object. Notes without front matter
 * have no metadata, and return an empty object.
 *
 * @param {string} data - The full contents of the note.
 * @returns {object}
 * @throws {Error} When the front matter is not valid YAML.
 */
function decodeFrontMatter(data) {
  const { hasFrontMatter, start, end } = findFrontMatter(data);

  return hasFrontMatter ? parseYaml(data.slice(start, end)) : {};
}

/**
 * Merges `frontmatter` into the front matter of a note, and returns the updated
 * note. Existing keys are overwritten, keys that are not mentioned are left
 * alone.
 *
 * Notes that have no front matter yet get a new block at the top. When the
 * merged front matter ends up empty, the block is removed again.
 *
 * @param {string} data - The full contents of the note.
 * @param {object} frontmatter - The values to write.
 * @param {"PLAIN"|"QUOTE_DOUBLE"} defaultStringType
 * @returns {string}
 * @throws {Error} When the existing front matter is not valid YAML.
 */
function encodeFrontMatter(data, frontmatter, defaultStringType) {
  const { hasFrontMatter, start, end } = findFrontMatter(data);

  const existing = hasFrontMatter ? parseYaml(data.slice(start, end)) : {};
  const merged = Object.assign({}, existing, frontmatter);

  if (Object.entries(merged).length) {
    const yaml = stringifyYaml(merged, defaultStringType);

    return hasFrontMatter
      ? data.slice(0, start + 1) + yaml + data.slice(end)
      : FRONTMATTER_DELIMITER +
          "\n" +
          yaml +
          FRONTMATTER_DELIMITER +
          "\n\n" +
          data;
  }

  return hasFrontMatter
    ? data.slice(0, start - FRONTMATTER_DELIMITER.length) +
        data.slice(end + FRONTMATTER_DELIMITER.length + 1)
    : data;
}
