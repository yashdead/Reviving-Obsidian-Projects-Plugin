"use strict";

/*
 * A YAML subset, just large enough for Obsidian front matter.
 *
 * The original plugin depended on the `yaml` package. Front matter, however,
 * only ever uses a small part of YAML, so this file implements that part
 * directly:
 *
 *   title: Hello              plain, quoted and empty scalars
 *   done: true                booleans, numbers and null
 *   due: 2024-03-17           dates (kept as strings here, typed later)
 *   tags: [a, b]              flow sequences
 *   tags:                     block sequences
 *     - a
 *     - b
 *   meta:                     nested mappings
 *     author: Ada
 *   notes: |                  literal and folded block scalars
 *     line one
 *
 * Anything outside this subset (anchors, aliases, multiple documents, complex
 * keys, tags) is not supported: parseYaml throws, and callers surface that as a
 * record error, exactly like the original plugin did.
 */

/**
 * Parses a YAML document into a plain object.
 *
 * @param {string} text
 * @returns {object}
 * @throws {Error} When the text is not in the supported subset.
 */
function parseYaml(text) {
  const lines = splitYamlLines(preprocessYaml(text));

  const result = parseBlock(lines, 0, 0);

  return unquoteLinksDeep(result.value === null ? {} : result.value);
}

/**
 * Splits a document into the lines that carry content, dropping comments and
 * blank lines while remembering each line's indentation. Lines inside block
 * scalars are kept verbatim by parseBlockScalar, which reads from the raw
 * lines instead.
 */
function splitYamlLines(text) {
  return text.split("\n").map((raw, index) => ({
    raw,
    number: index + 1,
    indent: raw.search(/\S/),
    content: raw.trim(),
  }));
}

/** True for lines that hold no data. */
function isBlank(line) {
  return line.content === "" || line.content.startsWith("#");
}

/**
 * Parses the block starting at `index`, containing every following line
 * indented by at least `indent`. Returns the parsed value and the index of the
 * first line that no longer belongs to the block.
 */
function parseBlock(lines, index, indent) {
  let cursor = index;

  while (cursor < lines.length && isBlank(lines[cursor])) {
    cursor++;
  }

  if (cursor >= lines.length) {
    return { value: null, next: cursor };
  }

  if (lines[cursor].content.startsWith("- ") || lines[cursor].content === "-") {
    return parseSequence(lines, cursor, lines[cursor].indent);
  }

  return parseMapping(lines, cursor, indent);
}

/** Parses a block sequence: a run of lines starting with "- ". */
function parseSequence(lines, index, indent) {
  const items = [];
  let cursor = index;

  while (cursor < lines.length) {
    const line = lines[cursor];

    if (isBlank(line)) {
      cursor++;
      continue;
    }

    if (line.indent < indent) {
      break;
    }

    if (line.indent > indent || !isSequenceEntry(line)) {
      throw yamlError(line, "expected a sequence entry");
    }

    const rest = line.content.slice(1).trim();

    if (rest === "") {
      // A nested block follows on the next lines.
      const nested = parseBlock(lines, cursor + 1, indent + 1);
      items.push(nested.value);
      cursor = nested.next;
    } else if (isKeyLine(rest)) {
      // A mapping that starts on the same line as the dash. Re-read the line
      // with the dash replaced by spaces so the mapping keys line up.
      const rewritten = lines.slice();
      rewritten[cursor] = {
        raw: line.raw.replace("-", " "),
        number: line.number,
        indent: indent + 2,
        content: rest,
      };
      const nested = parseMapping(rewritten, cursor, indent + 2);
      items.push(nested.value);
      cursor = nested.next;
    } else {
      items.push(parseScalar(rest, line));
      cursor++;
    }
  }

  return { value: items, next: cursor };
}

function isSequenceEntry(line) {
  return line.content === "-" || line.content.startsWith("- ");
}

