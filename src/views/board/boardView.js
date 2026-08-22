"use strict";

/*
 * The board view.
 *
 * Wires the board to the project: it groups the records into columns, saves the
 * settings of the view, and turns what the user did on the board into changes
 * to the notes. Dragging a card to another column writes the name of the column
 * to the status field of the note; dragging it within a column stores the new
 * order, either in the config of the view or, when the view configures an order
 * sync field, in a number field of the notes.
 */

class BoardView extends ProjectView {
  getViewType() {
    return "board";
  }

  getDisplayName() {
    return "Board";
  }

  getIcon() {
    return "columns";
  }

  async onOpen(props) {
    this.props = props;
    this.config = props.config || {};

    const containerEl = empty(props.contentEl);
    containerEl.classList.add("projects--board-view");

    this.optionsEl = el("div", {
      cls: "projects--board-options",
      parent: containerEl,
    });

    this.contentEl = el("div", {
      cls: "projects--board-content",
      parent: containerEl,
    });

    this.grid = new BoardGrid(this.contentEl, this.gridHandlers());
  }

  async onData(result) {
    this.frame = result.data;
    this.hasSort = result.hasSort;
    this.hasFilter = result.hasFilter;

    this.fields = this.frame.fields;
    this.groupByField = getFieldByName(this.fields, this.config.groupByField);
    this.orderSyncField = getFieldByName(this.fields, this.config.orderSyncField);

    const includeFields = this.config.includeFields || [];

    this.grid.render({
      columns: getBoardColumns(
        this.frame.records,
        this.config.columns || {},
        this.groupByField,
        this.orderSyncField,
        !this.hasSort
      ),
      columnWidth: this.config.columnWidth || DEFAULT_BOARD_COLUMN_WIDTH,
      readonly: this.props.readonly,
      richText: !!(
        this.groupByField && (this.groupByField.typeConfig || {}).richText
      ),
      checkField: getFieldByName(this.fields, this.config.checkField)
        ? this.config.checkField
        : null,
      includeFields: this.fields.filter((field) =>
        includeFields.includes(field.name)
      ),
      headerField: getFieldByName(this.fields, this.config.headerField),
      statusFieldError: this.statusFieldError(),
      linkBehavior: (this.props.preferences || {}).linkBehavior,
      getRecordColor: (record) => this.props.getRecordColor(record),
      context: {
        app: this.props.app,
        component: this.props.component,
        clockFormat: (this.props.preferences.locale || {}).clockFormat,
      },
    });

    this.renderOptions();
  }

  /** Why columns can't be added, if they can't. */
  statusFieldError() {
    if (!this.groupByField) {
      return "Select a status field to add columns.";
    }

    if (this.groupByField.derived) {
      return "Columns can't be added for a derived status field.";
    }

    return "";
  }

  /*
   * The options bar above the board.
   */

  renderOptions() {
    const optionsEl = empty(this.optionsEl);

    const statusFields = getFieldsByType(
      this.fields,
      DataFieldType.String,
      DataFieldType.Number
    );

    optionsEl.appendChild(
      this.fieldSelect("Status", statusFields, this.config.groupByField, (name) => {
        // The stored columns belong to the previous field, so they are dropped.
        const config = Object.assign({}, this.config);
        delete config.columns;
        delete config.groupByField;

        if (name) {
          config.groupByField = name;
        }

        this.saveConfig(config);
      })
    );

    optionsEl.appendChild(
      this.fieldSelect(
        "Check",
        getFieldsByType(this.fields, DataFieldType.Boolean),
        this.config.checkField,
        (name) => this.updateConfig("checkField", name || null)
      )
    );

    optionsEl.appendChild(
      textButton("Include fields", (event) => {
        const menu = new obsidian.Menu();
        const included = this.config.includeFields || [];

        this.fields.forEach((field) => {
          menu.addItem((item) =>
            item
              .setTitle(field.name)
              .setIcon(fieldIcon(field))
              .setChecked(included.includes(field.name))
              .onClick(() => this.toggleIncludedField(field.name))
          );
        });

        menu.showAtMouseEvent(event);
      })
    );

    optionsEl.appendChild(
      iconButton("settings", "Board settings", () => {
        new BoardSettingsModal(
          this.props.app,
          this.config,
          this.fields,
          (config) => this.saveConfig(config)
        ).open();
      })
    );
  }

  /** A labelled dropdown of field names, with an empty option. */
  fieldSelect(label, fields, value, onChange) {
    const wrapperEl = el("label", { cls: "projects--board-option" });

    el("span", { text: label, parent: wrapperEl });

    const options = [{ label: "None", value: "" }].concat(
      fields.map((field) => ({ label: field.name, value: field.name }))
    );

    wrapperEl.appendChild(select(options, value || "", onChange));

    return wrapperEl;
  }

