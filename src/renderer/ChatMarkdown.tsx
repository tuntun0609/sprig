import { memo, useRef, useState } from 'react'
import { Check, Copy, Image, WrapText } from 'kubai-icons-react/line'
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly'
import remarkGfm from 'remark-gfm'
import remend from 'remend'
import { FileReference, LinkLabel, linkText } from './ChatFiles'

const CodeBlock: Components['pre'] = ({ node, children }) => {
  const code = node?.children[0]
  const classes = code?.type === 'element' && code.properties.className
  const language = Array.isArray(classes) && classes.find(c => String(c).startsWith('language-'))
  const pre = useRef<HTMLPreElement>(null)
  const [wrap, setWrap] = useState(false)
  const [copied, setCopied] = useState(false)

  async function copy() {
    await navigator.clipboard.writeText((pre.current?.textContent ?? '').replace(/\n$/, ''))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return <div className="chat-code">
    <div className="chat-code-bar">
      <span>{language ? String(language).slice(9) : '代码'}</span>
      <button title="自动换行" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapText /></button>
      <button title={copied ? '已复制' : '复制代码'} onClick={copy}>{copied ? <Check /> : <Copy />}</button>
    </div>
    <pre ref={pre} style={{ whiteSpace: wrap ? 'pre-wrap' : 'pre' }}>{children}</pre>
  </div>
}

const web = /^https?:\/\//i
const RemoteImage: Components['img'] = ({ src, alt }) => {
  const [loaded, setLoaded] = useState('')
  if (typeof src !== 'string' || !web.test(src)) return <>{alt}</>
  return loaded === src
    ? <img src={src} alt={alt} referrerPolicy="no-referrer" />
    : <button className="chat-image" title={src} onClick={event => {
        event.preventDefault()
        setLoaded(src)
      }}>
        <Image />加载图片{alt && ` · ${alt}`}
      </button>
}

const components: Components = {
  pre: CodeBlock,
  p: ({ children }) => <p>{linkText(children)}</p>,
  li: ({ node, children, ...props }) => <li {...props}>{linkText(children)}</li>,
  td: ({ node, children, ...props }) => <td {...props}>{linkText(children)}</td>,
  strong: ({ children }) => <strong>{linkText(children)}</strong>,
  code: ({ node, children, ...props }) => {
    const code = <code {...props}>{children}</code>
    if (typeof children !== 'string' || children.includes('\n')) return code
    return <FileReference target={children} fallback={code}>{children}</FileReference>
  },
  img: RemoteImage,
  table: ({ children }) => <div className="tableWrapper"><table>{children}</table></div>,
  a: ({ href, children }) => href && web.test(href)
    ? <a href={href} title={href} target="_blank" rel="noopener noreferrer"><LinkLabel>{children}</LinkLabel></a>
    : <FileReference target={href || ''}><LinkLabel>{children}</LinkLabel></FileReference>
}

export default memo(function ChatMarkdown({ text, stream }: { text: string; stream?: string }) {
  const content = stream === undefined ? text : remend(stream)
  if (!content) return null
  return <div className="prose chat-markdown">
    <Markdown components={components} remarkPlugins={[remarkGfm, remarkCjkFriendly]}
      urlTransform={(url, key) => key === 'href' && /^file:\/\/\//i.test(url) ? url : defaultUrlTransform(url)}
      rehypePlugins={stream === undefined ? [rehypeHighlight] : []}>{content}</Markdown>
  </div>
})
