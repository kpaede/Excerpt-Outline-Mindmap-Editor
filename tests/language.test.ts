import { readFileSync } from 'node:fs';
import { expect, it, afterEach } from 'vitest';
import type { Plugin } from 'obsidian';
import { language, setLanguage } from '../src/i18n';
import { LanguageSettings, savedLanguage } from '../src/language-settings';
import { cardSubtypes } from '../src/experimental/argument-workshop/card-subtypes';
import { term, knownTerm } from '../src/experimental/argument-workshop/terms';
import { contentTypes, defaultDirection, gloss, subtypes } from '../src/experimental/argument-workshop/vocabulary';
import { readWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { viewLabels } from '../src/constants';
import { localizedCommand } from '../src/commands/localized-command';

afterEach(()=>setLanguage('en'));

it('defaults to English, persists German without replacing other preferences and updates command names',async()=>{
  expect(language()).toBe('en');
  expect(savedLanguage(null)).toBe('en');
  expect(savedLanguage({language:'unexpected'})).toBe('en');
  let saved:unknown = {another:true};
  let unregister = ()=>{};
  const command={name:''};
  const plugin={loadData:async()=>saved,saveData:async(data:unknown)=>{saved=data;},
    register:(fn:()=>void)=>{unregister=fn;},
    addCommand:({name}:{name:string})=>{command.name='EOME: '+name;return command;}} as unknown as Plugin;
  const settings = new LanguageSettings(plugin);
  localizedCommand(plugin,{id:'workshop',name:()=>viewLabels.workshop});
  expect(command.name).toBe('EOME: Open in argument workshop');
  await settings.setControlValue('language','de');
  expect(saved).toEqual({another:true,language:'de'});
  expect(command.name).toBe('EOME: In Argumentationswerkstatt öffnen');
  expect(contentTypes.circumstance).toBe('Sachverhalt');
  setLanguage('en');
  setLanguage(savedLanguage(saved));
  expect(language()).toBe('de');
  unregister();
});

it('retains the vocabulary and the direction of relations in both languages',()=>{
  for(const catalog of [...Object.values(cardSubtypes),...Object.values(subtypes)]) {
    for(const word of catalog) {
      expect(knownTerm(catalog,term(word,'en'))).toBe(true);
      expect(term(term(word,'en'),'de')).toBe(word);
    }
  }
  expect(contentTypes.circumstance).toBe('State of affairs');
  expect(term('Hebt auf')).toBe('Sublates');
  expect(term('Geltungsfrage')).toBe('Question of validity');
  expect(defaultDirection('illustration','Is analogous to')).toBe('symmetric');
  expect(defaultDirection('development','Passes into')).toBe('backward');
});

it('opens both language examples without translating their source text or custom captions',()=>{
  for(const file of ['freedom','denklandschaft']){
    const source=readFileSync(new URL('../docs/argument-workshop/'+file+'.md',import.meta.url),'utf8');
    for(const locale of ['de','en'] as const){
      setLanguage(locale);
      const snapshot=workshopSnapshot(source);
      expect(snapshot.graph.diagnostics).toEqual([]);
      expect(standardOutline(readWorkshop(source))).toBe(source);
      expect(gloss(snapshot.relations[0])).toBe(locale==='de'?'Präzisiert':'Clarifies');
      expect(gloss({...snapshot.relations[0],caption:'These'})).toBe('These');
    }
  }
});
