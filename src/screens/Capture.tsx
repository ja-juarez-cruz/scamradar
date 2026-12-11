import { useEffect, useState } from 'react'
import type { Locale } from '../../server/engine/types.ts'
import { shrinkImage } from '../lib/image.ts'
import type { Strings } from '../lib/i18n.ts'
import type { Account } from '../useAccount.ts'
import { SignInForm } from './Account.tsx'

interface Props {
  t: Strings
  locale: Locale
  account: Account
  imagesLeft?: number
  onCheck: (image: string) => void
}

/** Everyone sees it; without an account it explains why one is needed and offers to create it. */
export function Capture({ t, locale, account, imagesLeft, onCheck }: Props) {
  const c = t.capture
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  // The preview's address holds the image in memory: free it when it changes or the screen closes.
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  const submit = async () => {
    if (!file) return
    setBusy(true)
    setFailed(false)
    try {
      onCheck(await shrinkImage(file))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <div>
      <h1 tabIndex={-1}>{c.title}</h1>
      <p className="lead">{c.lead}</p>
    </div>
  )

  if (!account.available) return <main>{header}<p className="note">{t.account.unavailable}</p></main>
  if (account.user === undefined) return <main>{header}<p className="small" role="status">{t.account.checking}</p></main>
  if (!account.user) {
    return (
      <main>
        {header}
        <section className="hint" aria-labelledby="why">
          <h2 id="why">{c.whyTitle}</h2>
          <p>{c.why}</p>
        </section>
        <SignInForm t={t} locale={locale} onSignedIn={account.refresh} startWith="up" returnTo="#/capture" />
      </main>
    )
  }

  const out = imagesLeft === 0
  return (
    <main>
      {header}
      <section className="card stack ask">
        <label className="button" htmlFor="capture-file">{file ? c.change : c.choose}</label>
        <input
          id="capture-file" className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/*"
          onChange={(event) => {
            const chosen = event.target.files?.[0] ?? null
            setFile(chosen)
            setPreview(chosen ? URL.createObjectURL(chosen) : '')
            setFailed(false)
          }}
        />
        {preview && <img className="capture-preview" src={preview} alt={c.preview} />}
        {failed && <p className="field-error" role="alert">{c.unreadable}</p>}
        {out && <p className="field-error" role="alert">{t.errors.image_limit}</p>}
        <button className="button primary" disabled={!file || busy || out} onClick={() => void submit()}>{busy ? c.preparing : c.check}</button>
        <p className="small">{imagesLeft === undefined ? c.perDay : c.left(imagesLeft)} {c.privacy}</p>
      </section>
    </main>
  )
}