/** Parses a block mapping: a run of "key: value" lines at the same indent. */
function parseMapping(lines, index, indent) {
  const result = {};
  let cursor = index;
  let mappingIndent = null;

  while (cursor < lines.length) {
    const line = lines[cursor];

    if (isBlank(line)) {
      cursor++;
      continue;
    }

    if (mappingIndent === null) {
      mappingIndent = line.indent;
    }

    if (line.indent < mappingIndent || line.indent < indent) {
      break;
    }

    if (line.indent > mappingIndent) {
      throw yamlError(line, "unexpected indentation");
    }

    const separator = findKeySeparator(line.content);

    if (separator < 0) {
      throw yamlError(line, "expected 'key: value'");
    }

    const key = parseKey(line.content.slice(0, separator), line);
    const rest = line.content.slice(separator + 1).trim();

    if (rest === "") {
      const nested = parseNestedValue(lines, cursor + 1, mappingIndent);
      result[key] = nested.value;
      cursor = nested.next;
    } else if (rest === "|" || rest === ">" || /^[|>][-+]?$/.test(rest)) {
      const block = parseBlockScalar(lines, cursor + 1, mappingIndent, rest);
      result[key] = block.value;
      cursor = block.next;
    } else {
      result[key] = parseScalar(rest, line);
      cursor++;
    }
  }

  return { value: result, next: cursor };
}

/**
 * Parses the value of a key whose line ended after the colon: either an
 * indented block, or null when nothing indented follows.
 */
function parseNestedValue(lines, index, parentIndent) {
  let cursor = index;

  while (cursor < lines.length && isBlank(lines[cursor])) {
    cursor++;
  }

  if (cursor >= lines.length) {
    return { value: null, next: cursor };
  }

  const line = lines[cursor];

  // Sequences may be indented at the same level as their key.
  if (isSequenceEntry(line) && line.indent >= parentIndent) {
    return parseSequence(lines, cursor, line.indent);
  }

  if (line.indent > parentIndent) {
    return parseBlock(lines, cursor, line.indent);
  }

  return { value: null, next: index };
}

/**
 * Parses a literal (`|`) or folded (`>`) block scalar. Lines more indented than
 * the key belong to the scalar.
 */
function parseBlockScalar(lines, index, parentIndent, header) {
  const folded = header.startsWith(">");
  const chomp = header.slice(1);
  const collected = [];
  let cursor = index;
  let blockIndent = null;

  while (cursor < lines.length) {
    const line = lines[cursor];

    if (line.content === "") {
      collected.push("");
      cursor++;
      continue;
    }

    if (line.indent <= parentIndent) {
      break;
    }

    if (blockIndent === null) {
      blockIndent = line.indent;
    }

    collected.push(line.raw.slice(blockIndent));
    cursor++;
  }

  while (collected.length && collected[collected.length - 1] === "") {
    collected.pop();
  }

  let value = folded ? collected.join(" ") : collected.join("\n");

  if (chomp !== "-") {
    value += "\n";
  }

  return { value, next: cursor };
}

/**
 * Finds the colon that separates a key from its value, ignoring colons inside
 * quotes and inside internal links such as `[[Note: with colon]]`.
 */
function findKeySeparator(content) {
  let quote = null;
  let brackets = 0;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];

    if (quote) {
      if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "[") {
      brackets++;
    } else if (char === "]") {
      brackets--;
    } else if (char === ":" && brackets <= 0) {
      const next = content[i + 1];
      if (next === undefined || next === " ") {
        return i;
      }
    }
  }

  return -1;
}

/** True when a string looks like the start of a mapping entry. */
function isKeyLine(content) {
  return findKeySeparator(content) >= 0;
}

function parseKey(raw, line) {
  const key = raw.trim();

  if (key === "") {
    throw yamlError(line, "empty key");
  }

  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    return parseQuoted(key);
  }

  return key;
}

