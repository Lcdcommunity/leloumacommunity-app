// web/lib/dom-translator.ts
//
// v1.0 — 🆕 NOUVEAU : traducteur d'interface à l'exécution (sans dépendance).
//
//   Principe : les textes de l'application sont écrits en français dans ~150
//   fichiers. Au lieu de réécrire chaque composant avec t('clé'), ce module parcourt
//   le DOM et remplace chaque texte français connu (texte brut, placeholder, title,
//   aria-label, alt, bouton) par sa traduction, puis surveille les changements
//   (MutationObserver) pour traduire aussi les pages et données chargées ensuite.
//
//   • Dictionnaire : « phrase française » → traduction (locales/{en,pt,ff}.json).
//     Les clés contenant {{0}}, {{1}}… sont des modèles (« {{0}} membres »).
//   • Réversible : le texte d'origine est mémorisé (WeakMap) ; revenir au français,
//     ou entrer dans une zone exclue (Grand Chef, mentions légales), le restaure.
//   • Un texte que React met à jour est reconnu (≠ dernière traduction écrite) et
//     retraduit ; les textes sans traduction connue ne sont jamais modifiés.
//   • React crée un nœud texte par expression ({n} notification{s}) : les nœuds
//     texte contigus sont donc traduits ensemble comme une seule phrase.
//   • Exclusions : translate="no", .notranslate, [data-no-i18n], <script>, <style>,
//     <textarea>, <code>, <pre>, zones contenteditable.
//
export type Dictionary = Record<string, string>;

type Rec = { orig: string; out: string };

type Pattern = { re: RegExp; groups: number[]; out: string; lit: string };

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'] as const;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'TEMPLATE']);
const HAS_LETTER = /\p{L}/u;
const PLACEHOLDER = /\{\{(\d+)\}\}/g;

export function normalizeText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Construit les structures de recherche (exactes + modèles) à partir du dictionnaire. */
export function buildMatcher(dict: Dictionary): {
  exact: Map<string, string>;
  patterns: Pattern[];
} {
  const exact = new Map<string, string>();
  const patterns: Pattern[] = [];

  for (const [key, value] of Object.entries(dict)) {
    if (!value || typeof value !== 'string') continue;
    if (!HAS_LETTER.test(key)) continue;
    // clés pointées historiques (settings.xxx) : jamais affichées telles quelles
    if (/^[a-z][A-Za-z0-9]*\.[A-Za-z0-9_.]+$/.test(key)) continue;

    PLACEHOLDER.lastIndex = 0;
    if (!PLACEHOLDER.test(key)) {
      exact.set(key, value);
      continue;
    }

    PLACEHOLDER.lastIndex = 0;
    const groups: number[] = [];
    let source = '^';
    let last = 0;
    let longest = '';
    let m: RegExpExecArray | null;
    while ((m = PLACEHOLDER.exec(key))) {
      const lit = key.slice(last, m.index);
      source += escapeRe(lit) + '(.+?)';
      if (lit.trim().length > longest.length) longest = lit.trim();
      groups.push(Number(m[1]));
      last = m.index + m[0].length;
    }
    const tail = key.slice(last);
    source += escapeRe(tail) + '$';
    if (tail.trim().length > longest.length) longest = tail.trim();
    // un modèle sans aucun texte fixe (« {{0}} ») ne doit jamais s'appliquer
    if (longest.length < 2 || !HAS_LETTER.test(longest)) continue;
    patterns.push({ re: new RegExp(source), groups, out: value, lit: longest });
  }

  patterns.sort((a, b) => b.lit.length - a.lit.length);
  return { exact, patterns };
}

export class DomTranslator {
  private exact = new Map<string, string>();
  private patterns: Pattern[] = [];
  private enabled = false;
  private observer: MutationObserver | null = null;
  private texts = new WeakMap<Text, Rec>();
  private attrs = new WeakMap<Element, Map<string, Rec>>();

  constructor(
    private readonly root: () => Node | null,
    private readonly isExcluded: () => boolean = () => false,
  ) {}

