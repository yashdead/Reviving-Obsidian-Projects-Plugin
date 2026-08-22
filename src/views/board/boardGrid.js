"use strict";

/*
 * The board itself: a row of columns, each holding a list of cards.
 *
 * Everything that moves is done with the drag and drop events of the browser:
 * cards can be dragged between and inside columns, and columns can be dragged
 * to reorder them. While a card is being dragged, a placeholder card shows
 * where it would land, which is also what the CSS of the original expects
 * (`projects--board--card-placeholder`).
 *
 * The grid draws what it is given and reports what the user did; deciding what
 * a drop means for the notes is left to the view.
 */

class BoardGrid {
  /**
   * @param {HTMLElement} containerEl
   * @param {object} handlers - Everything the board reports:
   *   onRecordClick(record)
   *   onRecordCheck(record, checked)
   *   onRecordAdd(columnName)
   *   onRecordDrop(record, columnName, records, trigger)
   *   onColumnAdd(name), onColumnRename(name, newName)
   *   onColumnDelete(name, records), onColumnCollapse(name), onColumnPin(name)
   *   onSortColumns(names)
   */
  constructor(containerEl, handlers) {
    this.containerEl = containerEl;
    this.handlers = handlers;

    // The card or column being dragged, and where a dropped card would land.
    this.dragCard = null;
    this.dragColumn = null;
    this.dropTarget = null;

    this.rootEl = el("div", { cls: "projects--board-root", parent: containerEl });
    this.boardEl = el("section", { cls: "projects--board", parent: this.rootEl });
    this.newColumnEl = el("div", { parent: this.rootEl });
  }

  /**
   * Draws the board.
   *
   * @param {object} props
   *   columns: the columns to show,
   *   columnWidth, readonly, richText,
   *   checkField: name of the boolean field shown as a checkbox, or null,
   *   includeFields: the fields shown on every card,
   *   headerField: field shown instead of the note name, or null,
   *   statusFieldError: why columns can't be added, or an empty string,
   *   context: what the cell renderers need,
   *   linkBehavior: the preference used when a card title is clicked.
   */
  render(props) {
    this.props = props;
    this.columns = props.columns;

    empty(this.boardEl);

    this.columns.forEach((column) => {
      this.boardEl.appendChild(this.renderColumn(column));
    });

    this.renderNewColumn();
  }

  /*
   * Columns.
   */

  renderColumn(column) {
    const width = this.props.columnWidth;

    const columnEl = el("section", {
      cls: ["projects--board--column", column.collapse ? "collapse" : null],
      attr: { "data-id": column.id },
      style: {
        width: `${width}px`,
        "margin-right": column.collapse ? `${40 - width}px` : "0px",
      },
    });

    columnEl.appendChild(this.renderColumnHeader(column));

    if (!column.collapse) {
      columnEl.appendChild(this.renderCardList(column));

      if (!this.props.readonly) {
        const addEl = el("span", { cls: "projects--board--add-note" });

        const button = el("button", {
          cls: "projects--button",
          on: { click: () => this.handlers.onRecordAdd(column.id) },
        });

        button.appendChild(icon("plus"));
        el("span", { text: "New note", parent: button });
        addEl.appendChild(button);
        columnEl.appendChild(addEl);
      }
    }

    this.registerColumnDrag(columnEl, column);

    return columnEl;
  }

  renderColumnHeader(column) {
    const headerEl = el("div", {
      cls: "projects--board--column--header",
      on: { dblclick: () => this.editColumnName(headerEl, column) },
    });

    const titleEl = el("span", {
      cls: column.collapse ? "collapse" : null,
      parent: headerEl,
    });

    if (this.props.richText) {
      renderMarkdown(this.props.context.component, titleEl, column.id, "");
    } else {
      titleEl.textContent = column.id;
    }

    const rightEl = el("div", { cls: "projects--board--column--right", parent: headerEl });

    if (column.collapse || this.props.checkField) {
      const checked = column.records.filter(
        (record) => !!record.values[this.props.checkField || ""]
      ).length;

      el("span", {
        cls: ["projects--flair"],
        text: this.props.checkField
          ? `${checked}/${column.records.length}`
          : String(column.records.length),
        parent: rightEl,
      });
    }

    rightEl.appendChild(
      iconButton("more-vertical", "More options", (event) =>
        this.columnMenu(headerEl, column).showAtMouseEvent(event)
      )
    );

    return headerEl;
  }

