"use strict";

/*
 * The interface every view implements.
 *
 * A view is opened once with everything it needs, and then receives new data
 * whenever the project changes. The properties passed to onOpen are:
 *
 *   contentEl       the element to render into
 *   viewId          the id of the view definition
 *   project         the project definition
 *   viewApi         used to change records and fields
 *   readonly        true when the data source can't be written to
 *   config          the stored settings of this view
 *   saveConfig      persists new settings for this view
 *   preferences     the plugin preferences
 *   app             the Obsidian app
 *   component       an Obsidian Component to tie child renderers to
 *   getRecordColor  the colour of a record, or null
 *   sortRecords     sorts records the way the view is configured to
 *   getRecord       looks a record up by id
 */

class ProjectView {
  /** The type stored in the view definition, e.g. "table". */
  getViewType() {
    throw new Error("not implemented");
  }

  /** The name shown when adding a view. */
  getDisplayName() {
    throw new Error("not implemented");
  }

  /** The Obsidian icon shown next to the name. */
  getIcon() {
    return "table";
  }

  /** Called once, when the view becomes visible. */
  async onOpen(_props) {}

  /** Called when the settings of the view changed outside of the view. */
  setConfig(config) {
    this.config = config;

    if (this.props) {
      this.props.config = config;
    }
  }

  /**
   * Called after onOpen, and again whenever the data changes.
   *
   * @param {{data: object, hasFilter: boolean, hasSort: boolean}} _result
   */
  async onData(_result) {}

  /** Called when the view is replaced or the leaf is closed. */
  async onClose() {}
}
