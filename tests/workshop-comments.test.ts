import { expect, it, vi } from 'vitest';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { CommentPanel } from '../src/experimental/argument-workshop/comment-panel';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';

class Field {
  get win() { return globalThis; }
  children: Field[] = [];
  dataset: Record<string, string> = {};
  value = '';
  disabled = false;
  text = '';
  onclick?: () => Promise<void>;
  oninput?: () => void;
  onkeydown?: (event: Partial<KeyboardEvent>) => void;
  constructor(readonly tag = 'div', readonly cls = '') {}
  createDiv(options?: { cls?: string }) { return this.createEl('div', options); }
  createEl(tag: string, options?: { cls?: string }) {
    const child = new Field(tag, options?.cls);
    this.children.push(child);
    return child;
  }
  querySelector(name: string) { return this.children.find(c => c.tag === name || '.' + c.cls === name); }
  querySelectorAll() { return []; }
  closest() { return null; }
  setAttribute() {}
  setText(text: string) { this.text = text; }
  empty() { this.children = []; }
  focus() {}
  click() { if (!this.disabled) return this.onclick?.(); }
}

function setup() {
  const panel = new Field();
  const host = panel as unknown as HTMLElement;
  const snapshot = workshopSnapshot(blankWorkshop() + '- [a]: A\n- [b]: B\n');
  let saved = snapshot.source;
  const write = vi.fn(async (change: (source: string) => string) => { saved = change(saved); });
  const comments = new CommentPanel(write, () => undefined);
  comments.render(host, snapshot, 'a');
  const composer = panel.querySelector('.eome-arg-comments')!.querySelector('.eome-arg-compose')!;
  return { snapshot, write, comments, composer, input: () => composer.querySelector('textarea')!, saved: () => workshopSnapshot(saved) };
}

it('uses the selected colour, keeps drafts per card, and submits once on Mod+Enter', async () => {
  const { snapshot, write, comments, input, saved } = setup();
  comments.open(snapshot, 'a', { verdict: 'problem' });
  input().value = 'Fehlender Beleg';
  input().oninput!();

  expect(input().value).toBe('Fehlender Beleg');
  expect(input().dataset.verdict).toBe('problem');
  const enter = { key: 'Enter', metaKey:true, preventDefault: vi.fn(), stopPropagation: vi.fn() };
  input().onkeydown!({ ...enter, metaKey:false });
  input().onkeydown!({ ...enter, isComposing: true });
  expect(write).not.toHaveBeenCalled();
  input().onkeydown!(enter);
  input().onkeydown!(enter);
  expect(write).toHaveBeenCalledTimes(1);
  expect(saved().threads.get('a')).toEqual([{ id: 'comment-a', text: 'Fehlender Beleg', verdict: 'problem' }]);
  expect(saved().threads.has('b')).toBe(false);
});

it('preserves the comment and colour after a failed save and allows retry', async () => {
  const { snapshot, write, comments, composer, input, saved } = setup();
  comments.open(snapshot, 'a', { verdict: 'needs-work' });
  input().value = 'Bitte prüfen';
  input().oninput!();
  write.mockRejectedValueOnce(new Error('Konflikt'));
  await comments.flush();
  expect(composer.querySelector('.eome-arg-status')?.text).toBe('Konflikt');
  comments.select(snapshot, 'a');
  expect(input().value).toBe('Bitte prüfen');
  await comments.flush();
  expect(saved().threads.get('a')).toEqual([{ id: 'comment-a', text: 'Bitte prüfen', verdict: 'needs-work' }]);
});

it('autosaves after a pause and updates one entry until focus moves', async () => {
  vi.useFakeTimers();
  try {
    const {snapshot,write,comments,input,saved} = setup();
    input().value = 'Ein';
    input().oninput!();
    await vi.advanceTimersByTimeAsync(300);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(350);
    expect(saved().threads.get('a')?.[0].text).toBe('Ein');
    input().value = 'Eine Frage';
    input().oninput!();
    await vi.advanceTimersByTimeAsync(700);
    expect(saved().threads.get('a')).toEqual([{id:'comment-a',text:'Eine Frage'}]);
    input().value = 'Eine Frage?';
    input().oninput!();
    comments.select(snapshot,'b');
    await comments.flush();
    expect(saved().threads.get('a')).toEqual([{id:'comment-a',text:'Eine Frage?'}]);
    expect(saved().threads.has('b')).toBe(false);
  } finally { vi.useRealTimers(); }
});

it('keeps a colour marker without text after leaving the card and updates it instead of creating duplicates',async()=>{
  const {snapshot,write,comments,saved,input}=setup();
  comments.open(snapshot,'a',{verdict:'problem'});
  await comments.flush(false);
  expect(saved().threads.get('a')).toEqual([{id:'comment-a',verdict:'problem',text:''}]);
  input().value='Kontext ergänzen';
  input().oninput!();
  comments.select(snapshot,'b');
  await comments.flush();
  expect(saved().threads.get('a')).toEqual([{id:'comment-a',verdict:'problem',text:'Kontext ergänzen'}]);
  expect(write).toHaveBeenCalledTimes(2);
});

it('keeps Markdown indentation, line breaks and nested lists across comment saves',async()=>{
  const {comments,input,saved}=setup();
  const markdown='    Code\n\n**Beleg** [[Quelle]]\n- Test\n  - Detail';
  for (const text of ['Eine Zeile  \nNächste Zeile',markdown]) {
    input().value=text;
    input().oninput!();
    expect(await comments.flush(false)).toBe(true);
    expect(saved().threads.get('a')?.map(item=>item.text)).toEqual([text]);
  }
});

it('opens a review target without duplicating card text or redirecting the selected card draft', async()=>{
  const snapshot = workshopSnapshot(blankWorkshop() + '- [a]: Erste Karte\n  comment problem ^note: Nachprüfen\n- [b]: Zweite Karte\n');
  const panel = new Field();
  const review = vi.fn();
  const comments = new CommentPanel(async()=>{},review);
  comments.render(panel as unknown as HTMLElement,snapshot,'b');
  const host = panel.querySelector('.eome-arg-comments')!;
  const composer = host.querySelector('.eome-arg-compose')!;
  const thread = host.querySelector('details')!.querySelector('.eome-arg-thread')!;
  expect(thread.querySelector('.eome-arg-jump')).toBeUndefined();
  expect(composer.querySelector('.eome-arg-comment-target')).toBeUndefined();
  const text = thread.querySelector('.eome-arg-comment')!.querySelector('.eome-arg-comment-text')!;
  expect(text.text).toBe('Nachprüfen');
  const click = text.onclick as unknown as (event:{target:Field})=>void;
  click({target:text});
  expect(review).toHaveBeenCalledWith('a','note');
  expect(composer.dataset.entity).toBe('b');
});
