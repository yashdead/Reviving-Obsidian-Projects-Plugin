"use strict";

/*
 * The settings tab of the plugin: the preferences that apply to every project,
 * and the list of archived projects.
 */

class ProjectsSettingsTab extends obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const containerEl = empty(this.containerEl);
    const settings = this.plugin.settings;
    const preferences = settings.preferences;

    const update = (changes) =>
      settings.updatePreferences(Object.assign({}, preferences, changes));

    new obsidian.Setting(containerEl)
      .setName("Project size limit")
      .setDesc("The most notes a project may contain.")
      .addText((text) =>
        text.setValue(String(preferences.projectSizeLimit)).onChange((value) => {
          const limit = parseInt(value, 10);

          if (!isNaN(limit) && limit > 0) {
            update({ projectSizeLimit: limit });
          }
        })
      );

    new obsidian.Setting(containerEl)
      .setName("Link behavior")
      .setDesc("What happens when a note is opened from a view.")
      .addDropdown((dropdown) =>
        dropdown
          .addOptions({
            "open-note": "Open note",
            "open-editor": "Open editor in a dialog",
          })
          .setValue(preferences.linkBehavior)
          .onChange((linkBehavior) => update({ linkBehavior }))
      );

    new obsidian.Setting(containerEl)
      .setName("Quote strings")
      .setDesc("How text is written to front matter.")
      .addDropdown((dropdown) =>
        dropdown
          .addOptions({ PLAIN: "Only when needed", QUOTE_DOUBLE: "Always" })
          .setValue(preferences.frontmatter.quoteStrings)
          .onChange((quoteStrings) =>
            update({ frontmatter: { quoteStrings } })
          )
      );

    new obsidian.Setting(containerEl)
      .setName("First day of the week")
      .addDropdown((dropdown) =>
        dropdown
          .addOptions({
            default: "Locale default",
            sunday: "Sunday",
            monday: "Monday",
          })
          .setValue(preferences.locale.firstDayOfWeek)
          .onChange((firstDayOfWeek) =>
            update({
              locale: Object.assign({}, preferences.locale, { firstDayOfWeek }),
            })
          )
      );

    new obsidian.Setting(containerEl)
      .setName("Clock format")
      .addDropdown((dropdown) =>
        dropdown
          .addOptions({ 12: "12 hour", 24: "24 hour" })
          .setValue(String(preferences.locale.clockFormat))
          .onChange((clockFormat) =>
            update({
              locale: Object.assign({}, preferences.locale, { clockFormat }),
            })
          )
      );

    this.displayArchives(containerEl, settings);
  }

  displayArchives(containerEl, settings) {
    const archives = settings.get().archives;

    if (!archives.length) {
      return;
    }

    new obsidian.Setting(containerEl).setName("Archived projects").setHeading();

    archives.forEach((project) => {
      new obsidian.Setting(containerEl)
        .setName(project.name)
        .addButton((button) =>
          button.setButtonText("Restore").onClick(() => {
            settings.restoreArchive(project.id);
            this.display();
          })
        )
        .addButton((button) =>
          button
            .setButtonText("Delete")
            .setWarning()
            .onClick(() => {
              settings.deleteArchive(project.id);
              this.display();
            })
        );
    });
  }
}