  // ---------------------------------------------------------------- API
  /** Active (ou désactive) la traduction vers `dict` ; dict vide = français d'origine. */
  apply(dict: Dictionary | null): void {
    this.restoreAll();
    const hasDict = !!dict && Object.keys(dict).length > 0;
    if (!hasDict || this.isExcluded()) {
      this.enabled = false;
      this.disconnect();
      return;
    }
    const matcher = buildMatcher(dict as Dictionary);
    this.exact = matcher.exact;
    this.patterns = matcher.patterns;
    this.enabled = true;
    const root = this.root();
    if (!root) return;
    this.walk(root);
    this.connect(root);
  }

  /** Rétablit tous les textes d'origine et arrête la surveillance. */
  destroy(): void {
    this.restoreAll();
    this.enabled = false;
    this.disconnect();
  }

  /** Traduit une chaîne isolée (utile aux tests et aux messages dynamiques). */
  translate(text: string): string {
    const core = normalizeText(text);
    const out = this.lookup(core);
    if (out === null) return text;
    const lead = text.match(/^\s*/)?.[0] ?? '';
    const trail = text.match(/\s*$/)?.[0] ?? '';
    return lead + out + trail;
  }

  // ------------------------------------------------------------ lookup
  private lookup(core: string): string | null {
    if (!core || !HAS_LETTER.test(core)) return null;
    const hit = this.exact.get(core);
    if (hit !== undefined) return hit;
    if (core.includes('’')) {
      const alt = this.exact.get(core.replace(/’/g, "'"));
      if (alt !== undefined) return alt;
    }
    for (const p of this.patterns) {
      if (!core.includes(p.lit)) continue;
      const m = p.re.exec(core);
      if (!m) continue;
      const byNumber = new Map<number, string>();
      p.groups.forEach((n, i) => byNumber.set(n, m[i + 1]));
      return p.out.replace(PLACEHOLDER, (_, n) => byNumber.get(Number(n)) ?? '');
    }
    return null;
  }

