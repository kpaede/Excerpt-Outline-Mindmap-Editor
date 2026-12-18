import type { Command, Plugin } from 'obsidian';
import { onLanguageChange } from '../i18n';

export function localizedCommand(plugin:Plugin, options:Omit<Command,'name'> & {name:()=>string}) {
  const name = options.name();
  const command = plugin.addCommand({...options,name});
  const prefix = command.name.endsWith(name) ? command.name.slice(0,-name.length) : '';
  plugin.register(onLanguageChange(()=>{ command.name = prefix + options.name(); }));
}