  toggleIncludedField(name) {
    const included = new Set(this.config.includeFields || []);

    if (included.has(name)) {
      included.delete(name);
    } else {
      included.add(name);
    }

    this.updateConfig("includeFields", Array.from(included));
  }

  /*
   * Saving the settings of this view.
   */

  saveConfig(config) {
    this.config = config;
    this.props.saveConfig(config);
  }

  updateConfig(key, value) {
    const config = Object.assign({}, this.config);

    if (value === null || value === undefined) {
      delete config[key];
    } else {
      config[key] = value;
    }

    this.saveConfig(config);
  }

  /** Stores the order of the columns as a weight per column. */
  saveColumnOrder(names, changes) {
    const columns = {};

    names.forEach((name, index) => {
      columns[name] = Object.assign(
        {},
        (this.config.columns || {})[name],
        { weight: index },
        (changes || {})[name]
      );
    });

    this.saveConfig(Object.assign({}, this.config, { columns }));
  }

  /** Stores the options of the status field, which are the pinned columns. */
  saveStatusFieldOptions(options) {
    if (!this.groupByField) {
      return;
    }

    this.props.saveProjectFieldConfig(
      this.groupByField.name,
      this.fields.map((field) => field.name),
      Object.assign({}, this.groupByField.typeConfig, { options })
    );
  }

  statusFieldOptions() {
    return ((this.groupByField || {}).typeConfig || {}).options || [];
  }

  /*
   * What the board reports.
   */

  gridHandlers() {
    return {
      onRecordClick: (record) => {
        new EditNoteModal(this.props.app, this.fields, record, (updated) =>
          this.props.viewApi.updateRecord(updated, this.fields)
        ).open();
      },

      onRecordCheck: (record, checked) => {
        this.props.viewApi.updateRecord(
          updateRecordValues(record, { [this.config.checkField]: checked }),
          this.fields
        );
      },

      onRecordAdd: (columnName) => {
        new CreateNoteModal(
          this.props.app,
          this.props.project,
          (name, templatePath) => {
            const values = {};

            if (this.groupByField && columnName !== NO_STATUS) {
              values[this.groupByField.name] = columnName;
            }

            this.props.viewApi.addRecord(
              createDataRecord(name, this.props.project, values),
              this.fields,
              templatePath
            );
          }
        ).open();
      },

      onRecordDrop: (record, columnName, records, trigger) =>
        this.dropRecord(record, columnName, records, trigger),

      onSortColumns: (names) => {
        const options = this.statusFieldOptions();

        if (options.length) {
          this.saveStatusFieldOptions(
            options
              .slice()
              .sort((left, right) => names.indexOf(left) - names.indexOf(right))
          );
        }

        this.saveColumnOrder(names);
      },

      onColumnAdd: (name) => {
        if (!this.groupByField) {
          return;
        }

        this.saveStatusFieldOptions(this.statusFieldOptions().concat(name));

        this.saveColumnOrder(
          this.grid.columns.map((column) => column.id).concat(name)
        );
      },

      onColumnRename: async (oldName, newName) => {
        if (!this.groupByField) {
          return;
        }

        const records = (
          this.grid.columns.find((column) => column.id === oldName) || {
            records: [],
          }
        ).records;

        await this.props.viewApi.updateRecords(
          records.map((record) =>
            updateRecordValues(record, { [this.groupByField.name]: newName })
          ),
          this.fields
        );

        const options = this.statusFieldOptions();

        if (options.includes(oldName)) {
          this.saveStatusFieldOptions(
            options.map((option) => (option === oldName ? newName : option))
          );
        }

        this.saveColumnOrder(
          this.grid.columns.map((column) =>
            column.id === oldName ? newName : column.id
          )
        );
      },

      onColumnDelete: async (name, records) => {
        if (!this.groupByField) {
          return;
        }

        // Deleting a column only clears the status of its notes.
        await this.props.viewApi.updateRecords(
          records.map((record) =>
            updateRecordValues(record, { [this.groupByField.name]: null })
          ),
          this.fields
        );

        this.saveStatusFieldOptions(
          this.statusFieldOptions().filter((option) => option !== name)
        );

        this.saveColumnOrder(
          this.grid.columns
            .map((column) => column.id)
            .filter((column) => column !== name)
        );
      },

      onColumnCollapse: (name) => {
        const columns = Object.assign({}, this.config.columns);

        columns[name] = Object.assign({}, columns[name], {
          collapse: !(columns[name] || {}).collapse,
        });

        this.saveConfig(Object.assign({}, this.config, { columns }));
      },

      onColumnPin: (name) => {
        const options = this.statusFieldOptions();

        if (options.includes(name)) {
          this.saveStatusFieldOptions(
            options.filter((option) => option !== name)
          );
          return;
        }

        // Pinned columns keep the order they have on the board.
        this.saveStatusFieldOptions(
          this.grid.columns
            .map((column) => column.id)
            .filter((column) => options.includes(column) || column === name)
        );
      },
    };
  }

