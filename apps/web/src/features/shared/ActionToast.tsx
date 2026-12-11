import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../icons/Icon'
import './ActionToast.css'

const toastDurationMs = 5000

type ActionToastProps = {
  kind: 'success' | 'error'
  text: string
  onDismiss: () => void
  children?: ReactNode
}

export function ActionToast({ kind, text, onDismiss, children }: ActionToastProps) {
  const { t } = useTranslation()

  useEffect(() => {
    const timeout = window.setTimeout(onDismiss, toastDurationMs)
    return () => window.clearTimeout(timeout)
  }, [onDismiss])

  return (
    <div className={`actionToast ${kind}`} style={{ '--toast-duration': `${toastDurationMs}ms` } as CSSProperties}>
      <div className="actionToastContent">
        <span className="actionToastText" role={kind === 'error' ? 'alert' : 'status'}>{text}</span>
        {children}
      </div>
      <button
        type="button"
        className="actionToastClose"
        aria-label={t('common.close')}
        onClick={onDismiss}
      >
        <Icon name="close-light" />
      </button>
      <span className="actionToastProgress" aria-hidden="true" />
    </div>
  )
}
