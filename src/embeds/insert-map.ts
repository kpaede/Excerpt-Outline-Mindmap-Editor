import { localizedCommand } from '../commands/localized-command';
import { t } from '../i18n';
import { FuzzySuggestModal, Notice, type Editor, type Plugin, type TFile } from 'obsidian';

type Mode = 'argument-workshop-eome' | 'mindmap-eome';

export function embedBlock(mode:Mode, path:string, before:string, after:string) {
  const fence = '\x60\x60\x60';
  return (before ? '\n':'') + fence + mode + '\n' + path + '\n' + fence + (after ? '\n':'');
}

export function registerMapEmbeds(plugin:Plugin) {
  for (const [mode,name] of [
    ['argument-workshop-eome',()=>t("Embed argument map", "Argumentationskarte einbetten")],
    ['mindmap-eome',()=>t("Embed mind map", "Mindmap einbetten")],
  ] as const) {
    localizedCommand(plugin,{
      id:'insert-'+mode, name,
      editorCallback(editor:Editor,view) {
        const original=view.file;
        const picker=new class extends FuzzySuggestModal<TFile> {
          getItems() { return this.app.vault.getMarkdownFiles().filter(file=>file!==original); }
          getItemText(file:TFile) { return file.path; }
          onChooseItem(file:TFile) {
            if (view.file!==original || !file.parent) { new Notice(t("The note has changed.", "Die Notiz hat sich geändert.")); return; }
            const pos=editor.getCursor('to');
            const line=editor.getLine(pos.line);
            editor.replaceRange(embedBlock(mode,file.path,line.slice(0,pos.ch),line.slice(pos.ch)),pos);
          }
        }(plugin.app);
        picker.setPlaceholder(name());
        picker.open();
      },
    });
  }
}
