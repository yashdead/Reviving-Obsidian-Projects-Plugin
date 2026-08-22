"use strict";

/*
 * The cards of the board: a title, and below it the values of the fields the
 * view is configured to include.
 *
 * Values are drawn by the same renderers as the cells of the table, so that a
 * date, a checkbox or a list of tags looks the same wherever it is shown.
 */

/**
 * Draws the fields of a record, each with its name above the value. Fields
 * without a value are skipped, the way the original did.
 *
 * @param {HTMLElement} parent
 * @param {Array<object>} fields
 * @param {object} record
 * @param {object} context - The context the cell renderers need. Its
 *   `sourcePath` is set to the note the values belong to.
 */
function renderCardFields(parent, fields, record, context) {
  fields.forEach((field) => {
    const value = record.values[field.name];

    if (isEmptyValue(value)) {
      return;
    }

    const fieldEl = el("div", { cls: "projects--card-field", parent });

    el("div", {
      cls: "setting-item-description",
      text: field.name,
      parent: fieldEl,
    });

    renderCardValue(fieldEl, field, value, record, context);
  });
}

/** Draws a single value of a card, read-only. */
function renderCardValue(parent, field, value, record, context) {
  const column = Object.assign({}, field, {
    field: field.name,
    editable: false,
  });

  renderCellValue(
    parent,
    column,
    value,
    Object.assign({}, context, { sourcePath: record.id, onChange: () => {} })
  );
}

/**
 * Draws the title of a card as an internal link to the note. Clicking the link
 * either opens the note or the editing dialog, depending on the link behavior
 * in the preferences; a modifier click does the opposite.
 *
 * @param {HTMLElement} parent
 * @param {object} record
 * @param {object} options - { app, linkBehavior, onEdit }
 */
function renderCardTitle(parent, record, options) {
  const path = record.values["path"];

  const link = el("a", {
    cls: "internal-link",
    text: baseName(isString(path) ? path : record.id),
    attr: { href: record.id, "data-href": record.id },
    parent,
  });

  link.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();

    const newLeaf = event.button === 1 || event.ctrlKey || event.metaKey;
    const openEditor =
      (options.linkBehavior === "open-editor") !== newLeaf;

    if (openEditor) {
      options.onEdit(record);
    } else {
      options.app.workspace.openLinkText(record.id, record.id, true);
    }
  });

  link.addEventListener("mouseover", (event) => {
    options.app.workspace.trigger("hover-link", {
      event,
      source: "projects",
      hoverParent: parent,
      targetEl: link,
      linktext: record.id,
      sourcePath: record.id,
    });
  });

  return link;
}
