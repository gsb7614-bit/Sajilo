import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Download, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { auth, db, googleProvider } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import type { DiscordUser, GuildBundle, RegisteredCommand } from '../types/dashboard';
import {
  EmptyState,
  GuildSelectionGate,
  InlineBanner,
  PageHeader,
  SurfaceCard,
  ToggleSwitch,
  formatDateTime,
} from '../components/ui/Primitives';

type SettingsTab =
  | 'general'
  | 'autoresponses'
  | 'custom-commands'
  | 'workflows'
  | 'permissions'
  | 'starboard'
  | 'backups';

export function SettingsPage({
  user,
  selectedGuildId,
  selectedGuildName,
  bundle,
  commands,
  theme,
  onSetTheme,
  loggingIn,
  onLogin,
  onSelectServerPage,
  onRefreshBundle,
}: {
  user: DiscordUser | null;
  selectedGuildId: string;
  selectedGuildName: string | null;
  bundle: GuildBundle | null;
  commands: RegisteredCommand[];
  theme: 'dark' | 'light';
  onSetTheme: (theme: 'dark' | 'light') => void;
  loggingIn: boolean;
  onLogin: () => void;
  onSelectServerPage: () => void;
  onRefreshBundle: () => Promise<void>;
}) {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [prefix, setPrefix] = useState('!');
  const [locale, setLocale] = useState('en');
  const [modLogChannel, setModLogChannel] = useState('');
  const [muteRoleId, setMuteRoleId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Auto-responses state
  const [arTrigger, setArTrigger] = useState('');
  const [arResponse, setArResponse] = useState('');
  const [arMode, setArMode] = useState<'contains' | 'exact'>('contains');

  // Custom commands state
  const [ccName, setCcName] = useState('');
  const [ccResponse, setCcResponse] = useState('');
  const [ccEmbed, setCcEmbed] = useState(false);

  // Workflows state
  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] = useState('member_join');
  const [wfChannelId, setWfChannelId] = useState('');
  const [wfPayload, setWfPayload] = useState('');

  // Permissions state
  const [permCmd, setPermCmd] = useState(commands[0]?.name || 'ban');
  const [permRoleId, setPermRoleId] = useState('');
  const [permAllow, setPermAllow] = useState(true);

  // Starboard state
  const [sbEnabled, setSbEnabled] = useState(false);
  const [sbChannelId, setSbChannelId] = useState('');
  const [sbThreshold, setSbThreshold] = useState(3);
  const [sbEmoji, setSbEmoji] = useState('⭐');

  // Optional Firebase Cloud Workspace Sync state
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [fbSyncStatus, setFbSyncStatus] = useState<string | null>(null);
  const [fbError, setFbError] = useState<string | null>(null);

  useEffect(() => {
    if (bundle?.settings) {
      setPrefix(bundle.settings.prefix);
      setLocale(bundle.settings.locale);
      setModLogChannel(bundle.settings.modLogChannel);
      setMuteRoleId(bundle.settings.muteRoleId);
    }
    if (bundle?.starboardConfig) {
      setSbEnabled(bundle.starboardConfig.enabled);
      setSbChannelId(bundle.starboardConfig.channelId);
      setSbThreshold(bundle.starboardConfig.threshold);
      setSbEmoji(bundle.starboardConfig.emoji);
    }
  }, [bundle?.settings, bundle?.starboardConfig]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (current) => {
      setFbUser(current);
    });
    return () => unsub();
  }, []);

  const handleSaveGuildSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId || !bundle) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/settings`, {
        method: 'PUT',
        body: JSON.stringify({
          prefix,
          locale,
          modLogChannel,
          muteRoleId,
          disabledCommands: bundle.settings.disabledCommands,
        }),
      });
      setSuccess('Server settings saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAutoResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/autoresponses`, {
        method: 'POST',
        body: JSON.stringify({ triggerText: arTrigger, responseText: arResponse, matchMode: arMode }),
      });
      setArTrigger('');
      setArResponse('');
      setSuccess('Auto-response saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create auto-response.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/custom-commands`, {
        method: 'POST',
        body: JSON.stringify({ name: ccName, responseText: ccResponse, embed: ccEmbed }),
      });
      setCcName('');
      setCcResponse('');
      setSuccess('Custom command saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save custom command.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/workflows`, {
        method: 'POST',
        body: JSON.stringify({
          name: wfName,
          triggerEvent: wfTrigger,
          actionType: 'send_message',
          targetChannelId: wfChannelId,
          actionPayload: wfPayload,
        }),
      });
      setWfName('');
      setWfPayload('');
      setSuccess('Workflow created.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workflow.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePermission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/permissions`, {
        method: 'POST',
        body: JSON.stringify({ commandName: permCmd, roleId: permRoleId, allow: permAllow }),
      });
      setPermRoleId('');
      setSuccess('Command permission rule saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save permission rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStarboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/starboard/config`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled: sbEnabled,
          channelId: sbChannelId,
          threshold: sbThreshold,
          emoji: sbEmoji,
        }),
      });
      setSuccess('Starboard configuration saved.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save starboard config.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBackup = async () => {
    if (!selectedGuildId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/guilds/${selectedGuildId}/backups`, { method: 'POST' });
      setSuccess('Server configuration & structure snapshot created.');
      await onRefreshBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create server backup.');
    } finally {
      setSaving(false);
    }
  };

  const handleConnectFirebase = async () => {
    setFbError(null);
    setFbSyncStatus(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const userRef = doc(db, 'users', cred.user.uid);
      const existingSnap = await getDoc(userRef).catch((err) =>
        handleFirestoreError(err, OperationType.GET, `users/${cred.user.uid}`)
      );
      if (existingSnap && existingSnap.exists()) {
        const data = existingSnap.data();
        if (data?.theme === 'light' || data?.theme === 'dark') {
          onSetTheme(data.theme);
        }
      }
      setFbSyncStatus('Connected to Firebase Cloud Sync.');
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Firebase sign-in failed.');
    }
  };

  const handleBackupToFirestore = async () => {
    if (!fbUser) return;
    setFbError(null);
    setFbSyncStatus(null);
    try {
      const userPath = `users/${fbUser.uid}`;
      await setDoc(doc(db, 'users', fbUser.uid), {
        uid: fbUser.uid,
        theme,
        pinnedGuildIds: selectedGuildId ? [selectedGuildId] : [],
        compactTables: true,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.WRITE, userPath));

      if (selectedGuildId) {
        const wsPath = `workspaces/${selectedGuildId}`;
        await setDoc(doc(db, 'workspaces', selectedGuildId), {
          ownerUid: fbUser.uid,
          guildId: selectedGuildId,
          guildName: selectedGuildName || selectedGuildId,
          prefix: prefix || '!',
          locale: locale || 'en',
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.WRITE, wsPath));
      }

      setFbSyncStatus('Preferences and server snapshot synced to Firestore.');
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Firestore sync failed.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Server Configuration"
        description="Manage server prefix, automation rules, custom commands, workflows, permissions, starboard, backups, and cloud sync."
      />

      {error ? <InlineBanner variant="error" message={error} onDismiss={() => setError(null)} /> : null}
      {success ? <InlineBanner variant="success" message={success} onDismiss={() => setSuccess(null)} /> : null}

      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F1F5F9] dark:bg-[#14161D] border border-[#E2E8F0] dark:border-[#262934] overflow-x-auto">
        {[
          { id: 'general', label: 'General & Sync' },
          { id: 'autoresponses', label: 'Auto-Responses' },
          { id: 'custom-commands', label: 'Custom Commands' },
          { id: 'workflows', label: 'Workflows' },
          { id: 'permissions', label: 'Permissions' },
          { id: 'starboard', label: 'Starboard' },
          { id: 'backups', label: 'Backups' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as SettingsTab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-white dark:bg-[#181B23] text-[#0F172A] dark:text-[#E2E8F0] shadow-sm'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#E2E8F0]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'general' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SurfaceCard className="p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Dashboard Appearance
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Switch between Deep Onyx (#0D0E12) Dark and crisp Light mode.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSetTheme('dark')}
                className={`flex-1 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  theme === 'dark'
                    ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                    : 'border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                Dark Mode
              </button>
              <button
                type="button"
                onClick={() => onSetTheme('light')}
                className={`flex-1 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  theme === 'light'
                    ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                    : 'border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]'
                }`}
              >
                Light Mode
              </button>
            </div>

            <div className="pt-4 border-t border-[#E2E8F0] dark:border-[#262934] space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                  Firestore Cloud Workspace Sync
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Optionally back up your theme preferences and active server snapshot to Cloud Firestore.
                </p>
              </div>
              {fbError ? <InlineBanner variant="error" message={fbError} /> : null}
              {fbSyncStatus ? <InlineBanner variant="success" message={fbSyncStatus} /> : null}

              {fbUser ? (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8] truncate">
                    {fbUser.email || fbUser.uid}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleBackupToFirestore()}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
                    >
                      Sync Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void signOut(auth)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#64748B] dark:text-[#94A3B8]"
                    >
                      Disconnect
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConnectFirebase()}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#181B23]"
                >
                  Connect Google Cloud Sync
                </button>
              )}
            </div>
          </SurfaceCard>

          {!user || !selectedGuildId || !bundle ? (
            <GuildSelectionGate
              authenticated={Boolean(user)}
              hasSelectedGuild={Boolean(selectedGuildId)}
              onLogin={onLogin}
              onSelectServerPage={onSelectServerPage}
              loggingIn={loggingIn}
              title="Server Settings"
            />
          ) : (
            <SurfaceCard className="p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                Core Server Settings (/serverconfig)
              </h2>
              <form onSubmit={handleSaveGuildSettings} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Prefix
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={5}
                      value={prefix}
                      onChange={(e) => setPrefix(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Locale
                    </label>
                    <select
                      value={locale}
                      onChange={(e) => setLocale(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                    >
                      <option value="en">English (en)</option>
                      <option value="ne">Nepali (ne)</option>
                      <option value="es">Spanish (es)</option>
                      <option value="fr">French (fr)</option>
                      <option value="de">German (de)</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Moderation Log Channel ID
                  </label>
                  <input
                    type="text"
                    value={modLogChannel}
                    onChange={(e) => setModLogChannel(e.target.value)}
                    placeholder="Discord Channel ID"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                    Muted Role ID
                  </label>
                  <input
                    type="text"
                    value={muteRoleId}
                    onChange={(e) => setMuteRoleId(e.target.value)}
                    placeholder="Discord Role ID"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9] disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Server Settings'}
                  </button>
                </div>
              </form>
            </SurfaceCard>
          )}
        </div>
      ) : !user || !selectedGuildId || !bundle ? (
        <GuildSelectionGate
          authenticated={Boolean(user)}
          hasSelectedGuild={Boolean(selectedGuildId)}
          onLogin={onLogin}
          onSelectServerPage={onSelectServerPage}
          loggingIn={loggingIn}
          title="Server Modules"
        />
      ) : tab === 'autoresponses' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Add Auto-Response (/autoresponse)</h2>
            <form onSubmit={handleCreateAutoResponse} className="space-y-3">
              <input
                type="text"
                required
                value={arTrigger}
                onChange={(e) => setArTrigger(e.target.value)}
                placeholder="Trigger phrase..."
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <select
                value={arMode}
                onChange={(e) => setArMode(e.target.value as 'contains' | 'exact')}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              >
                <option value="contains">Contains trigger anywhere</option>
                <option value="exact">Exact message match</option>
              </select>
              <textarea
                rows={3}
                required
                value={arResponse}
                onChange={(e) => setArResponse(e.target.value)}
                placeholder="Bot reply message..."
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white">
                Save Auto-Response
              </button>
            </form>
          </SurfaceCard>
          <SurfaceCard className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Configured Triggers ({bundle.autoResponses.length})</h2>
            {bundle.autoResponses.length === 0 ? (
              <EmptyState title="No auto-responses" description="Create triggers to automatically reply in Discord channels." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                {bundle.autoResponses.map((ar) => (
                  <div key={ar.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-[#7C3AED] dark:text-[#A78BFA]">{ar.trigger_text} ({ar.match_mode})</div>
                      <div className="text-[#64748B] dark:text-[#94A3B8] break-words">{ar.response_text}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/guilds/${selectedGuildId}/autoresponses/${ar.id}`, { method: 'DELETE' });
                        await onRefreshBundle();
                      }}
                      className="p-1 text-[#64748B] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : tab === 'custom-commands' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Create Custom Command (/customcmd)</h2>
            <form onSubmit={handleCreateCustomCommand} className="space-y-3">
              <input
                type="text"
                required
                value={ccName}
                onChange={(e) => setCcName(e.target.value)}
                placeholder="Command name (e.g. rules)"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <textarea
                rows={3}
                required
                value={ccResponse}
                onChange={(e) => setCcResponse(e.target.value)}
                placeholder="Response message when prefix+name is run..."
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <ToggleSwitch checked={ccEmbed} onChange={setCcEmbed} label="Render as Embed" />
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white">
                Save Custom Command
              </button>
            </form>
          </SurfaceCard>
          <SurfaceCard className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Custom Commands ({bundle.customCommands.length})</h2>
            {bundle.customCommands.length === 0 ? (
              <EmptyState title="No custom commands" description="Prefix commands added here are executed automatically by the bot." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                {bundle.customCommands.map((cc) => (
                  <div key={cc.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-[#0F172A] dark:text-[#E2E8F0]">
                        {bundle.settings.prefix}{cc.name}
                      </div>
                      <div className="text-[#64748B] dark:text-[#94A3B8] break-words">{cc.response_text}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/guilds/${selectedGuildId}/custom-commands/${cc.id}`, { method: 'DELETE' });
                        await onRefreshBundle();
                      }}
                      className="p-1 text-[#64748B] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : tab === 'workflows' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Create Automation Workflow (/workflow)</h2>
            <form onSubmit={handleCreateWorkflow} className="space-y-3">
              <input
                type="text"
                required
                value={wfName}
                onChange={(e) => setWfName(e.target.value)}
                placeholder="Workflow name"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={wfTrigger}
                  onChange={(e) => setWfTrigger(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                >
                  <option value="member_join">Member Joins Server</option>
                  <option value="message_create">Message Received</option>
                </select>
                <input
                  type="text"
                  value={wfChannelId}
                  onChange={(e) => setWfChannelId(e.target.value)}
                  placeholder="Target Channel ID"
                  className="px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <textarea
                rows={3}
                required
                value={wfPayload}
                onChange={(e) => setWfPayload(e.target.value)}
                placeholder="Message template (supports {user} and {server})"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white">
                Create Workflow
              </button>
            </form>
          </SurfaceCard>
          <SurfaceCard className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Active Workflows ({bundle.workflows.length})</h2>
            {bundle.workflows.length === 0 ? (
              <EmptyState title="No workflows" description="Add automated member_join or message triggers." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                {bundle.workflows.map((wf) => (
                  <div key={wf.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">
                        {wf.name} <span className="font-mono text-[#7C3AED]">({wf.trigger_event})</span>
                      </div>
                      <div className="text-[#64748B] dark:text-[#94A3B8] truncate">{wf.action_payload}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/guilds/${selectedGuildId}/workflows/${wf.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ enabled: !wf.enabled }),
                          });
                          await onRefreshBundle();
                        }}
                        className="px-2.5 py-1 rounded border border-[#E2E8F0] dark:border-[#262934]"
                      >
                        {wf.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/guilds/${selectedGuildId}/workflows/${wf.id}`, { method: 'DELETE' });
                          await onRefreshBundle();
                        }}
                        className="p-1 text-[#64748B] hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : tab === 'permissions' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Role Command Permissions (/permissions)</h2>
            <form onSubmit={handleSavePermission} className="space-y-3">
              <select
                value={permCmd}
                onChange={(e) => setPermCmd(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              >
                {commands.map((c) => (
                  <option key={c.name} value={c.name}>/{c.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                pattern="\d{15,22}"
                value={permRoleId}
                onChange={(e) => setPermRoleId(e.target.value)}
                placeholder="Discord Role ID (15–22 digits)"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
              />
              <ToggleSwitch checked={permAllow} onChange={setPermAllow} label={permAllow ? 'Allow Role' : 'Deny Role'} />
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white">
                Save Permission Rule
              </button>
            </form>
          </SurfaceCard>
          <SurfaceCard className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Configured Rules ({bundle.commandPermissions.length})</h2>
            {bundle.commandPermissions.length === 0 ? (
              <EmptyState title="No custom role overrides" description="All commands follow Discord default role permissions." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
                {bundle.commandPermissions.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="font-mono">
                      <span className="text-[#0F172A] dark:text-[#E2E8F0]">/{r.command_name}</span>{' '}
                      <span className={r.allow ? 'text-emerald-500' : 'text-rose-500'}>
                        {r.allow ? 'ALLOW' : 'DENY'}
                      </span>{' '}
                      <span className="text-[#64748B]">role {r.role_id}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/guilds/${selectedGuildId}/permissions/${r.id}`, { method: 'DELETE' });
                        await onRefreshBundle();
                      }}
                      className="p-1 text-[#64748B] hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : tab === 'starboard' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SurfaceCard className="p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Starboard Configuration (/starboard)</h2>
            <form onSubmit={handleSaveStarboard} className="space-y-4">
              <ToggleSwitch checked={sbEnabled} onChange={setSbEnabled} label="Enable Starboard" />
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#64748B]">Starboard Channel ID</label>
                <input
                  type="text"
                  value={sbChannelId}
                  onChange={(e) => setSbChannelId(e.target.value)}
                  placeholder="Discord Channel ID"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B]">Reaction Threshold</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={sbThreshold}
                    onChange={(e) => setSbThreshold(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#64748B]">Emoji</label>
                  <input
                    type="text"
                    value={sbEmoji}
                    onChange={(e) => setSbEmoji(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#F8FAFC] dark:bg-[#181B23] border border-[#E2E8F0] dark:border-[#262934] text-[#0F172A] dark:text-[#E2E8F0]"
                  />
                </div>
              </div>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white">
                Save Starboard
              </button>
            </form>
          </SurfaceCard>
          <SurfaceCard className="p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Starred Messages ({bundle.starboardMessages.length})</h2>
            {bundle.starboardMessages.length === 0 ? (
              <EmptyState title="No starred messages yet" description="Messages reaching your reaction threshold appear here." />
            ) : (
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs font-mono">
                {bundle.starboardMessages.map((m) => (
                  <div key={m.id} className="py-2.5 flex justify-between">
                    <span>Message {m.source_message_id}</span>
                    <span className="text-[#7C3AED]">{m.star_count}x {sbEmoji}</span>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      ) : (
        <SurfaceCard className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#E2E8F0]">Server Configuration Backups (/serverbackup)</h2>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Snapshot all SAJILO module configurations and cached Discord roles/channels.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCreateBackup()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Create Snapshot Now</span>
            </button>
          </div>
          {bundle.backups.length === 0 ? (
            <EmptyState title="No server backups saved" description="Click Create Snapshot Now or run /serverbackup in Discord." />
          ) : (
            <div className="divide-y divide-[#E2E8F0] dark:divide-[#262934] text-xs">
              {bundle.backups.map((b) => (
                <div key={b.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-[#0F172A] dark:text-[#E2E8F0]">Snapshot #{b.id} · {b.guild_name}</div>
                    <div className="font-mono text-[11px] text-[#64748B]">By {b.created_by} · {(b.size_bytes / 1024).toFixed(1)} KB</div>
                  </div>
                  <span className="font-mono text-[#64748B]">{formatDateTime(b.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      )}
    </div>
  );
}
