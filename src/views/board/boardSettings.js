"use strict";

/** The settings of a board that don't fit in its options bar. */
class BoardSettingsModal extends obsidian.Modal {
  constructor(app, config, fields, onSave) {
    super(app);

    this.config = config;
    this.fields = fields;
    this.onSave = onSave;
  }

  onOpen() {
    this.titleEl.setText("Board settings");

    new obsidian.Setting(this.contentEl)
      .setName("Column width")
      .setDesc("The width of each column, in pixels.")
      .addText((text) =>
        text
          .setPlaceholder(String(DEFAULT_BOARD_COLUMN_WIDTH))
          .setValue(this.config.columnWidth ? String(this.config.columnWidth) : "")
          .onChange((value) =>
            this.update("columnWidth", value ? Number(value) : null)
          )
      );

    new obsidian.Setting(this.contentEl)
      .setName("Custom header")
      .setDesc("The field shown on a card instead of the name of the note.")
      .addDropdown((dropdown) =>
        dropdown
          .addOptions(this.fieldOptions(this.fields))
          .setValue(this.config.headerField || "")
          .onChange((value) => this.update("headerField", value || null))
      );

    new obsidian.Setting(this.contentEl)
      .setName("Order sync field")
      .setDesc(
        "A number field that stores the position of each note in its column, so " +
          "that the order of the cards is kept in the notes themselves."
      )
      .addDropdown((dropdown) =>
        dropdown
          .addOptions(
            this.fieldOptions(getFieldsByType(this.fields, DataFieldType.Number))
          )
          .setValue(this.config.orderSyncField || "")
          .onChange((value) => this.update("orderSyncField", value || null))
      );
  }

  fieldOptions(fields) {
    return fields.reduce(
      (options, field) => {
        options[field.name] = field.name;
        return options;
      },
      { "": "None" }
    );
  }

  update(key, value) {
    const config = Object.assign({}, this.config);

    if (value === null || value === "" || Number.isNaN(value)) {
      delete config[key];
    } else {
      config[key] = value;
    }

    this.config = config;
    this.onSave(config);
  }
}