/** Parses a scalar: null, boolean, number, quoted string, flow collection. */
function parseScalar(raw, line) {
  const value = stripComment(raw).trim();

  if (value === "" || value === "~" || value === "null" || value === "Null") {
    return null;
  }

  if (value.startsWith('"') || value.startsWith("'")) {
    return parseQuoted(value);
  }

  if (value.startsWith("[")) {
    return parseFlowSequence(value, line);
  }

  if (value.startsWith("{")) {
    return parseFlowMapping(value, line);
  }

  if (value === "true" || value === "True" || value === "yes") {
    return true;
  }

  if (value === "false" || value === "False" || value === "no") {
    return false;
  }

  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(value)) {
    return Number(value);
  }

  return value;
}

/** Removes a trailing `# comment` from a plain scalar. */
function stripComment(raw) {
  let quote = null;

  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];

    if (quote) {
      if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "#" && (i === 0 || raw[i - 1] === " ")) {
      return raw.slice(0, i);
    }
  }

  return raw;
}

/** Parses a quoted string, resolving escape sequences in double quotes. */
function parseQuoted(value) {
  const quote = value[0];
  const end = value.lastIndexOf(quote);
  const inner = value.slice(1, end === 0 ? undefined : end);

  if (quote === "'") {
    return inner.replace(/''/g, "'");
  }

  return inner.replace(/\\(["\\/nrtb]|u[0-9a-fA-F]{4})/g, (match, escape) => {
    switch (escape[0]) {
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      case "b":
        return "\b";
      case "u":
        return String.fromCharCode(parseInt(escape.slice(1), 16));
      default:
        return escape;
    }
  });
}

/** Parses `[a, b, c]`, including nested flow collections. */
function parseFlowSequence(value, line) {
  const inner = expectWrapped(value, "[", "]", line);

  return splitFlow(inner, line).map((part) => parseScalar(part, line));
}

/** Parses `{a: 1, b: 2}`. */
function parseFlowMapping(value, line) {
  const inner = expectWrapped(value, "{", "}", line);
  const result = {};

  splitFlow(inner, line).forEach((part) => {
    const separator = findKeySeparator(part);

    if (separator < 0) {
      throw yamlError(line, "expected 'key: value' in flow mapping");
    }

    result[parseKey(part.slice(0, separator), line)] = parseScalar(
      part.slice(separator + 1),
      line
    );
  });

  return result;
}

function expectWrapped(value, open, close, line) {
  if (!value.startsWith(open) || !value.trimEnd().endsWith(close)) {
    throw yamlError(line, `unterminated ${open}${close}`);
  }

  return value.trimEnd().slice(1, -1).trim();
}

/** Splits the inside of a flow collection on top-level commas. */
function splitFlow(inner, line) {
  if (inner === "") {
    return [];
  }

  const parts = [];
  let depth = 0;
  let quote = null;
  let current = "";

  for (const char of inner) {
    if (quote) {
      current += char;
      if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === "[" || char === "{") {
      depth++;
      current += char;
    } else if (char === "]" || char === "}") {
      depth--;
      current += char;
    } else if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  if (quote) {
    throw yamlError(line, "unterminated quoted string");
  }

  parts.push(current.trim());

  return parts.filter((part) => part !== "");
}

function yamlError(line, message) {
  return new Error(`Invalid YAML on line ${line.number}: ${message}`);
}

/*
 * Internal links
 *
 * `field: [[Note]]` is a valid flow sequence in YAML, which would parse as a
 * nested list instead of a link. Obsidian solves this by quoting links before
 * parsing, then removing those quotes from the parsed strings again.
 */

/** Surrounds unquoted internal links with double quotes. */
function preprocessYaml(text) {
  const internalLinks = /("?!?\[\[.*\]\]"?)/g;

  return text
    .split("\n")
    .map((line) =>
      line.replace(internalLinks, (_match, link) =>
        link.startsWith('"') && link.endsWith('"') ? link : '"' + link + '"'
      )
    )
    .join("\n");
}

/** Turns `"[[Link]]"` back into `[[Link]]` in every parsed string. */
function unquoteLinksDeep(value) {
  if (typeof value === "string") {
    return value.replace(/"(!?\[\[.*\]\])"/g, (_match, link) => link);
  }

  if (Array.isArray(value)) {
    return value.map(unquoteLinksDeep);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, unquoteLinksDeep(item)])
    );
  }

  return value;
}

