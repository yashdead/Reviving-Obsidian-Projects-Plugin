"use strict";

/*
 * The plugin.
 *
 * Loads the settings, registers the Projects view and the ways to open it, and
 * saves the settings whenever they change.
 */

class ProjectsPlugin extends obsidian.Plugin {
  async onload() {
    this.settings = new SettingsStore(migrateSettings(await this.loadData()));

    this.fileSystem = new VaultFileSystem(this.app);
    this.dataApi = new DataApi(this.fileSystem, () => this.settings.preferences);

    this.registry = new ViewRegistry();
    this.registry.register(TableView);
    this.registry.register(BoardView);
    this.registry.register(CalendarView);
    this.registry.register(GalleryView);

    this.registerView(
      PROJECTS_VIEW_TYPE,
      (leaf) => new ProjectsView(leaf, this)
    );

    this.addSettingTab(new ProjectsSettingsTab(this.app, this));

    this.registerCommands();

    this.addRibbonIcon("layout", "Open projects", () => this.open());

    // Every change to the settings is written to disk, including the ones the
    // views make when they store their column widths and orders.
    this.register(this.settings.subscribe((settings) => this.saveData(settings)));
  }

  registerCommands() {
    this.addCommand({
      id: "show-projects",
      name: "Show projects",
      callback: () => this.open(),
    });

    this.addCommand({
      id: "create-project",
      name: "Create new project",
      callback: async () => {
        const view = await this.open();
        view.toolbarHandlers().onProjectAdd();
      },
    });

    // The commands the user pinned to a project or a view, stored in the
    // preferences as { project, view } pairs.
    this.settings.preferences.commands.forEach((command) => {
      const project = this.settings.getProject(command.project);

      if (!project) {
        return;
      }

      const view =
        command.view && project.views.find((entry) => entry.id === command.view);

      this.addCommand({
        id: `show-project-${project.id}${view ? `-view-${view.id}` : ""}`,
        name: view ? `Show ${project.name} > ${view.name}` : `Show ${project.name}`,
        callback: () => this.open(project.id, view ? view.id : null),
      });
    });
  }

  /** Opens the Projects view, reusing the leaf it is already in. */
  async open(projectId, viewId) {
    const existing = this.app.workspace.getLeavesOfType(PROJECTS_VIEW_TYPE);

    const leaf = existing.length
      ? existing[0]
      : this.app.workspace.getLeaf(true);

    if (!existing.length) {
      await leaf.setViewState({ type: PROJECTS_VIEW_TYPE, active: true });
    }

    this.app.workspace.revealLeaf(leaf);

    const view = leaf.view;

    if (projectId) {
      await view.show(projectId, viewId);
    }

    return view;
  }
}
