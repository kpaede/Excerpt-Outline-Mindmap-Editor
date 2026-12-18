import { localizedCommand } from '../../commands/localized-command';
import { t } from '../../i18n';
import { Modal, Notice, TFile, type App, type Plugin } from 'obsidian';
import { previewMigration } from '../../domain/outline-migration';
import { commitDocument, readDocument } from '../../storage/document-writer';

async function backup(app: App, file: TFile, text: string): Promise<void> {
  let index = 0;
  let path: string;
  do { path = `${file.path}.${Date.now()}-${index++}.eome-backup`; } while (app.vault.getAbstractFileByPath(path));
  await app.vault.create(path, text);
  new Notice(t('Original saved to ', 'Original gespeichert unter ') + `${path}`);
}

class OutlineMigrationModal extends Modal {
  constructor(app: App, private file: TFile, private before: string, private after: string, private restoring = false) { super(app); }
  onOpen(): void {
    this.contentEl.createEl('h2', { text: this.restoring ? t("Preview backup restoration", "Vorschau der Wiederherstellung") : t("Preview multiline migration", "Vorschau der Umstellung auf mehrzeilige Knoten") });
    this.contentEl.createEl('p', { text: t("Review the full result below. Confirming saves a complete backup before changing the file.", "Prüfe unten das vollständige Ergebnis. Vor dem Ändern wird eine vollständige Sicherung angelegt.") });
    const preview = this.contentEl.createEl('textarea', { cls: 'eome-migration-preview' });
    preview.readOnly = true;
    preview.value = this.after;
    const confirm = this.contentEl.createEl('button', { text: this.restoring ? t("Back up and restore", "Sichern und wiederherstellen") : t("Back up and migrate", "Sichern und umstellen") });
    confirm.onclick = async () => {
      confirm.disabled = true;
      try {
        if (await readDocument(this.app, this.file) !== this.before) throw new Error(t("File changed after preview. Open a new preview.", "Datei seit der Vorschau geändert. Öffne die Vorschau erneut."));
        await backup(this.app, this.file, this.before);
        await commitDocument(this.app, this.file, this.before, this.after);
        this.close();
      } catch (error) { new Notice(error instanceof Error ? error.message : t("Migration failed.", "Umstellung fehlgeschlagen.")); confirm.disabled = false; }
    };
    this.contentEl.createEl('button', { text: t("Cancel", "Abbrechen") }).onclick = () => this.close();
  }
  onClose(): void { this.contentEl.empty(); }
}

function backupsOf(file:TFile) {
  return file.parent?.children.filter((entry):entry is TFile=>entry instanceof TFile &&
    entry.name.startsWith(file.name+'.') && /^\.\d+-\d+\.eome-backup$/.test(entry.name.slice(file.name.length))) ?? [];
}

class RestoreBackupModal extends Modal {
  constructor(app: App, private file: TFile) { super(app); }
  onOpen(): void {
    this.contentEl.createEl('h2', { text: t("Select a migration backup", "Sicherung vor der Umstellung auswählen") });
    const backups = backupsOf(this.file);
    if (!backups.length) this.contentEl.createEl('p', { text: t("No migration backups found for this file.", "Keine Sicherung dieser Datei gefunden.") });
    for (const file of backups) {
      this.contentEl.createEl('button', { text: file.name }).onclick = async () => {
        const before = await readDocument(this.app, this.file);
        const after = await this.app.vault.read(file);
        this.close();
        new OutlineMigrationModal(this.app, this.file, before, after, true).open();
      };
    }
  }
  onClose(): void { this.contentEl.empty(); }
}

export function registerMigrationCommands(plugin: Plugin): void {
  localizedCommand(plugin,{
    id: 'preview-multiline-outline-migration', name: () => t("Preview migration to multiline outline", "Umstellung auf mehrzeilige Gliederung prüfen"),
    callback: async () => {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || file.extension !== 'md') return;
      try {
        const preview = previewMigration(await readDocument(plugin.app, file));
        if (preview.before === preview.after) { new Notice(t("This file already uses multiline outline format.", "Diese Datei verwendet bereits die mehrzeilige Gliederung.")); return; }
        const modal = new OutlineMigrationModal(plugin.app, file, preview.before, preview.after);
        modal.open();
        modal.contentEl.createEl('p', { text: t(`${preview.nodeCount} nodes. Existing children remain children.`, `${preview.nodeCount} Knoten. Die Zuordnung der Unterknoten bleibt erhalten.`) });
      } catch (error) { new Notice(error instanceof Error ? error.message : t("Cannot migrate this file.", "Diese Datei kann nicht umgestellt werden.")); }
    },
  });
  localizedCommand(plugin,{
    id: 'restore-multiline-outline-backup', name: () => t("Restore note from before multiline conversion", "Notiz vor der Umstellung auf mehrzeilige Knoten wiederherstellen"),
    checkCallback: checking => {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || file.extension!=='md' || !backupsOf(file).length) return false;
      if (!checking) new RestoreBackupModal(plugin.app, file).open();
      return true;
    },
  });
}
