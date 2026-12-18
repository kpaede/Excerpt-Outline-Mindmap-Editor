import { t } from '../../i18n';
import { Modal, App } from 'obsidian';

export type DeleteOption = "full" | "single" | null;

export class DeleteNodeModal extends Modal {
  private onConfirm: (result: DeleteOption) => void;

  constructor(app: App, onConfirm: (result: DeleteOption) => void) {
    super(app);
    this.onConfirm = onConfirm;
  }

  onOpen() {
    const { contentEl } = this;
    
    const container = contentEl.createDiv({ cls: 'delete-node-modal-container' });
    
    const fullBtn = container.createEl("button", { text: t("Delete node and all children", "Knoten mit allen Unterknoten löschen") });
    const singleBtn = container.createEl("button", { text: t("Delete only current node (keep children)", "Nur diesen Knoten löschen (Unterknoten behalten)") });
    const cancelBtn = container.createEl("button", { text: t("Cancel", "Abbrechen") });
    
    fullBtn.onclick = () => { this.close(); this.onConfirm("full"); };
    singleBtn.onclick = () => { this.close(); this.onConfirm("single"); };
    cancelBtn.onclick = () => { this.close(); this.onConfirm(null); };
  }

  onClose() {
    this.contentEl.empty();
  }
}
