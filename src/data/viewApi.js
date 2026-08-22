"use strict";

/*
 * The API that views use to change data.
 *
 * Every method does two things: it updates the in-memory data frame so the
 * interface reacts immediately, and it writes the change to the vault.
 */

class ViewApi {
  /**
   * @param {DataSource} dataSource - The source of the current project.
   * @param {DataApi} dataApi - Writes to the vault.
   * @param {Store} frameStore - Holds the current data frame.
   */
  constructor(dataSource, dataApi, frameStore) {
    this.dataSource = dataSource;
    this.dataApi = dataApi;
    this.frameStore = frameStore;
  }

  get frame() {
    return this.frameStore.get();
  }

  get recordIds() {
    return this.frame.records.map((record) => record.id);
  }

  addRecord(record, fields, templatePath) {
    if (this.dataSource.includes(record.id)) {
      this.frameStore.set(
        Object.assign({}, this.frame, {
          records: this.frame.records.concat(record),
        })
      );
    }

    return this.dataApi.createNote(record, fields || [], templatePath);
  }

  updateRecord(record, fields) {
    if (this.dataSource.includes(record.id)) {
      this.replaceRecords([record]);
    }

    return this.dataApi.updateRecord(fields, record);
  }

  updateRecords(records, fields) {
    const included = records.filter((record) =>
      this.dataSource.includes(record.id)
    );

    if (included.length) {
      this.replaceRecords(included);
    }

    return this.dataApi.updateRecords(fields, records);
  }

  deleteRecord(recordId) {
    if (this.dataSource.includes(recordId)) {
      this.frameStore.set(
        Object.assign({}, this.frame, {
          records: this.frame.records.filter(
            (record) => record.id !== recordId
          ),
        })
      );
    }

    return this.dataApi.deleteRecord(recordId);
  }

  addField(field, value, position) {
    const fields = this.frame.fields.slice();

    if (position === undefined || position === null || position < 0) {
      fields.push(field);
    } else {
      fields.splice(position, 0, field);
    }

    this.frameStore.set(Object.assign({}, this.frame, { fields }));

    return this.dataApi.addField(this.recordIds, field, value);
  }

  updateField(field, oldName) {
    const name = oldName || field.name;

    const fields = this.frame.fields.map((existing) =>
      existing.name === name ? field : existing
    );

    const records =
      name === field.name
        ? this.frame.records
        : this.frame.records.map((record) => {
            const values = Object.assign({}, record.values);
            values[field.name] = values[name];
            delete values[name];
            return { id: record.id, values };
          });

    this.frameStore.set(Object.assign({}, this.frame, { fields, records }));

    if (oldName && oldName !== field.name) {
      return this.dataApi.renameField(this.recordIds, oldName, field.name);
    }

    return Promise.resolve();
  }

  deleteField(name) {
    const recordIds = this.recordIds;

    this.frameStore.set(
      Object.assign({}, this.frame, {
        fields: this.frame.fields.filter((field) => field.name !== name),
        records: this.frame.records.map((record) => {
          const values = Object.assign({}, record.values);
          delete values[name];
          return { id: record.id, values };
        }),
      })
    );

    return this.dataApi.deleteField(recordIds, name);
  }

  replaceRecords(updated) {
    this.frameStore.set(
      Object.assign({}, this.frame, {
        records: this.frame.records.map((record) => {
          const replacement = updated.find((next) => next.id === record.id);
          return replacement || record;
        }),
      })
    );
  }
}
