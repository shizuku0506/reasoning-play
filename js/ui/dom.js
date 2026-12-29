(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function put(node, attrs, children) {
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value !== null && value !== undefined && value !== false) node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children) if (child !== null && child !== undefined) node.append(child);
    return node;
  }

  NS.dom = {
    /** 요소 하나. 글자는 항상 텍스트 노드로 들어간다. */
    h: (tag, attrs, ...children) => put(root.document.createElement(tag), attrs, children),
    /** ['circle', {…}, [자식…]] 꼴의 목록을 SVG로 만든다. */
    svg(viewBox, shapes, attrs) {
      const build = ([tag, a, kids]) => put(root.document.createElementNS(SVG_NS, tag), a, (kids || []).map(build));
      return build(['svg', { viewBox, 'aria-hidden': 'true', focusable: 'false', ...attrs }, shapes]);
    },
    text(node, value) { if (node.textContent !== value) node.textContent = value; },
    attr(node, name, value) {
      if (value === null || value === undefined || value === false) { if (node.hasAttribute(name)) node.removeAttribute(name); }
      else if (node.getAttribute(name) !== String(value)) node.setAttribute(name, String(value));
    },
    /** 남는 자식은 건드리지 않는다. 누르고 있는 버튼을 떼었다 붙이면 click이 사라지기 때문이다. */
    children(parent, wanted) {
      const nodes = wanted.filter(Boolean);
      const keep = new Set(nodes);
      for (const child of [...parent.childNodes]) if (!keep.has(child)) child.remove();
      nodes.forEach((node, i) => { if (parent.childNodes[i] !== node) parent.insertBefore(node, parent.childNodes[i] || null); });
    }
  };
})(globalThis);
