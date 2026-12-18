const xmlns = 'http://www.w3.org/2000/svg';

export function svgElement<K extends keyof SVGElementTagNameMap>(doc: Document, tag: K, attributes: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(xmlns, tag);
  for (const [k, value] of Object.entries(attributes)) el.setAttribute(k, String(value));
  return el;
}
