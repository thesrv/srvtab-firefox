// Safe DOM construction helpers using DOM APIs and SVG DOMParser.
const SVG_PARSER = typeof DOMParser !== 'undefined' ? new DOMParser() : null;

export function clearEl(node) {
  if (node) node.replaceChildren();
}

export function svgNode(svgMarkup) {
  if (!SVG_PARSER || !svgMarkup) return document.createDocumentFragment();
  let xml = String(svgMarkup).trim();
  xml = xml.replace(/^<svg(?![^>]*\bxmlns=)/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const doc = SVG_PARSER.parseFromString(xml, 'image/svg+xml');
  const root = doc?.documentElement;
  if (!root || root.nodeName === 'parsererror' || root.querySelector('parsererror')) {
    return document.createDocumentFragment();
  }
  return document.importNode(root, true);
}

export function setSvg(target, svgMarkup) {
  if (!target) return;
  target.replaceChildren(svgNode(svgMarkup));
}

export function el(tag, props = null, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'className' || k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k === 'on' && typeof v === 'object') {
        for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn);
      } else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
  }
  for (const ch of children.flat(Infinity)) {
    if (ch == null || ch === false) continue;
    node.append(ch instanceof Node ? ch : String(ch));
  }
  return node;
}
