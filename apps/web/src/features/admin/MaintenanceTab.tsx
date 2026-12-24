import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import TadpoleIcon from '~icons/svg-spinners/tadpole'
import { ApiError, apiRequest } from '../../api/client'
import { Icon, type IconName } from '../../icons/Icon'
import type { AdminGlossaryBackfill, AdminMaintenancePayload, AdminMaintenanceRun } from '../../types'
import { TadpoleLoadingState } from '../shared/TadpoleLoadingState'

type MaintenanceAction = 'news' | 'contests'

type MaintenanceTabProps = {
  onMessage: (message: string) => void
  onError: (message: string) => void
}

const POLL_INTERVAL_MS = 1_500
const WATCHED_TASKS_STORAGE_KEY = 'quillum.adminMaintenance.watchedTasks'
const ACTIVE_STATUSES = new Set(['running', 'retrying'])
const ACTIONS: Array<{ id: MaintenanceAction; icon: IconName }> = [
  { id: 'news', icon: 'document-light' },
  { id: 'contests', icon: 'cup-star-light' },
]

function isActive(run: AdminMaintenanceRun | null) {
  return run !== null && ACTIVE_STATUSES.has(run.status)
}

function storedWatchedTaskIds() {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(WATCHED_TASKS_STORAGE_KEY) ?? '[]')
    return new Set<string>(Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [])
  } catch {
    return new Set<string>()
  }
}

