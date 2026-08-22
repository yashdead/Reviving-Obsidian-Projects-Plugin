"use strict";

/*
 * The table view.
 *
 * Wires the grid to the project: it turns the data frame into columns and rows,
 * saves the presentation settings of the view, and opens the dialogs for the
 * actions the grid reports.
 */

class TableView extends ProjectView {
  getViewType() {
    return "table";
  }

  getDisplayName() {
    return "Table";
  }

  getIcon() {
    return "table";
  }

  async onOpen(props) {
    this.props = props;
    this.config = props.config || {};

    const containerEl = empty(props.contentEl);
    containerEl.classList.add("projects--table-view");

    this.headerEl = el("div", {
      cls: "projects--table-header",
      parent: containerEl,
    });

    this.contentEl = el("div", {
      cls: "projects--table-content",
      parent: containerEl,
    });

    this.gridEl = el("div", { parent: this.contentEl });
    this.grid = new DataGrid(this.gridEl, this.gridHandlers());

    this.addFieldEl = el("div", {
      cls: "projects--add-field",
      parent: this.contentEl,
      on: { click: () => this.appendField() },
    });

    this.addFieldEl.appendChild(icon("plus"));
    el("span", { text: "Add field", parent: this.addFieldEl });
  }

  async onData(result) {
    this.frame = result.data;

    this.fields = sortFields(this.frame.fields, this.config.orderFields || []);
    this.columns = buildColumns(this.fields, this.config.fieldConfig || {});

    const records = orderRecords(this.frame.records, this.config.orderRecords);

    this.grid.render({
      columns: this.columns,
      rows: records.map((record) => ({ rowId: record.id, row: record.values })),
      readonly: this.props.readonly,
      context: {
        app: this.props.app,
        component: this.props.component,
        clockFormat: (this.props.preferences.locale || {}).clockFormat,
      },
      colorModel: (rowId) => {
        const record = this.frame.records.find(
          (candidate) => candidate.id === rowId
        );

        return record ? this.props.getRecordColor(record) : null;
      },
    });

    this.addFieldEl.style.display = this.props.readonly ? "none" : "";

    this.renderHideFields();
  }

  /** The menu in the header that shows and hides fields. */
  renderHideFields() {
    const headerEl = empty(this.headerEl);

    const button = textButton("Hide fields", (event) => {
      const menu = new obsidian.Menu();

      this.columns.forEach((column) => {
        menu.addItem((item) =>
          item
            .setTitle(column.field)
            .setIcon(column.hide ? "eye-off" : "eye")
            .setChecked(!column.hide)
            .onClick(() => this.setFieldVisibility(column.field, !!column.hide))
        );
      });

      menu.showAtMouseEvent(event);
    });

    headerEl.appendChild(button);
  }

  /*
   * Saving the settings of this view. Each of these produces a new config and
   * hands it to the plugin, which persists it and redraws the view.
   */

  saveConfig(config) {
    this.config = config;
    this.props.saveConfig(config);
  }

  updateFieldConfig(field, changes) {
    const fieldConfig = Object.assign({}, this.config.fieldConfig);

    fieldConfig[field] = Object.assign({}, fieldConfig[field], changes);

    this.saveConfig(Object.assign({}, this.config, { fieldConfig }));
  }

  setFieldVisibility(field, visible) {
    this.updateFieldConfig(field, { hide: !visible });
  }

  /** Forgets the settings of a field that no longer exists. */
  deleteFieldConfig(field) {
    const fieldConfig = Object.assign({}, this.config.fieldConfig);
    delete fieldConfig[field];

    this.saveConfig(
      Object.assign({}, this.config, {
        fieldConfig,
        orderFields: this.fields
          .map((existing) => existing.name)
          .filter((name) => name !== field),
      })
    );
  }

  /** Moves the settings of a field to its new name. */
  renameFieldConfig(newName, oldName) {
    const fieldConfig = Object.assign({}, this.config.fieldConfig);

    if (fieldConfig[oldName]) {
      fieldConfig[newName] = fieldConfig[oldName];
      delete fieldConfig[oldName];
    }

    const orderFields = this.fields.map((field) => field.name);
    const index = orderFields.indexOf(oldName);

    if (index >= 0) {
      orderFields.splice(index, 1, newName);
    }

    this.saveConfig(
      Object.assign({}, this.config, { fieldConfig, orderFields })
    );
  }