  columnMenu(headerEl, column) {
    const menu = new obsidian.Menu();

    menu.addItem((item) =>
      item
        .setTitle("Rename")
        .setIcon("edit")
        .onClick(() => this.editColumnName(headerEl, column))
    );

    menu.addItem((item) =>
      item
        .setTitle(column.collapse ? "Expand" : "Collapse")
        .setIcon(column.collapse ? "chevrons-left-right" : "chevrons-right-left")
        .onClick(() => this.handlers.onColumnCollapse(column.id))
    );

    menu.addItem((item) =>
      item
        .setTitle(column.pinned ? "Unpin" : "Pin")
        .setIcon(column.pinned ? "pin-off" : "pin")
        .onClick(() => this.handlers.onColumnPin(column.id))
    );

    if (column.id !== NO_STATUS) {
      menu.addSeparator();

      menu.addItem((item) =>
        item
          .setTitle("Delete")
          .setIcon("trash-2")
          .setWarning(true)
          .onClick(() =>
            this.handlers.onColumnDelete(column.id, column.records)
          )
      );
    }

    return menu;
  }

  /** Replaces the name of a column with a text field, until Enter or Escape. */
  editColumnName(headerEl, column) {
    if (this.props.readonly) {
      return;
    }

    const input = el("input", {
      cls: ["projects--board--column--input"],
      attr: { type: "text", value: column.id },
    });

    empty(headerEl).appendChild(input);
    input.focus();
    input.select();

    let done = false;

    const commit = () => {
      if (done) {
        return;
      }

      done = true;

      const name = input.value.trim();

      if (name && name !== column.id && this.isColumnNameFree(name)) {
        this.handlers.onColumnRename(column.id, name);
      } else {
        this.render(this.props);
      }
    };

    input.addEventListener("blur", commit);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        commit();
      }

