"use strict";

/*
 * Small string and identifier helpers.
 */

/**
 * Returns a random identifier in the UUID v4 format, used for project and view
 * ids. Obsidian runs on Electron, so crypto.randomUUID is always available; the
 * fallback keeps the function usable in plain test environments.
 */
function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }

  const hex = "0123456789abcdef";
  let result = "";

  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      result += "-";
    } else if (i === 14) {
      result += "4";
    } else {
      const value = Math.floor(Math.random() * 16);
      result += hex[i === 19 ? (value & 0x3) | 0x8 : value];
    }
  }

  return result;
}

/** Returns true for values that are neither null nor undefined. */
function notEmpty(value) {
  return value !== null && value !== undefined;
}

/** The file name of a path, without folders or extension. */
function baseName(path) {
  const withoutFolders = path.slice(path.lastIndexOf("/") + 1);
  const dot = withoutFolders.lastIndexOf(".");
  return dot > 0 ? withoutFolders.slice(0, dot) : withoutFolders;
}

/**
 * The "name" field of a record holds an internal link of the form
 * `[[path/to/note.md|Note]]`. This returns the display part of such a link, or
 * the original value when it is not a link.
 */
function displayName(value) {
  if (typeof value !== "string") {
    return "";
  }

  const match = value.match(/^\[\[(.*?)\|(.*?)\]\]$/);

  return match ? match[2] : value;
}

/**
 * The link target of a `[[target|display]]` link, or null when the value is not
 * a link.
 */
function linkTarget(value) {
  if (typeof value !== "string") {
    return null;
  }

  const withAlias = value.match(/^\[\[(.*?)\|(.*?)\]\]$/);
  if (withAlias) {
    return withAlias[1];
  }

  const plain = value.match(/^\[\[(.*?)\]\]$/);

  return plain ? plain[1] : null;
}

/**
 * Returns `name`, or `name 1`, `name 2`, ... until the result is not taken.
 */
function nextUniqueName(name, taken) {
  if (!taken.includes(name)) {
    return name;
  }

  let counter = 1;
  while (taken.includes(`${name} ${counter}`)) {
    counter++;
  }

  return `${name} ${counter}`;
}
