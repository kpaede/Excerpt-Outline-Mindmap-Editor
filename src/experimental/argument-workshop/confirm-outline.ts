import { t } from '../../i18n';
/** Review the first conversion alongside the map, without opening a modal. */
export class OutlineReview {
  private resolve?: (accept: boolean) => void;

  constructor(private readonly host: HTMLElement,private readonly reveal?:()=>void) {}

  show(before: string, after: string, standardize = false): Promise<boolean> {
    this.reveal?.();
    this.close(false);
    this.host.parentElement?.addClass('is-reviewing');
    this.host.hidden = false;
    this.host.createEl('strong', { text: standardize ? t("Standardize notation?", "Schreibweise vereinheitlichen?") : t("Save as an EOME outline?", "Als EOME-Outline speichern?") });
    this.host.createEl('p', { text: standardize ? t("Review the standardized notation before saving.", "Prüfe die einheitliche Schreibweise vor dem Speichern.") : t("Cards will receive IDs in this file. Your preferred view will be preserved.", "Die Karten erhalten Kennungen in derselben Datei. Die bevorzugte Ansicht bleibt erhalten.") });
    const details = this.host.createEl('details');
    details.createEl('summary', { text: t("Show original", "Original anzeigen") });
    details.createEl('pre', { text: before, cls: 'eome-arg-source-preview' });
    this.host.createEl('pre', { text: after, cls: 'eome-arg-source-preview' });
    const actions = this.host.createDiv({ cls: 'eome-arg-inline-actions' });
    actions.createEl('button', { text: t("Cancel", "Abbrechen") }).onclick = () => this.close(false);
    const accept = actions.createEl('button', { text: t("Save", "Speichern"), cls: 'mod-cta' });
    accept.onclick = () => this.close(true);
    this.host.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); this.close(false); }
    };
    accept.focus();
    return new Promise(resolve => { this.resolve = resolve; });
  }

  close(accept: boolean): void {
    this.resolve?.(accept);
    this.resolve = undefined;
    this.host.empty();
    this.host.parentElement?.removeClass('is-reviewing');
    this.host.hidden = true;
  }
}