      if (event.key === "Escape") {
        done = true;
        this.render(this.props);
      }
    });
  }

  isColumnNameFree(name) {
    return !this.columns.some((column) => column.id === name);
  }

  /** The column at the end of the board that adds a new one. */
  renderNewColumn() {
    const parent = empty(this.newColumnEl);

    if (this.props.readonly) {
      return;
    }

    const sectionEl = el("section", {
      cls: ["projects--board--column", "projects--board--new-column"],
      parent,
    });

    const startEditing = () => {
      const input = el("input", {
        cls: "projects--board--column--input",
        attr: { type: "text", placeholder: "New column" },
        parent: empty(sectionEl),
      });

      input.focus();

      const commit = () => {
        const name = input.value.trim();

        if (name && this.isColumnNameFree(name)) {
          this.handlers.onColumnAdd(name);
        } else {
          this.renderNewColumn();
        }
      };

      input.addEventListener("blur", commit);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          commit();
        }

        if (event.key === "Escape") {
          this.renderNewColumn();
        }
      });
    };

    const error = this.props.statusFieldError;

    const button = el("button", {
      cls: "projects--button",
      attr: { disabled: !!error, "aria-label": error || null },
      on: { click: () => startEditing() },
    });

    button.appendChild(icon("plus"));
    el("span", { text: "Add column", parent: button });
    sectionEl.appendChild(button);
  }

  /*
   * Cards.
   */

  renderCardList(column) {
    const listEl = el("div", {
      cls: "projects--board--card-list",
      attr: { "data-column": column.id },
    });

    column.records.forEach((record) => {
      listEl.appendChild(this.renderCard(column, record));
    });

    this.registerCardListDrop(listEl, column);

    return listEl;
  }

  renderCard(column, record) {
    const cardEl = el("article", {
      cls: "projects--board--card",
      attr: { draggable: !this.props.readonly, "data-id": record.id },
      on: { click: () => this.handlers.onRecordClick(record) },
    });

    const color = this.props.getRecordColor(record);
    const colorEl = el("div", { cls: "projects--color-item", parent: cardEl });

    if (color) {
      el("span", {
        cls: "projects--color-item--bar",
        style: { "background-color": color },
        parent: colorEl,
      });
    }

    const layoutEl = el("div", { cls: "projects--card-layout", parent: colorEl });
    const headerEl = el("div", { cls: "projects--card-header", parent: layoutEl });

    if (this.props.checkField) {
      const checkbox = el("input", {
        cls: "projects--board--card-checkbox",
        attr: { type: "checkbox" },
        parent: headerEl,
        on: {
          click: (event) => event.stopPropagation(),
          change: (event) =>
            this.handlers.onRecordCheck(record, event.currentTarget.checked),
        },
      });

      checkbox.checked = !!record.values[this.props.checkField];
    }

    if (this.props.headerField) {
      renderCardFields(headerEl, [this.props.headerField], record, this.props.context);
    } else {
      renderCardTitle(headerEl, record, {
        app: this.props.context.app,
        linkBehavior: this.props.linkBehavior,
        onEdit: this.handlers.onRecordClick,
      });
    }

    renderCardFields(layoutEl, this.props.includeFields, record, this.props.context);

    this.registerCardDrag(cardEl, column, record);

    return cardEl;
  }

  /*
   * Dragging cards.
   */

  registerCardDrag(cardEl, column, record) {
    cardEl.addEventListener("dragstart", (event) => {
      event.stopPropagation();

      this.dragCard = { record, column: column.id };

      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", record.id);
      }
    });

    cardEl.addEventListener("dragend", () => {
      this.dragCard = null;
      this.clearPlaceholder();
    });
  }

  registerCardListDrop(listEl, column) {
    listEl.addEventListener("dragover", (event) => {
      if (!this.dragCard) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      this.showPlaceholder(listEl, column, event.clientY);
    });

    listEl.addEventListener("drop", (event) => {
      if (!this.dragCard) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const drag = this.dragCard;
      const index = this.placeholderIndex(listEl, column, event.clientY);

      this.dragCard = null;
      this.clearPlaceholder();

      this.dropCard(drag, column, index);
    });
  }

  /**
   * Reports a dropped card. The column it lands in gets its new list of
   * records, and when it came from another column, that column is told which
   * records are left.
   */
  dropCard(drag, column, index) {
    const source = this.columns.find((candidate) => candidate.id === drag.column);

    const remaining = source
      ? source.records.filter((record) => record.id !== drag.record.id)
      : [];

    const target =
      column.id === drag.column
        ? remaining.slice()
        : column.records.filter((record) => record.id !== drag.record.id);

    target.splice(Math.min(index, target.length), 0, drag.record);

    if (source && source.id !== column.id) {
      this.handlers.onRecordDrop(
        drag.record,
        source.id,
        remaining,
        "removeFromColumn"
      );
    }

    this.handlers.onRecordDrop(drag.record, column.id, target, "addToColumn");
  }

  /** Where in the column the dragged card would land. */
  placeholderIndex(listEl, column, clientY) {
    const cards = Array.from(
      listEl.querySelectorAll(".projects--board--card:not(.projects--board--card-placeholder)")
    );

    const dragged = this.dragCard ? this.dragCard.record.id : null;

    let index = 0;

    cards.forEach((cardEl) => {
      if (cardEl.getAttribute("data-id") === dragged && column.id === this.dragCard.column) {
        return;
      }

      const box = cardEl.getBoundingClientRect();

      if (clientY > box.top + box.height / 2) {
        index++;
      }
    });

    return index;
  }

  /** Shows where the dragged card would land. */
  showPlaceholder(listEl, column, clientY) {
    const index = this.placeholderIndex(listEl, column, clientY);

    if (!this.placeholderEl) {
      this.placeholderEl = el("article", {
        cls: ["projects--board--card", "projects--board--card-placeholder"],
      });
    }

    if (
      this.dropTarget &&
      this.dropTarget.column === column.id &&
      this.dropTarget.index === index
    ) {
      return;
    }

    this.dropTarget = { column: column.id, index };

    const cards = Array.from(
      listEl.querySelectorAll(".projects--board--card:not(.projects--board--card-placeholder)")
    ).filter(
      (cardEl) =>
        !(
          this.dragCard &&
          this.dragCard.column === column.id &&
          cardEl.getAttribute("data-id") === this.dragCard.record.id
        )
    );

    listEl.insertBefore(this.placeholderEl, cards[index] || null);
  }

  clearPlaceholder() {
    if (this.placeholderEl && this.placeholderEl.parentElement) {
      this.placeholderEl.remove();
    }

    this.dropTarget = null;
  }

  /*
   * Dragging columns.
   */

  registerColumnDrag(columnEl, column) {
    if (this.props.readonly) {
      return;
    }

    const headerEl = columnEl.firstElementChild;

    if (headerEl) {
      headerEl.setAttribute("draggable", "true");
    }

    columnEl.addEventListener("dragstart", (event) => {
      // Only a drag that started on the header moves the whole column.
      if (this.dragCard) {
        return;
      }

      this.dragColumn = column.id;

      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", column.id);
      }
    });

    columnEl.addEventListener("dragover", (event) => {
      if (!this.dragColumn || this.dragColumn === column.id) {
        return;
      }

      event.preventDefault();
      columnEl.classList.add("is-drop-target");
    });

    columnEl.addEventListener("dragleave", () => {
      columnEl.classList.remove("is-drop-target");
    });

    columnEl.addEventListener("drop", (event) => {
      if (!this.dragColumn || this.dragColumn === column.id) {
        return;
      }

      event.preventDefault();
      columnEl.classList.remove("is-drop-target");

      const names = this.columns.map((candidate) => candidate.id);
      const from = names.indexOf(this.dragColumn);
      const to = names.indexOf(column.id);

      this.dragColumn = null;

      if (from < 0 || to < 0) {
        return;
      }

      names.splice(to, 0, names.splice(from, 1)[0]);

      this.handlers.onSortColumns(names);
    });

    columnEl.addEventListener("dragend", () => {
      this.dragColumn = null;
      columnEl.classList.remove("is-drop-target");
    });
  }
}