export function MaintenanceTab({ onMessage, onError }: MaintenanceTabProps) {
  const { t, i18n } = useTranslation()
  const [payload, setPayload] = useState<AdminMaintenancePayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [startingBackfill, setStartingBackfill] = useState(false)
  const watchedTaskIds = useRef(storedWatchedTaskIds())

  const persistWatchedTaskIds = useCallback(() => {
    try {
      window.sessionStorage.setItem(
        WATCHED_TASKS_STORAGE_KEY,
        JSON.stringify(Array.from(watchedTaskIds.current)),
      )
    } catch {
      // The live status still works when session storage is unavailable.
    }
  }, [])

  const applyPayload = useCallback((nextPayload: AdminMaintenancePayload, announce: boolean) => {
    for (const action of ACTIONS) {
      const run = nextPayload.actions[action.id]
      if (run !== null && isActive(run)) {
        watchedTaskIds.current.add(run.taskId)
        persistWatchedTaskIds()
        continue
      }
      if (!announce || run === null || !watchedTaskIds.current.has(run.taskId)) continue
      watchedTaskIds.current.delete(run.taskId)
      persistWatchedTaskIds()
      if (run.status === 'succeeded') {
        onMessage(t(`adminMaintenance.${action.id}.success`))
      } else if (run.status !== 'revoked') {
        onError(t(`adminMaintenance.${action.id}.failed`))
      }
    }
    setPayload(nextPayload)
  }, [onError, onMessage, persistWatchedTaskIds, t])

  const loadStatus = useCallback(async (announce = true, reportError = false) => {
    try {
      const nextPayload = await apiRequest<AdminMaintenancePayload>('/api/admin/maintenance/')
      applyPayload(nextPayload, announce)
    } catch {
      if (reportError) {
        onError(t('adminMaintenance.loadFailed'))
      }
    } finally {
      setLoading(false)
    }
  }, [applyPayload, onError, t])

  useEffect(() => {
    let active = true
    void apiRequest<AdminMaintenancePayload>('/api/admin/maintenance/')
      .then((nextPayload) => {
        if (active) applyPayload(nextPayload, true)
      })
      .catch(() => {
        if (active) onError(t('adminMaintenance.loadFailed'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [applyPayload, onError, t])

  const hasActiveAction = useMemo(
    () => payload !== null && (payload.glossaryBackfill?.running || ACTIONS.some((action) => isActive(payload.actions[action.id]))),
    [payload],
  )

  useEffect(() => {
    if (!hasActiveAction) return undefined
    const intervalId = window.setInterval(() => {
      void loadStatus(true, false)
    }, POLL_INTERVAL_MS)
    return () => window.clearInterval(intervalId)
  }, [hasActiveAction, loadStatus])

  async function runAction(action: MaintenanceAction) {
    if (!payload?.regionalFeaturesEnabled || isActive(payload.actions[action])) return
    try {
      const response = await apiRequest<{ action: MaintenanceAction; run: AdminMaintenanceRun }>(
        `/api/admin/maintenance/${action}/refresh/`,
        { method: 'POST' },
      )
      watchedTaskIds.current.add(response.run.taskId)
      persistWatchedTaskIds()
      setPayload((current) => current && {
        ...current,
        actions: { ...current.actions, [action]: response.run },
      })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'maintenance_already_running') {
        onError(t('adminMaintenance.alreadyRunning'))
        await loadStatus(false, false)
        return
      }
      if (error instanceof ApiError && error.code === 'regional_features_disabled') {
        await loadStatus(false, true)
        return
      }
      onError(t('adminMaintenance.queueFailed'))
    }
  }

  async function runGlossaryBackfill() {
    setStartingBackfill(true)
    try {
      const result = await apiRequest<{ glossaryBackfill: AdminGlossaryBackfill }>(
        '/api/admin/maintenance/glossary/scan/',
        { method: 'POST' },
      )
      setPayload((current) => current && { ...current, glossaryBackfill: result.glossaryBackfill })
    } catch (error) {
      onError(t(error instanceof ApiError && error.status === 409
        ? 'adminMaintenance.alreadyRunning' : 'adminMaintenance.queueFailed'))
      void loadStatus(false, false)
    } finally {
      setStartingBackfill(false)
    }
  }

  if (loading && payload === null) {
    return <TadpoleLoadingState className="adminSettingsLoading" label={t('adminMaintenance.loading')} />
  }

  if (!payload) return null
  const backfill = payload.glossaryBackfill
  const backfillBusy = startingBackfill || backfill?.running
  const formatCount = new Intl.NumberFormat(i18n.resolvedLanguage)

  return (
    <section className="panel adminMaintenancePanel">
      <header className="adminSettingsSectionHeader adminMaintenanceHeader">
        <Icon name="sledgehammer-light" />
        <h2>{t('adminMaintenance.title')}</h2>
      </header>
      <p className="adminSettingsSectionLead">{t('adminMaintenance.description')}</p>

      <div className="adminMaintenanceList" role="list">
        {payload.regionalFeaturesEnabled && ACTIONS.map((action) => {
          const running = isActive(payload?.actions[action.id] ?? null)
          return (
            <div className="adminMaintenanceRow" role="listitem" key={action.id}>
              <span className="adminMaintenanceRowIcon" aria-hidden="true">
                <Icon name={action.icon} />
              </span>
              <span className="adminMaintenanceRowCopy">
                <strong>{t(`adminMaintenance.${action.id}.title`)}</strong>
                <small>{t(`adminMaintenance.${action.id}.description`)}</small>
              </span>
              <button
                type="button"
                className="adminMaintenanceAction adminCompactAction adminCompactActionPrimary spaceButton"
                disabled={running}
                aria-busy={running}
                aria-label={t(
                  running
                    ? 'adminMaintenance.refreshingAction'
                    : 'adminMaintenance.refreshAction',
                  { title: t(`adminMaintenance.${action.id}.title`) },
                )}
                onClick={() => void runAction(action.id)}
              >
                {running ? (
                  <TadpoleIcon />
                ) : (
                  <>
                    <Icon name="restart-light" className="adminMaintenanceDesktopActionIcon" />
                    <Icon name="play-light" className="adminMaintenanceMobileActionIcon" />
                  </>
                )}
                <span>
                  {t(running ? 'adminMaintenance.refreshing' : 'adminMaintenance.refresh')}
                </span>
              </button>
            </div>
          )
        })}
        <div className="adminMaintenanceRow" role="listitem">
          <span className="adminMaintenanceRowIcon" aria-hidden="true">
            <Icon name="notebook-light" />
          </span>
          <span className="adminMaintenanceRowCopy">
            <strong>{t('adminMaintenance.glossaryBackfill.title')}</strong>
            <small>{t('adminMaintenance.glossaryBackfill.description')}</small>
            {backfill && (
              <small role="status">
                {t(backfill.running ? 'adminMaintenance.glossaryBackfill.running' : 'adminMaintenance.glossaryBackfill.finished', {
                  processed: formatCount.format(backfill.processed),
                  skipped: formatCount.format(backfill.skipped),
                  failed: formatCount.format(backfill.failed),
                })}
              </small>
            )}
          </span>
          {(!backfill || backfillBusy || backfill.failed > 0) && (
            <button type="button" className="adminMaintenanceAction adminCompactAction adminCompactActionPrimary spaceButton"
              disabled={backfillBusy} aria-busy={backfillBusy} aria-label={t('adminMaintenance.glossaryBackfill.title')}
              onClick={() => void runGlossaryBackfill()}>
              {backfillBusy ? <TadpoleIcon /> : (
                <>
                  <Icon name="restart-light" className="adminMaintenanceDesktopActionIcon" />
                  <Icon name="play-light" className="adminMaintenanceMobileActionIcon" />
                </>
              )}
              <span>{t(backfillBusy ? 'adminMaintenance.glossaryBackfill.inProgress' : 'adminMaintenance.glossaryBackfill.start')}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
