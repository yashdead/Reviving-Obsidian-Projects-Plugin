"use strict";

/*
 * The cover image of a card.
 *
 * A cover is a text field holding a link to an image: a wiki link, a Markdown
 * link, or a plain path or URL. The link is resolved against the vault, since
 * an image inside the vault can only be shown through the resource path
 * Obsidian hands out for it.
 */

const WIKI_LINK_PATTERN = /^!?\[\[(.*?)(?:\|(.*?))?\]\]$/;
const MARKDOWN_LINK_PATTERN = /^!?\[([^[]*)\]\((.*)\)$/;

/** Extensions that are shown as a cover image. */
const COVER_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "bmp", "svg", "webp"];

/**
 * Splits a link into what it points at and what it is called. Embeds (`![[…]]`)
 * are treated as links.
 *
 * @returns {{linkText: string, displayName: string}|null} null when the value
 *   is not a link.
 */
function parseObsidianLink(link) {
  const wikiLink = link.match(WIKI_LINK_PATTERN);

  if (wikiLink) {
    return { linkText: wikiLink[1] || "", displayName: wikiLink[2] || "" };
  }

  const markdownLink = link.match(MARKDOWN_LINK_PATTERN);

  if (markdownLink) {
    return {
      linkText: markdownLink[2] || "",
      displayName: markdownLink[1] || "",
    };
  }

  return null;
}

/**
 * The address the cover image of a record can be loaded from.
 *
 * @param {object} app
 * @param {object} record
 * @param {object} [coverField] - The field configured as the cover.
 * @returns {string|null} null when there is no cover, or when it points at
 *   something that isn't an image in the vault.
 */
function getCoverRealPath(app, record, coverField) {
  if (!coverField) {
    return null;
  }

  const value = record.values[coverField.name];

  if (!isString(value) || value === "") {
    return null;
  }

  const link = parseObsidianLink(value);
  const linkText = link ? link.linkText : value;

  if (linkText.startsWith("http://") || linkText.startsWith("https://")) {
    return linkText;
  }

  const file = app.metadataCache.getFirstLinkpathDest(linkText, "");

  if (file && COVER_EXTENSIONS.includes(file.extension)) {
    return app.vault.getResourcePath(file);
  }

  return null;
}
