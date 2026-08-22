"use strict";

/** The settings of a gallery that don't fit in its options bar. */
class GallerySettingsModal extends obsidian.Modal {
  constructor(app, config, onSave) {
    super(app);

    this.config = config;
    this.onSave = onSave;
  }

  onOpen() {
    this.titleEl.setText("Gallery settings");

    new obsidian.Setting(this.contentEl)
      .setName("Card width")
      .setDesc("The smallest width of each card, in pixels.")
      .addText((text) =>
        text
          .setPlaceholder(String(DEFAULT_GALLERY_CARD_WIDTH))
          .setValue(this.config.cardWidth ? String(this.config.cardWidth) : "")
          .onChange((value) => this.update("cardWidth", Number(value)))
      );
  }

  update(key, value) {
    const config = Object.assign({}, this.config);

    if (!value || Number.isNaN(value)) {
      delete config[key];
    } else {
      config[key] = value;
    }

    this.config = config;
    this.onSave(config);
  }
}
