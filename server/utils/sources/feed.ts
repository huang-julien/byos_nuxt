import { XMLParser } from 'fast-xml-parser'

// `cachedSource` and the like are auto-imported: a screen imports this file, and an explicit import would give it a cache of its own

export interface Feed {
  title: string
  items: Array<{ title: string, date: number | null }>
}

const ACCENTS: Record<string, string> = { grave: '\u0300', acute: '\u0301', circ: '\u0302', tilde: '\u0303', uml: '\u0308', ring: '\u030A', cedil: '\u0327' }

export function parseFeed(xml: string): Feed {
  const root = parser.parse(xml) as Record<string, any>
  // RSS 2, RSS 1 (RDF) and Atom
  const channel = root.rss?.channel || root['rdf:RDF']?.channel
  const entries = channel ? many(channel.item ?? root['rdf:RDF']?.item) : many(root.feed?.entry)
  if (!channel && !root.feed) throw new Error('Not an RSS or Atom feed')
  const title = (node: unknown) => line(channel || isHtml(node) ? plain(text(node)) : text(node))
  return {
    title: title((channel || root.feed).title),
    items: entries
      .map((entry: Record<string, unknown>) => ({
        title: title(entry.title),
        date: date(entry.pubDate ?? entry['dc:date'] ?? entry.updated ?? entry.published),
      }))
      .filter(item => item.title),
  }
}

export const fetchFeed = (url: string, allowPrivate = false) =>
  loadSource(() => {
    if (!/^https?:\/\//.test(url)) throw new Error('Set the address of a feed in the dashboard')
    return cachedSource(`feed:${url}`, 10 * 60, async () =>
      parseFeed(await fetchSource(url, { accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml', allowPrivate })))
  })

const parser = new XMLParser({ ignoreAttributes: name => name !== 'type', processEntities: true, htmlEntities: true, parseTagValue: false })

const many = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value])
// a node is a string, or an object when it has attributes or markup inside
const text = (node: unknown): string =>
  typeof node === 'object' && node ? String((node as Record<string, unknown>)['#text'] ?? '') : String(node ?? '')
const line = (value: string) => value.replace(/\s+/g, ' ').trim()
const isHtml = (node: unknown) => (node as Record<string, unknown> | undefined)?.['@_type'] === 'html'

// Titles are HTML in RSS, and in Atom when they say so: `Two <b>bold</b>` or `Tom &amp; Jerry` once out of the XML.
// A tag starts with a letter right after `<`, so `a < b and c > d` has none.
function plain(html: string) {
  const escaped = html
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&([a-z])(grave|acute|circ|tilde|uml|ring|cedil);/gi, (_, letter, accent) => (letter + ACCENTS[accent.toLowerCase()]).normalize())
    .replace(/</g, '&lt;')
  return text(parser.parse(`<t>${escaped}</t>`).t)
}

function date(value: unknown) {
  const time = Date.parse(text(value))
  return Number.isNaN(time) ? null : time
}