  /*
   * The actions reported by the grid.
   */

  gridHandlers() {
    return {
      onRowAdd: () => this.addRecord(),
      onRowEdit: (rowId, row) => this.editRecord(rowId, row),
      onRowDelete: (rowId) => this.props.viewApi.deleteRecord(rowId),
      onRowChange: (rowId, row) =>
        this.props.viewApi.updateRecord({ id: rowId, values: row }, this.fields),
      onRowOrder: (recordIds) =>
        this.saveConfig(
          Object.assign({}, this.config, { orderRecords: recordIds })
        ),
      onColumnResize: (field, width) => this.updateFieldConfig(field, { width }),
      onColumnSort: (fields) =>
        this.saveConfig(Object.assign({}, this.config, { orderFields: fields })),
      onColumnHide: (column) => this.setFieldVisibility(column.field, false),
      onColumnPin: (column) =>
        this.updateFieldConfig(column.field, { pinned: !column.pinned }),
      onColumnConfigure: (column, editable) =>
        this.configureField(column, editable),
      onColumnInsert: (anchor, direction) => this.insertField(anchor, direction),
      onColumnDelete: (field) => this.deleteField(field),
    };
  }

  addRecord() {
    const { app, project, viewApi } = this.props;

    new CreateNoteModal(app, project, (name, templatePath) => {
      viewApi.addRecord(
        createDataRecord(name, project),
        this.fields,
        templatePath
      );
    }).open();
  }

  editRecord(rowId, row) {
    new EditNoteModal(
      this.props.app,
      this.fields,
      { id: rowId, values: row },
      (record) => this.props.viewApi.updateRecord(record, this.fields)
    ).open();
  }

  /** Adds a field at the end of the table. */
  appendField() {
    this.openFieldModal("New field", "Create", {}, true, async (field) => {
      await this.props.viewApi.addField(field, null);
      this.saveFieldTypeConfig(field);
    });
  }

  /** Adds a field to the left or the right of an existing one. */
  insertField(anchor, direction) {
    this.openFieldModal("New field", "Create", {}, true, async (field) => {
      const position =
        this.fields.findIndex((existing) => existing.name === anchor) + direction;

      await this.props.viewApi.addField(field, null, position);
      this.saveFieldTypeConfig(field);

      const orderFields = this.fields
        .map((existing) => existing.name)
        .filter((name) => name !== field.name);

      if (position >= 0) {
        orderFields.splice(position, 0, field.name);
      }

      this.saveConfig(Object.assign({}, this.config, { orderFields }));
    });
  }

  configureField(column, editable) {
    const field = this.fields.find(
      (candidate) => candidate.name === column.field
    );

    if (!field) {
      return;
    }

    this.openFieldModal(
      "Configure field",
      "Save",
      field,
      editable,
      async (updated) => {
        if (editable) {
          if (updated.name !== column.field) {
            await this.props.viewApi.updateField(updated, column.field);
            this.renameFieldConfig(updated.name, column.field);
            this.props.deleteProjectFieldConfig(column.field);
          } else {
            await this.props.viewApi.updateField(updated);
          }
        }

        this.saveFieldTypeConfig(updated);
      }
    );
  }

  async deleteField(field) {
    await this.props.viewApi.deleteField(field);
    this.props.deleteProjectFieldConfig(field);
    this.deleteFieldConfig(field);
  }

  openFieldModal(title, cta, field, editable, onSave) {
    new FieldModal(this.props.app, {
      title,
      cta,
      field,
      editable,
      onSave,
    }).open();
  }

  /**
   * The type settings of a field, e.g. whether a date includes a time, belong to
   * the project rather than to this view, so that every view of the project
   * shows the value the same way.
   */
  saveFieldTypeConfig(field) {
    if (!field.typeConfig) {
      return;
    }

    this.props.saveProjectFieldConfig(
      field.name,
      this.fields.map((existing) => existing.name),
      field.typeConfig
    );
  }
}
