type Child = Node | string;

/** Makes an element. Functions among the props are listeners. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | (() => void)> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (typeof value === 'function') node.addEventListener(key, value);
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}
