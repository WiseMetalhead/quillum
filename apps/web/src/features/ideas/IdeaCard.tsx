import { useTranslation } from 'react-i18next'
import { API_BASE } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type { IdeaItem } from '../../types'
import { AudioWaveform } from '../shared/AudioNotePlayer'
import { ContextActionMenuButton } from '../shared/ContextActionMenu'
import type { LibraryAction } from '../shared/MobileLibraryActionSheet'
import { PrivateImage } from '../shared/PrivateImage'

const cardDetails = {
  image: { icon: 'gallery-light', openLabel: 'ideas.openImage' },
  text: { icon: 'notes-light', openLabel: 'ideas.openText' },
  audio: { icon: 'microphone-3-linear', openLabel: 'ideas.openAudio' },
} as const

export function IdeaCard({ item, onOpen, onAttach, onDelete }: {
  item: IdeaItem
  onOpen: () => void
  onAttach: () => void
  onDelete: () => void
}) {
  const { t, i18n } = useTranslation()
  const { icon, openLabel } = cardDetails[item.kind]
  const title = item.title || t('ideas.untitled')
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'en', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(item.updatedAt))
  const actions: LibraryAction[] = [{
    key: 'open',
    label: t(openLabel),
    icon: <Icon name={icon} />,
    onSelect: onOpen,
  }]
  if (item.kind !== 'image') {
    actions.push({
      key: 'attach',
      label: t('ideas.attachToManuscript'),
      icon: <Icon name="widget-light" />,
      onSelect: onAttach,
    })
  }
  actions.push({
    key: 'delete',
    label: t('ideas.delete'),
    icon: <Icon name="trash-bin-trash-light" />,
    danger: true,
    separatorBefore: true,
    onSelect: onDelete,
  })

  return (
    <ContextActionMenuButton
      className={`ideaCard ${item.kind} spaceButton`}
      ariaLabel={t(openLabel)}
      menuTitle={title}
      actions={actions}
      onClick={onOpen}
    >
      <strong className="ideaCardTitle">{title}</strong>
      {item.kind === 'image' && item.image && (
        <PrivateImage src={`${API_BASE}${item.image.previewUrl}`} alt="" loading="lazy" decoding="async" />
      )}
      {item.kind === 'text' && item.preview && (
        <span className="ideaTextCardContent"><span>{item.preview}</span></span>
      )}
      {item.kind === 'audio' && (
        <span className="ideaAudioCardContent">
          <Icon name={icon} />
          {item.audio && <AudioWaveform values={item.audio.waveform} compact />}
        </span>
      )}
      <span className="ideaCardMeta">
        <Icon name={icon} />
        <time dateTime={item.updatedAt}>{date}</time>
      </span>
    </ContextActionMenuButton>
  )
}