  /**
   * Applies a dropped card.
   *
   * The order of the cards of a column is stored in the config of the view. When
   * a filter or a sort is active the board only shows part of the records, or
   * shows them in another order, so the stored order is used as the base and the
   * dragged record is inserted into it instead of replacing it.
   */
  dropRecord(record, columnName, records, trigger) {
    let updated = record;

    if (trigger === "addToColumn" && this.groupByField) {
      updated = updateRecordValues(record, {
        [this.groupByField.name]: columnName === NO_STATUS ? null : columnName,
      });
    }

    let fromConfig = false;

    if (this.hasSort || this.hasFilter) {
      const merged = this.mergeWithStoredOrder(
        columnName,
        updated,
        records,
        trigger
      );

      if (merged) {
        records = merged;
        fromConfig = true;
      }
    }

    const columns = Object.assign({}, this.config.columns);

    columns[columnName] = Object.assign({}, columns[columnName], {
      records: records.map((entry) => entry.id),
    });

    this.saveConfig(Object.assign({}, this.config, { columns }));

    // Removing a record from a column needs no writes: the order of the
    // remaining records is unchanged, and the status field is written when the
    // record is added to the other column.
    if (trigger === "removeFromColumn") {
      return;
    }

    this.props.viewApi.updateRecords(
      this.recordsToUpdate(updated, records, fromConfig),
      this.fields
    );
  }

  /**
   * The records to write. Normally only the dragged one, but when an order sync
   * field is configured, every record of the column whose position changed.
   */
  recordsToUpdate(record, records, fromConfig) {
    const syncField = this.orderSyncField && this.orderSyncField.name;

    if (!syncField || (this.hasSort && !fromConfig)) {
      return [record];
    }

    const updates = [];

    records.forEach((entry, index) => {
      if (entry.id === record.id) {
        updates.push(updateRecordValues(record, { [syncField]: index }));
      } else if (entry.values[syncField] !== index) {
        updates.push(updateRecordValues(entry, { [syncField]: index }));
      }
    });

    return updates;
  }

  /**
   * Inserts a dragged record into the order stored for a column, so that a drop
   * on a filtered or sorted board doesn't lose the records that are not shown.
   * Returns null when the column has no stored order to merge with.
   */
  mergeWithStoredOrder(columnName, record, records, trigger) {
    const storedIds = ((this.config.columns || {})[columnName] || {}).records;

    if (!storedIds) {
      return null;
    }

    const stored = storedIds
      .map((id) => this.props.getRecord(id))
      .filter(notEmpty);

    const storedIndex = stored.findIndex((entry) => entry.id === record.id);

    if (storedIndex !== -1 && (trigger === "removeFromColumn" || !this.hasSort)) {
      stored.splice(storedIndex, 1);
    }

    if (trigger === "addToColumn") {
      if (this.hasSort) {
        if (storedIndex === -1) {
          stored.push(record);
        }
      } else {
        stored.splice(
          this.insertPosition(stored, records, record),
          0,
          record
        );
      }
    }

    // The stored order can be out of date, so anything it doesn't mention is
    // kept at the end.
    return stored.concat(
      records.filter(
        (entry) =>
          entry.id !== record.id && !stored.some((known) => known.id === entry.id)
      )
    );
  }

  /**
   * Where a record dropped on a filtered board belongs in the stored order:
   * after the card it was dropped below, or before the card it was dropped
   * above, whichever of the two the stored order knows.
   */
  insertPosition(stored, records, record) {
    const index = records.findIndex((entry) => entry.id === record.id);
    const before = records[index - 1];
    const after = records[index + 1];

    if (before) {
      const beforeIndex = stored.findIndex((entry) => entry.id === before.id);

      if (beforeIndex !== -1) {
        return beforeIndex + 1;
      }
    }

    if (after) {
      const afterIndex = stored.findIndex((entry) => entry.id === after.id);

      if (afterIndex !== -1) {
        return afterIndex;
      }
    }

    return stored.length;
  }
}
