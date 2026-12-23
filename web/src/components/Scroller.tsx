import { useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef } from "react";

/**
 * Kod i tabela koji su širi od ekrana skroluju se vodoravno. Tada moraju da prime fokus, inače ih je bez miša i prsta
 * nemoguće pomeriti (strelice rade na fokusiranom elementu). Kad staju na ekran, ne prave praznu stanicu za Tab.
 */
function useScrollFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setScrolls(el.scrollWidth > el.clientWidth + 1));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return { ref, tabIndex: scrolls ? 0 : undefined };
}

export function Pre(props: ComponentPropsWithoutRef<"pre">) {
  return <pre {...props} {...useScrollFocus<HTMLPreElement>()} />;
}

export function Table(props: ComponentPropsWithoutRef<"table">) {
  return <table {...props} {...useScrollFocus<HTMLTableElement>()} />;
}
