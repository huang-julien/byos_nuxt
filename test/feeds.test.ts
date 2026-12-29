import { describe, expect, it } from 'vitest'
import { parseFeed } from '../server/utils/sources/feed'

const titles = (...nodes: string[]) =>
  parseFeed(`<rss><channel><title>News</title>${nodes.map(node => `<item>${node}</item>`).join('')}</channel></rss>`).items.map(item => item.title)

describe('parseFeed', () => {
  it('reads RSS', () => {
    const feed = parseFeed(`<rss><channel><title>News</title>
      <item><title>One &amp; only</title><pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title><![CDATA[Two <b>bold</b>]]></title></item></channel></rss>`)
    expect(feed).toEqual({
      title: 'News',
      items: [{ title: 'One & only', date: Date.UTC(2026, 11, 28, 10) }, { title: 'Two bold', date: null }],
    })
  })

  it('reads Atom', () => {
    const feed = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title type="text">Blog</title>
      <entry><title type="html">Hello</title><updated>2026-12-28T10:00:00Z</updated></entry></feed>`)
    expect(feed).toEqual({ title: 'Blog', items: [{ title: 'Hello', date: Date.UTC(2026, 11, 28, 10) }] })
  })

  it('keeps numbers as they are written', () => {
    expect(titles('<title>007</title>', '<title>1.10</title>', '<title>1e3</title>')).toEqual(['007', '1.10', '1e3'])
  })

  it('keeps comparisons, and drops tags', () => {
    expect(titles('<title>a &lt; b and c &gt; d</title>', '<title><![CDATA[a < b and c > d]]></title>', '<title>&lt;i&gt;New&lt;/i&gt;: x &lt; 3</title>'))
      .toEqual(['a < b and c > d', 'a < b and c > d', 'New: x < 3'])
  })

  it('decodes entities inside CDATA, once', () => {
    expect(titles('<title><![CDATA[Tom &amp; Jerry&#8217;s caf&eacute;]]></title>', '<title><![CDATA[The &lt;b&gt; tag, AT&T]]></title>'))
      .toEqual(['Tom & Jerry\u2019s caf\u00E9', 'The <b> tag, AT&T'])
  })

  it('reads an Atom title as HTML only when it is', () => {
    const feed = parseFeed(`<feed><title>Blog</title>
      <entry><title type="text">Using &amp;amp; and &lt;br&gt;</title></entry>
      <entry><title type="html">Using &amp;amp; &lt;b&gt;now&lt;/b&gt;</title></entry></feed>`)
    expect(feed.items.map(item => item.title)).toEqual(['Using &amp; and <br>', 'Using & now'])
  })

  it('refuses anything else', () => {
    expect(() => parseFeed('<html><body>Not found</body></html>')).toThrow('Not an RSS or Atom feed')
  })
})
