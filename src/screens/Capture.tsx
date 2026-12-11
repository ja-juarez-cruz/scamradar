import { useEffect, useState } from 'react'
import { shrinkImage } from '../lib/image.ts'
import type { Strings } from '../lib/i18n.ts'
import type { Account } from '../useAccount.ts'

interface Props {
  t: Strings
  account: Account
  imagesLeft?: number
  onCheck: (image: string) => void
}

/** The screenshot tab of the home card. Without an account it explains why one is needed; the form to create it sits below the card. */
export function CapturePanel({ t, account, imagesLeft, onCheck }: Props) {
  const c = t.capture
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  // The preview's address holds the image in memory: free it when it changes or the panel closes.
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

  const lead = <p className="small">{c.lead}</p>
  if (!account.available) return <>{lead}<p className="note">{t.account.unavailable}</p></>
  if (account.user === undefined) return <>{lead}<p className="small" role="status">{t.account.checking}</p></>
  if (!account.user) {
    return (
      <>
        {lead}
        <section className="hint" aria-labelledby="why">
          <h2 id="why">{c.whyTitle}</h2>
          <p>{c.why}</p>
          <button type="button" className="button" onClick={() => {
            const email = document.getElementById('email')
            email?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            email?.focus({ preventScroll: true })
          }}>{c.createAccount}</button>
        </section>
      </>
    )
  }

  const out = imagesLeft === 0
  return (
    <>
      {lead}
      <label className="drop" htmlFor="capture-file">
        {preview ? <img className="capture-preview" src={preview} alt={c.preview} /> : <span className="drop-empty">{c.choose}</span>}
      </label>
      <input
        id="capture-file" className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/*"
        onChange={(event) => {
          const chosen = event.target.files?.[0] ?? null
          setFile(chosen)
          setPreview(chosen ? URL.createObjectURL(chosen) : '')
          setFailed(false)
        }}
      />
      {file && <label className="button" htmlFor="capture-file">{c.change}</label>}
      {failed && <p className="field-error" role="alert">{c.unreadable}</p>}
      {out && <p className="field-error" role="alert">{t.errors.image_limit}</p>}
      <button className="button primary" disabled={!file || busy || out} onClick={() => void submit()}>{busy ? c.preparing : c.check}</button>
      <p className="small">{imagesLeft === undefined ? c.perDay : c.left(imagesLeft)} {c.privacy}</p>
    </>
  )
}
