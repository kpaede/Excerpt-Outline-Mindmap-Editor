/** Review the first conversion alongside the map, without opening a modal. */
export class OutlineReview {
  private resolve?: (accept: boolean) => void;

  constructor(private readonly host: HTMLElement,private readonly reveal?:()=>void) {}

  show(before: string, after: string, standardize = false): Promise<boolean> {
    this.reveal?.();
    this.close(false);
    this.host.hidden = false;
    this.host.createEl('strong', { text: standardize ? 'Schreibweise vereinheitlichen?' : 'Als EOME-Outline speichern?' });
    this.host.createEl('p', { text: standardize ? 'Prüfe die einheitliche Schreibweise vor dem Speichern.' : 'Die Karten erhalten Kennungen in derselben Datei. Die bevorzugte Ansicht bleibt erhalten.' });
    const details = this.host.createEl('details');
    details.createEl('summary', { text: 'Original anzeigen' });
    details.createEl('pre', { text: before, cls: 'eome-arg-source-preview' });
    this.host.createEl('pre', { text: after, cls: 'eome-arg-source-preview' });
    const actions = this.host.createDiv({ cls: 'eome-arg-inline-actions' });
    actions.createEl('button', { text: 'Abbrechen' }).onclick = () => this.close(false);
    const accept = actions.createEl('button', { text: 'Speichern', cls: 'mod-cta' });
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
    this.host.hidden = true;
  }
}
