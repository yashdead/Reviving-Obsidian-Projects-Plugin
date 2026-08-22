"use strict";

/*
 * Loading settings written by an earlier version of the plugin.
 *
 * Version 1 kept the note source directly on the project (`path`, `recursive`,
 * `dataview`, `query`); version 2 moved it into a `dataSource` object. Both are
 * accepted here, and everything is filled in with defaults so that the rest of
 * the plugin can rely on the full shape.
 */

/**
 * @param {object|null} settings - The value returned by Plugin.loadData().
 * @returns {object} Version 2 settings.
 * @throws {Error} When the settings carry no version, or an unknown one.
 */
function migrateSettings(settings) {
  if (!settings) {
    return Object.assign({}, DEFAULT_SETTINGS);
  }

  if (typeof settings.version !== "number") {
    throw new Error("Missing settings version");
  }

  if (settings.version === 1) {
    return resolveSettings(migrateV1ToV2(settings));
  }

  if (settings.version === 2) {
    return resolveSettings(settings);
  }

  throw new Error("Unknown settings version");
}

/** Rewrites version 1 settings into the version 2 shape. */
function migrateV1ToV2(settings) {
  return {
    version: 2,
    projects: (settings.projects || []).map((project) => {
      const migrated = Object.assign({}, project, {
        newNotesFolder: "",
        dataSource: project.dataview
          ? { kind: "dataview", config: { query: project.query } }
          : {
              kind: "folder",
              config: {
                path: project.path || "",
                recursive: !!project.recursive,
              },
            },
      });

      delete migrated.path;
      delete migrated.recursive;
      delete migrated.dataview;
      delete migrated.query;

      return migrated;
    }),
    archives: [],
    preferences: settings.preferences || {},
  };
}

/** Fills in defaults, and drops commands that point at things that are gone. */
function resolveSettings(settings) {
  const projects = (settings.projects || []).map(resolveProject);
  const archives = (settings.archives || []).map(resolveProject);

  const preferences = Object.assign(
    {},
    DEFAULT_PREFERENCES,
    settings.preferences,
    {
      frontmatter: Object.assign(
        {},
        DEFAULT_PREFERENCES.frontmatter,
        settings.preferences && settings.preferences.frontmatter
      ),
      locale: Object.assign(
        {},
        DEFAULT_PREFERENCES.locale,
        settings.preferences && settings.preferences.locale
      ),
    }
  );

  return {
    version: 2,
    projects: singleDefault(projects),
    archives,
    preferences: Object.assign({}, preferences, {
      commands: cleanUpCommands(
        preferences.commands || [],
        projects.concat(archives)
      ),
    }),
  };
}

/** Only one project can be the default one. */
function singleDefault(projects) {
  let seen = false;

  return projects.map((project) => {
    if (!project.isDefault) {
      return project;
    }

    if (seen) {
      return Object.assign({}, project, { isDefault: false });
    }

    seen = true;

    return project;
  });
}

function resolveProject(project) {
  if (!project || !project.name || !project.id) {
    throw new Error("Invalid project definition");
  }

  return Object.assign({}, DEFAULT_PROJECT, project, {
    views: (project.views || []).map(resolveView),
  });
}

function resolveView(view) {
  if (!view || !view.name || !view.id || !view.type) {
    throw new Error("Invalid view definition");
  }

  return Object.assign({}, DEFAULT_VIEW, view);
}

/** Removes duplicate commands, and commands for missing projects or views. */
function cleanUpCommands(commands, projects) {
  const seen = new Set();

  return commands.filter((command) => {
    const key = `${command.project}/${command.view || ""}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    return projects.some(
      (project) =>
        project.id === command.project &&
        (!command.view ||
          project.views.some((view) => view.id === command.view))
    );
  });
}