/*
 * Stringifying
 */

/**
 * Converts a value to YAML.
 *
 * @param {object} value
 * @param {"PLAIN"|"QUOTE_DOUBLE"} defaultStringType - How to write strings that
 *   don't need quoting. Mirrors the plugin's front matter preference.
 * @returns {string} YAML text, ending with a newline.
 */
function stringifyYaml(value, defaultStringType) {
  return stringifyMapping(value, 0, defaultStringType || "PLAIN");
}

function stringifyMapping(value, indent, stringType) {
  const prefix = " ".repeat(indent);

  return Object.entries(value)
    .map(([key, item]) => {
      const name = stringifyKey(key);

      if (Array.isArray(item)) {
        if (item.length === 0) {
          return `${prefix}${name}: []\n`;
        }
        return (
          `${prefix}${name}:\n` +
          item
            .map((entry) => stringifySequenceEntry(entry, indent + 2, stringType))
            .join("")
        );
      }

      if (isPlainObject(item)) {
        if (Object.keys(item).length === 0) {
          return `${prefix}${name}: {}\n`;
        }
        return (
          `${prefix}${name}:\n` + stringifyMapping(item, indent + 2, stringType)
        );
      }

      const scalar = stringifyScalar(item, stringType);

      return scalar === ""
        ? `${prefix}${name}:\n`
        : `${prefix}${name}: ${scalar}\n`;
    })
    .join("");
}

function stringifySequenceEntry(entry, indent, stringType) {
  const prefix = " ".repeat(indent) + "- ";

  if (isPlainObject(entry)) {
    const nested = stringifyMapping(entry, indent + 2, stringType);
    return prefix + nested.slice(indent + 2);
  }

  if (Array.isArray(entry)) {
    return (
      " ".repeat(indent) +
      "-\n" +
      entry
        .map((item) => stringifySequenceEntry(item, indent + 2, stringType))
        .join("")
    );
  }

  const scalar = stringifyScalar(entry, stringType);

  return scalar === "" ? `${" ".repeat(indent)}-\n` : prefix + scalar + "\n";
}

function stringifyKey(key) {
  return needsQuotes(key) ? quoteDouble(key) : key;
}

function stringifyScalar(value, stringType) {
  if (value === null || value === undefined) {
    // Obsidian writes empty values rather than "null".
    return "";
  }

  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }

  if (value instanceof Date) {
    return formatDatetime(value);
  }

  const text = String(value);

  if (text.includes("\n")) {
    return quoteDouble(text);
  }

  if (needsQuotes(text)) {
    return quoteDouble(text);
  }

  return stringType === "QUOTE_DOUBLE" ? quoteDouble(text) : text;
}

/**
 * Returns true for strings that would change meaning when written unquoted:
 * strings that look like another type, or that use YAML punctuation.
 */
function needsQuotes(text) {
  if (text === "") {
    return true;
  }

  if (/^[-?:,[\]{}#&*!|>'"%@`]/.test(text)) {
    // Internal links are the exception: Obsidian writes them unquoted.
    return !/^!?\[\[.*\]\]$/.test(text);
  }

  if (/: |\s#|\n|\t/.test(text)) {
    return true;
  }

  if (text !== text.trim()) {
    return true;
  }

  if (text.endsWith(":")) {
    return true;
  }

  return (
    /^(true|True|false|False|null|Null|~|yes|no)$/.test(text) ||
    /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)
  );
}

function quoteDouble(text) {
  const escaped = text
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");

  return `"${escaped}"`;
}

function isPlainObject(value) {
  return (
    value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date)
  );
}