  // ------------------------------------------------------------- walk
  private skipElement(el: Element): boolean {
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.getAttribute('translate') === 'no') return true;
    if (el.hasAttribute('data-no-i18n')) return true;
    if (el.classList.contains('notranslate')) return true;
    const ce = el.getAttribute('contenteditable');
    return ce === '' || ce === 'true';
  }

  private inExcludedSubtree(node: Node): boolean {
    let el: Element | null = node.nodeType === 1 ? (node as Element) : node.parentElement;
    while (el) {
      if (this.skipElement(el)) return true;
      el = el.parentElement;
    }
    return false;
  }

  private walk(node: Node): void {
    if (node.nodeType === 3) {
      this.processText(node as Text);
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
    if (node.nodeType === 1) {
      const el = node as Element;
      if (this.skipElement(el)) return;
      this.processAttrs(el);
    }
    for (let child = node.firstChild; child; ) {
      const next = child.nextSibling; // processText peut vider les nœuds suivants : on lit avant
      this.walk(child);
      child = next;
    }
  }

  // ---------------------------------------------------------- texts
  private runOf(node: Text): Text[] {
    const run: Text[] = [node];
    for (let p = node.previousSibling; p; p = p.previousSibling) {
      if (p.nodeType === 8) continue; // commentaires <!-- --> posés par React
      if (p.nodeType !== 3) break;
      run.unshift(p as Text);
    }
    for (let n = node.nextSibling; n; n = n.nextSibling) {
      if (n.nodeType === 8) continue;
      if (n.nodeType !== 3) break;
      run.push(n as Text);
    }
    return run;
  }

  private restoreText(node: Text): void {
    const rec = this.texts.get(node);
    if (rec && node.nodeValue === rec.out) node.nodeValue = rec.orig;
    this.texts.delete(node);
  }

  private processText(node: Text): void {
    if (!this.enabled || this.inExcludedSubtree(node)) return;

    const rec = this.texts.get(node);
    if (rec && node.nodeValue === rec.out) return; // déjà traduit, rien n'a changé

    const run = this.runOf(node);
    if (run.length > 1) {
      // Nœuds contigus : on repart de l'original pour toute la série, puis on tente la phrase entière.
      run.forEach((n) => this.restoreText(n));
      const joined = run.map((n) => n.nodeValue ?? '').join('');
      const out = this.lookup(normalizeText(joined));
      if (out !== null) {
        const lead = joined.match(/^\s*/)?.[0] ?? '';
        const trail = joined.match(/\s*$/)?.[0] ?? '';
        run.forEach((n, i) => {
          const orig = n.nodeValue ?? '';
          const next = i === 0 ? lead + out + trail : '';
          this.texts.set(n, { orig, out: next });
          n.nodeValue = next;
        });
        return;
      }
      run.forEach((n) => this.translateSingle(n));
      return;
    }
    this.translateSingle(node);
  }

  private translateSingle(node: Text): void {
    const current = node.nodeValue ?? '';
    const out = this.lookup(normalizeText(current));
    if (out === null) {
      this.texts.delete(node);
      return;
    }
    const lead = current.match(/^\s*/)?.[0] ?? '';
    const trail = current.match(/\s*$/)?.[0] ?? '';
    const next = lead + out + trail;
    if (next === current) return;
    this.texts.set(node, { orig: current, out: next });
    node.nodeValue = next;
  }

  // ------------------------------------------------------ attributes
  private attrNames(el: Element): string[] {
    const names: string[] = [...ATTRS];
    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') || '').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'reset') names.push('value');
    }
    return names;
  }

  private processAttrs(el: Element): void {
    if (!this.enabled) return;
    for (const name of this.attrNames(el)) this.processAttr(el, name);
  }

  private processAttr(el: Element, name: string): void {
    if (!this.enabled || this.inExcludedSubtree(el)) return;
    const current = el.getAttribute(name);
    if (current === null) return;
    let map = this.attrs.get(el);
    const rec = map?.get(name);
    if (rec && current === rec.out) return;
    const out = this.lookup(normalizeText(current));
    if (out === null) {
      map?.delete(name);
      return;
    }
    if (!map) {
      map = new Map();
      this.attrs.set(el, map);
    }
    map.set(name, { orig: current, out });
    el.setAttribute(name, out);
  }

  // --------------------------------------------------------- restore
  private restoreAll(): void {
    const root = this.root();
    if (!root) return;
    this.disconnect();
    const restore = (node: Node) => {
      if (node.nodeType === 3) {
        this.restoreText(node as Text);
        return;
      }
      if (node.nodeType === 1) {
        const el = node as Element;
        const map = this.attrs.get(el);
        if (map) {
          map.forEach((rec, name) => {
            if (el.getAttribute(name) === rec.out) el.setAttribute(name, rec.orig);
          });
          this.attrs.delete(el);
        }
      }
      for (let c = node.firstChild; c; c = c.nextSibling) restore(c);
    };
    restore(root);
  }

  // -------------------------------------------------------- observer
  private connect(root: Node): void {
    this.disconnect();
    if (typeof MutationObserver === 'undefined') return;
    this.observer = new MutationObserver((records) => this.onMutations(records));
    this.observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS, 'value'],
    });
  }

  private disconnect(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  private onMutations(records: MutationRecord[]): void {
    if (!this.enabled) return;
    const texts = new Set<Text>();
    const elements = new Set<Node>();
    const attrJobs: Array<[Element, string]> = [];

    for (const r of records) {
      if (r.type === 'childList') {
        r.addedNodes.forEach((n) => {
          if (n.nodeType === 3) texts.add(n as Text);
          else if (n.nodeType === 1) elements.add(n);
        });
      } else if (r.type === 'characterData') {
        if (r.target.nodeType === 3) texts.add(r.target as Text);
      } else if (r.type === 'attributes' && r.attributeName) {
        attrJobs.push([r.target as Element, r.attributeName]);
      }
    }

    // Nos propres écritures déclenchent des enregistrements : on les écarte après coup.
    elements.forEach((n) => this.walk(n));
    texts.forEach((t) => {
      if (t.isConnected) this.processText(t);
    });
    attrJobs.forEach(([el, name]) => {
      if (el.isConnected) this.processAttr(el, name);
    });
    this.observer?.takeRecords();
  }
}

export { isFrenchOnlyPath as isExcludedPath } from './languages';
