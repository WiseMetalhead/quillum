import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import TadpoleIcon from '~icons/svg-spinners/tadpole'
import { ApiError, apiRequest } from '../../api/client'
import { Icon } from '../../icons/Icon'
import type {
  AdminGlossaryBackfill, AdminGlossaryUsers, AdminMaintenancePayload, AdminSettingsPayload,
} from '../../types'
import { CustomSelect } from '../shared/CustomSelect'

type UserOption = AdminGlossaryUsers['items'][number]
type GlossaryMaintenanceData = Pick<AdminMaintenancePayload, 'glossaryBackfill' | 'glossarySchedule'>

type Props = GlossaryMaintenanceData & {
  onUpdate: (patch: Partial<GlossaryMaintenanceData>) => void
  onReload: () => void
  onMessage: (message: string) => void
  onError: (message: string) => void
}

export function GlossaryMaintenance({
  glossaryBackfill: run, glossarySchedule: schedule, onUpdate, onReload, onMessage, onError,
}: Props) {
  const { t, i18n } = useTranslation()
  const headingId = useId()
  const [query, setQuery] = useState('')
  const [users, setUsers] = useState<{
    query: string; items: UserOption[]; hasNext: boolean
  } | null>(null)
  const [failedQuery, setFailedQuery] = useState<string | null>(null)
  const [target, setTarget] = useState<UserOption | null>(null)
  const [starting, setStarting] = useState(false)
  const [enabledDraft, setEnabledDraft] = useState<boolean | null>(null)
  const [intervalDraft, setIntervalDraft] = useState<string | null>(null)
  const [savingSchedule, setSavingSchedule] = useState(false)
  const search = query.trim()
  const results = users?.query === search ? users : null
  const options = results?.items ?? []
  const busy = starting || run?.running === true
  const enabled = enabledDraft ?? (schedule.enabled.value === true)
  const interval = intervalDraft ?? String(schedule.intervalMinutes.value ?? '')
  const settingsChanged = enabled !== schedule.enabled.value
    || Number(interval) !== schedule.intervalMinutes.value

  useEffect(() => {
    const request = new AbortController()
    const timerId = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ search })
        const result = await apiRequest<AdminGlossaryUsers>(
          `/api/admin/maintenance/glossary/users/?${params}`, { signal: request.signal },
        )
        if (request.signal.aborted) return
        setUsers({ query: search, items: result.items, hasNext: result.hasMore })
        setFailedQuery(null)
      } catch {
        if (!request.signal.aborted) setFailedQuery(search)
      }
    }, search ? 250 : 0)
    return () => {
      window.clearTimeout(timerId)
      request.abort()
    }
  }, [search])

  async function startAnalysis() {
    setStarting(true)
    try {
      const result = await apiRequest<{ glossaryBackfill: AdminGlossaryBackfill }>(
        '/api/admin/maintenance/glossary/scan/',
        { method: 'POST', body: JSON.stringify({ userId: target?.id ?? null }) },
      )
      onUpdate(result)
    } catch (error) {
      const message = error instanceof ApiError && error.status === 409
        ? 'adminMaintenance.alreadyRunning'
        : error instanceof ApiError && error.code === 'glossary_backfill_user_invalid'
          ? 'adminMaintenance.glossaryBackfill.userUnavailable'
          : 'adminMaintenance.queueFailed'
      onError(t(message))
      onReload()
    } finally {
      setStarting(false)
    }
  }

  async function saveSchedule() {
    if (savingSchedule || !settingsChanged) return
    const values: Record<string, boolean | number> = {}
    if (schedule.enabled.editable && enabled !== schedule.enabled.value) {
      values[schedule.enabled.key] = enabled
    }
    if (schedule.intervalMinutes.editable && Number(interval) !== schedule.intervalMinutes.value) {
      values[schedule.intervalMinutes.key] = Number(interval)
    }
    if (!Object.keys(values).length) return
    setSavingSchedule(true)
    try {
      const result = await apiRequest<AdminSettingsPayload>('/api/admin/settings/', {
        method: 'PATCH',
        body: JSON.stringify({ values }),
      })
      const savedEnabled = result.items.find((item) => item.key === schedule.enabled.key)
      const savedInterval = result.items.find((item) => item.key === schedule.intervalMinutes.key)
      if (savedEnabled && savedInterval) {
        onUpdate({ glossarySchedule: { enabled: savedEnabled, intervalMinutes: savedInterval } })
      } else {
        onReload()
      }
      setEnabledDraft(null)
      setIntervalDraft(null)
      onMessage(t('adminSettings.saved'))
    } catch {
      onError(t('adminSettings.saveFailed'))
    } finally {
      setSavingSchedule(false)
    }
  }

  const formatCount = new Intl.NumberFormat(i18n.resolvedLanguage)
  const formatDate = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium', timeStyle: 'short',
  })

  return (
    <div className="adminMaintenanceRow adminGlossaryMaintenance" role="listitem" aria-labelledby={headingId}>
      <span className="adminMaintenanceRowIcon" aria-hidden="true"><Icon name="notebook-light" /></span>
      <div className="adminMaintenanceRowCopy">
        <strong id={headingId}>{t('adminMaintenance.glossaryBackfill.title')}</strong>
        <small>{t('adminMaintenance.glossaryBackfill.description')}</small>
        {run ? (
          <div className="adminGlossaryRun" role="status">
            <small>
              {t(run.source === 'scheduled'
                ? 'adminMaintenance.glossaryBackfill.lastScheduled'
                : 'adminMaintenance.glossaryBackfill.lastManual', {
                date: formatDate.format(new Date(run.requestedAt)),
                scope: run.allUsers
                  ? t('adminMaintenance.glossaryBackfill.allUsers')
                  : run.targetUser?.username ?? t('adminMaintenance.glossaryBackfill.deletedUser'),
              })}
            </small>
            <small>
              {t(run.running ? 'adminMaintenance.glossaryBackfill.running' : 'adminMaintenance.glossaryBackfill.finished', {
                processed: formatCount.format(run.processed),
                skipped: formatCount.format(run.skipped),
                failed: formatCount.format(run.failed),
              })}
            </small>
          </div>
        ) : <small>{t('adminMaintenance.glossaryBackfill.neverRun')}</small>}
      </div>
      <div className="adminGlossaryControls">
        <label>
          <span>{t('adminMaintenance.glossaryBackfill.scope')}</span>
          <CustomSelect
            value={target?.id ?? ''}
            aria-label={t('adminMaintenance.glossaryBackfill.scope')}
            disabled={busy}
            onChange={(event) => setTarget(
              options.find(({ id }) => String(id) === event.target.value) ?? null,
            )}
          >
            <option value="">{t('adminMaintenance.glossaryBackfill.allUsers')}</option>
            {target && !options.some(({ id }) => target.id === id) && (
              <option value={target.id}>{target.username}</option>
            )}
            {options.map(({ id, username }) => <option key={id} value={id}>{username}</option>)}
          </CustomSelect>
        </label>
        <label>
          <span>{t('adminMaintenance.glossaryBackfill.userSearch')}</span>
          <input type="search" value={query} disabled={busy} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <button
          type="button"
          className="adminCompactAction adminCompactActionPrimary spaceButton"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void startAnalysis()}
        >
          {busy ? <TadpoleIcon /> : <Icon name="play-light" />}
          {t(busy ? 'adminMaintenance.glossaryBackfill.inProgress' : 'adminMaintenance.glossaryBackfill.start')}
        </button>
        {failedQuery === search ? (
          <small className="adminGlossarySearchHint" role="status">
            {t('adminMaintenance.glossaryBackfill.usersLoadFailed')}
          </small>
        ) : results && (results.hasNext || (search && options.length === 0)) && (
          <small className="adminGlossarySearchHint" role="status">
            {t(results.hasNext ? 'adminMaintenance.glossaryBackfill.refineSearch' : 'adminMaintenance.glossaryBackfill.noUsers')}
          </small>
        )}
      </div>
      <form className="adminGlossaryControls adminGlossarySchedule" onSubmit={(event) => {
        event.preventDefault()
        void saveSchedule()
      }}>
        <label className="adminSettingToggle">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabledDraft(event.target.checked)}
            disabled={savingSchedule || !schedule.enabled.editable}
          />
          <span>{t('adminMaintenance.glossaryBackfill.autoRun')}</span>
        </label>
        <label>
          <span>{t('adminMaintenance.glossaryBackfill.interval')}</span>
          <input
            type="number"
            min={schedule.intervalMinutes.minimum ?? undefined}
            max={schedule.intervalMinutes.maximum ?? undefined}
            step={1}
            value={interval}
            required
            onChange={(event) => setIntervalDraft(event.target.value)}
            disabled={savingSchedule || !schedule.intervalMinutes.editable}
          />
        </label>
        <button
          type="submit"
          className="adminCompactAction adminCompactActionPrimary spaceButton"
          disabled={savingSchedule || !settingsChanged}
          aria-busy={savingSchedule}
        >
          {t('common.save')}
        </button>
        {(schedule.enabled.locked || schedule.intervalMinutes.locked) && (
          <small className="adminGlossarySearchHint">{t('adminSettings.environmentLead')}</small>
        )}
      </form>
    </div>
  )
}
