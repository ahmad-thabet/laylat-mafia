import React, { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, Image, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import qrCode from 'qrcode-generator';
import { ORIGIN, decodeSession, gameUrl, parseRoom, request, RequestFailed, screenUrl, sessionPath, type Host, type HostPlayer, type Locale, type Player, type RoleCard, type Session, type Slot, type Winner } from './src/api.ts';
import { translate, type Key } from './src/copy.ts';

const seatKey = 'laylat-mafia.mobile.seat';
const languageKey = 'laylat-mafia.mobile.locale';
const versionName: string = require('./app.json').expo.version;
const CHECK_MS = 2800;
const STALE_MS = 10_000;
const palette = { ink: '#090e1d', navy: '#141e34', line: '#334361', gold: '#f2c950', fg: '#f3f6ff', muted: '#b7c5df', red: '#ffa9a1', green: '#aee5ba' };
const Language = createContext<Locale>('ar');

function Word({ children, tone, ltr, size }: { children: ReactNode; tone?: string; ltr?: boolean; size?: number }) {
  const dir = useContext(Language) === 'ar' && !ltr ? 'rtl' : 'ltr';
  return <Text style={[styles.text, { textAlign: dir === 'rtl' ? 'right' : 'left', writingDirection: dir }, tone ? { color: tone } : null, size ? { fontSize: size } : null]}>{children}</Text>;
}
function Panel({ children }: { children: ReactNode }) { return <View style={styles.panel}>{children}</View>; }
function Action({ label, onPress, disabled, primary, selected }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean; selected?: boolean }) {
  const direction = useContext(Language) === 'ar' ? 'rtl' : 'ltr';
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled, ...(selected === undefined ? {} : { selected }) }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, (primary || selected) && styles.primary, (pressed || disabled) && styles.dim]}>
    <Text style={[styles.buttonText, { writingDirection: direction }, (primary || selected) && styles.primaryText]}>{label}</Text>
  </Pressable>;
}
function Row({ children }: { children: ReactNode }) {
  return <View style={[styles.row, { flexDirection: useContext(Language) === 'ar' ? 'row-reverse' : 'row' }]}>{children}</View>;
}
function Header({ locale, switchLocale }: { locale: Locale; switchLocale: (l: Locale) => void }) {
  const t = translate(locale);
  const [settings, setSettings] = useState(false);
  return <>
    <Row><Word tone={palette.gold} size={26}>♠ {t('app')}</Word><Action label={t('settings')} onPress={() => setSettings(true)} /></Row>
    <Modal transparent visible={settings} animationType="fade" onRequestClose={() => setSettings(false)}>
      <SafeAreaView style={styles.shade}><View style={styles.sheet}>
        <Word size={23}>{t('language')}</Word>
        <Action label="العربية" selected={locale === 'ar'} onPress={() => switchLocale('ar')} />
        <Action label="English" selected={locale === 'en'} onPress={() => switchLocale('en')} />
        <Action label={t('confirm')} onPress={() => setSettings(false)} />
      </View></SafeAreaView>
    </Modal>
  </>;
}
function Footer() {
  const t = translate(useContext(Language));
  return <Row>
    <Word tone={palette.muted}>{t('version')} {versionName}</Word>
    <Pressable accessibilityRole="link" accessibilityLabel={t('github')} style={styles.button} onPress={() => { void Linking.openURL('https://github.com/ahmad-thabet/laylat-mafia').catch(() => {}); }}>
      <Image source={require('./assets/github.png')} accessibilityIgnoresInvertColors style={{ width: 24, height: 24 }} />
    </Pressable>
  </Row>;
}
function errorKey(error: unknown): Key {
  if (!(error instanceof RequestFailed)) return 'failed';
  if (error.status === 0) return 'uncertain';
  if (error.status === 401 || error.code === 'GAME_NOT_FOUND' || error.code === 'GAME_ENDED') return 'invalidSession';
  const byCode: Record<string, Key> = { NAME_TAKEN: 'nameTaken', GAME_FULL: 'full', GAME_IN_PROGRESS: 'started', VOTING_CLOSED: 'voteClosed', INVALID_INPUT: 'invalidTarget', TOO_FEW_PLAYERS: 'minPlayers' };
  return byCode[error.code] ?? 'failed';
}
async function timed<T>(path: string, options?: Parameters<typeof request>[1]) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), 6500);
  try { return await request<T>(path, { ...options, signal: ctrl.signal }); }
  finally { clearTimeout(id); }
}
function noticeForWinner(winner: Winner): Key { return winner === 'mafia' ? 'mafiaWin' : winner === 'citizens' ? 'citizensWin' : 'noWinner'; }

function Home({ saved, resume, adopt, forget }: { saved: Session | null; resume: () => void; adopt: (s: Session) => Promise<boolean>; forget: () => Promise<void> }) {
  const locale = useContext(Language);
  const t = translate(locale);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<Key | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const formDir = locale === 'ar' ? 'right' : 'left';
  const submit = (kind: Session['kind']) => {
    const who = name.trim().replace(/\s+/g, ' ');
    const room = parseRoom(code);
    if (kind === 'player' && !room) return setError('invalidCode');
    if (kind === 'player' && saved?.kind === 'player' && saved.code === room) { resume(); return; }
    if (!who) return setError('nameMissing');
    const send = async () => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true); setError(null);
      try {
        if (kind === 'st') {
          const data = await timed<{ code: string; storytellerToken: string }>('/api/games', { method: 'POST', data: { storytellerName: who, locale } });
          if (!data) throw new Error('Missing game');
          await adopt({ code: data.code, token: data.storytellerToken, kind });
        } else {
          const data = await timed<{ playerToken: string }>(`/api/games/${room}/join`, { method: 'POST', data: { name: who, locale } });
          if (!data || !room) throw new Error('Missing seat');
          await adopt({ code: room, token: data.playerToken, kind });
        }
      } catch (e) { setError(errorKey(e)); }
      finally { inFlight.current = false; setBusy(false); }
    };
    if (saved) Alert.alert(t(kind === 'st' ? 'host' : 'join'), t('replaceHint'), [{ text: t('cancel'), style: 'cancel' }, { text: t('confirm'), onPress: () => void send() }]);
    else void send();
  };
  return <>
    <Word size={21}>{t('tag')}</Word>
    {saved && <Panel><Word ltr size={22}>{saved.code}</Word><Action primary label={t('resume')} onPress={resume} /><Action label={t('forget')} onPress={() => Alert.alert(t('forget'), t('forgetHint'), [{ text: t('cancel'), style: 'cancel' }, { text: t('confirm'), style: 'destructive', onPress: () => { void forget().catch(() => setError('savedFailed')); } }])} /></Panel>}
    <Panel>
      <Word>{t('name')}</Word>
      <TextInput accessibilityLabel={t('name')} value={name} onChangeText={setName} editable={!busy} maxLength={24} autoCorrect={false} style={[styles.input, { textAlign: formDir }]} />
      <Word>{t('code')}</Word>
      <TextInput accessibilityLabel={t('code')} value={code} onChangeText={setCode} editable={!busy} maxLength={160} autoCapitalize="characters" autoCorrect={false} style={styles.input} />
      {error && <Word tone={palette.red}>{t(error)}</Word>}
      <Action primary label={t('join')} onPress={() => submit('player')} disabled={busy} />
      <Action label={t('scan')} onPress={() => { setError(null); setScanning(true); }} disabled={busy} />
      <Action label={t('host')} onPress={() => submit('st')} disabled={busy} />
    </Panel>
    <Modal visible={scanning} animationType="fade" onRequestClose={() => setScanning(false)}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.wrap}>
          <Word size={23}>{t('scanHint')}</Word>
          {permission?.granted ? <CameraView style={styles.camera} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => {
            const scanned = parseRoom(data);
            if (!scanned) { setError('invalidCode'); return; }
            setCode(scanned); setError(null); setScanning(false);
          }} /> : <><Word>{t('cameraDenied')}</Word><Action label={t('camera')} onPress={() => { void requestPermission().catch(() => setError('cameraDenied')); }} /></>}
          {error && <Word tone={palette.red}>{t(error)}</Word>}
          <Action label={t('cancel')} onPress={() => setScanning(false)} />
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}

type GameData = Player | Host;
type Act = (suffix: string, data?: unknown, method?: 'POST' | 'PUT') => Promise<boolean>;

function GamePage({ session, leave, notSaved }: { session: Session; leave: () => void; notSaved: boolean }) {
  const locale = useContext(Language);
  const t = translate(locale);
  const [data, setData] = useState<GameData | null>(null);
  const [error, setError] = useState<Key | null>(null);
  const [link, setLink] = useState<'connecting' | 'live' | 'reconnecting'>('connecting');
  const [busy, setBusy] = useState(false);
  const version = useRef<number | undefined>(undefined);
  const updatedAt = useRef(0);
  const revision = useRef(0);
  const active = useRef(true);
  const saving = useRef(false);
  const read = async (force = false) => {
    const id = ++revision.current;
    try {
      const result = await timed<GameData>(sessionPath(session, force ? undefined : version.current), { token: session.token });
      if (!active.current || id !== revision.current) return;
      if (result) { setData(result); version.current = result.version; }
      updatedAt.current = Date.now();
      setLink('live');
    } catch (e) {
      if (!active.current || id !== revision.current) return;
      setLink('reconnecting');
      updatedAt.current = 0;
      if (e instanceof RequestFailed && (e.status === 401 || e.status === 404)) {
        setData(null); setError('invalidSession');
      }
    }
  };
  useEffect(() => {
    active.current = true;
    let timer: ReturnType<typeof setTimeout>;
    let foreground = AppState.currentState !== 'background';
    const refresh = async () => {
      if (!active.current || !foreground) return;
      if (!saving.current) await read();
      if (active.current && foreground) timer = setTimeout(() => void refresh(), CHECK_MS);
    };
    void refresh();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && !foreground) { foreground = true; void refresh(); }
      else if (state !== 'active' && foreground) { foreground = false; clearTimeout(timer); updatedAt.current = 0; revision.current++; }
    });
    return () => { active.current = false; revision.current++; clearTimeout(timer); sub.remove(); };
    // The game page is keyed by the local seat.
  }, []);
  const act: Act = async (suffix, body = {}, method = 'POST') => {
    if (saving.current) return false;
    if (Date.now() - updatedAt.current >= STALE_MS) { setError('networkBefore'); return false; }
    saving.current = true;
    setBusy(true); setError(null); revision.current++;
    try {
      await timed(`/api/games/${session.code}${suffix}`, { method, data: body, token: session.token });
      await read(true);
      return true;
    } catch (e) {
      if (active.current) setError(errorKey(e));
      if (e instanceof RequestFailed && e.status === 0) updatedAt.current = 0;
      return false;
    } finally {
      saving.current = false;
      if (active.current) setBusy(false);
    }
  };
  return <>
    <Row><Word ltr tone={palette.gold} size={28}>{session.code}</Word><Action label={t('leave')} onPress={leave} disabled={busy} /></Row>
    <Row><Text accessibilityLiveRegion="polite" style={[styles.text, { color: link === 'live' ? palette.green : palette.gold }]}>{t(link)}</Text>
      <Action label={t('refresh')} onPress={() => { if (!saving.current) void read(true); }} disabled={busy} /></Row>
    {notSaved && <Word tone={palette.red}>{t('savedFailed')}</Word>}
    {error && <Text accessibilityRole="alert" style={[styles.text, { color: palette.red, textAlign: locale === 'ar' ? 'right' : 'left' }]}>{t(error)}</Text>}
    {!data ? (!error && <ActivityIndicator color={palette.gold} />) : 'game' in data ? <Story data={data} session={session} act={act} disabled={busy || link !== 'live'} /> : <PlayerScreen data={data} act={act} disabled={busy || link !== 'live'} />}
  </>;
}

const roleLabel = (r: RoleCard, locale: Locale) => locale === 'ar' ? r.nameAr : r.nameEn;
function PlayerScreen({ data, act, disabled }: { data: Player; act: Act; disabled: boolean }) {
  const locale = useContext(Language);
  const t = translate(locale);
  const [show, setShow] = useState(false);
  useEffect(() => { setShow(false); }, [data.role?.key, data.round, data.dealtAt]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => { if (state !== 'active') setShow(false); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => setShow(false), 10_000);
    return () => clearTimeout(timer);
  }, [show]);
  if (data.playerStatus === 'kicked') return <Panel><Word tone={palette.red}>{t('removed')}</Word></Panel>;
  const v = data.voting;
  return <>
    <Panel><Row><Word size={23}>{t('round')} {data.round} · {t(data.phase)}</Word>{data.role && <Word tone={data.alive ? palette.green : palette.red}>{t(data.alive ? 'alive' : 'eliminated')}</Word>}</Row>
      {(data.winner || data.lastWinner && data.status !== 'playing') && <Word tone={palette.gold}>{t(noticeForWinner((data.winner || data.lastWinner)!))}</Word>}
      {data.silenced && <Word tone={palette.gold}>{t('silenced')}</Word>}
      {!data.role && data.status !== 'ended' && <Word>{t('waiting')}</Word>}
    </Panel>
    {data.role && data.status !== 'ended' && <Panel>
      {show && <><Word tone={palette.gold}>{t('role')}</Word><Word size={29}>{data.role.emoji} {roleLabel(data.role, locale)}</Word><Word>{locale === 'ar' ? data.role.descriptionAr : data.role.descriptionEn}</Word>
        {data.duty && <Word tone={palette.gold}>{t(data.duty === 'kill' ? 'killDuty' : data.duty === 'silence' ? 'silenceDuty' : 'bothDuty')}</Word>}
        {data.shotsLeft !== undefined && <Word>{t('shots')}: {data.shotsLeft}</Word>}
      </>}
      <Action label={t(show ? 'hide' : 'show')} primary onPress={() => setShow(!show)} />
    </Panel>}
    {v?.active && <Panel><Word tone={palette.gold} size={22}>{t('vote')} · {v.voted}/{v.eligible}</Word>
      {!v.open && <Word>{t('voteClosed')}</Word>}
      {v.tally.map(x => <Action key={x.id} label={`${x.name} · ${x.count}`} selected={v.myVote === x.id} disabled={disabled || !v.canVote} onPress={() => { void act('/vote', { targetId: x.id }); }} />)}
      {v.abstain && v.canVote && <Action label={t('abstain')} selected={v.myVote === null} disabled={disabled} onPress={() => { void act('/vote', { targetId: null }); }} />}
      {v.tie && <Word>{t('tied')}</Word>}
    </Panel>}
    <Panel><Word tone={palette.gold} size={22}>{t('roster')} · {data.players.length}</Word>{data.players.map(p => <Word key={p.id}>{p.name}{p.verified ? ' ✓' : ''}</Word>)}</Panel>
  </>;
}

function InviteCode({ url, label }: { url: string; label: string }) {
  const cells = useMemo(() => {
    const qr = qrCode(0, 'M');
    qr.addData(url); qr.make();
    const count = qr.getModuleCount();
    return Array.from({ length: count }, (_, y) => {
      const spans: { dark: boolean; length: number }[] = [];
      for (let x = 0; x < count; x++) {
        const dark = qr.isDark(y, x);
        const previous = spans.at(-1);
        if (previous?.dark === dark) previous.length++;
        else spans.push({ dark, length: 1 });
      }
      return spans;
    });
  }, [url]);
  const block = 4;
  return <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.qr}>
    {cells.map((row, y) => <View key={y} style={{ flexDirection: 'row', height: block }}>
      {row.map(({ dark, length }, i) => <View key={i} style={{ width: length * block, height: block, backgroundColor: dark ? '#000' : '#fff' }} />)}
    </View>)}
  </View>;
}

function Story({ data, session, act, disabled }: { data: Host; session: Session; act: Act; disabled: boolean }) {
  const locale = useContext(Language);
  const t = translate(locale);
  const [target, setTarget] = useState<Slot | null>(null);
  const [bomb, setBomb] = useState<string | null>(null);
  const g = data.game, night = data.night, voting = data.voting;
  const roster = data.players.filter(p => p.status === 'active');
  const living = roster.filter(p => p.alive);
  const voteLeader = !voting.open && !voting.tie && voting.leaders.length === 1 ? living.find(p => p.id === voting.leaders[0]) : undefined;
  const confirm = (key: Key, run: () => void, message = t('confirmAction')) => Alert.alert(t(key), message, [{ text: t('cancel'), style: 'cancel' }, { text: t('confirm'), onPress: run }]);
  const send = (path: string, body?: unknown, method?: 'POST' | 'PUT') => { void act(path, body, method); };
  const mutate = (p: HostPlayer) => confirm(p.alive ? 'eliminate' : 'revive', () => {
    void act('/admin/alive', { playerId: p.id, alive: !p.alive }).then(ok => { if (ok && p.alive && p.role?.key === 'bomber') setBomb(p.id); });
  }, p.name);
  const tvLink = data.screenCode ? screenUrl(locale, data.screenCode) : null;
  const invite = gameUrl(locale, session.code);
  const roundRunning = g.status === 'playing' && g.phase !== 'ended';
  const showNight = !!night && (g.phase === 'night' || (g.phase === 'ended' && night.canUndo));
  const truthText = (s: Slot) => s.logged ? (s.skipped ? t('skip') : s.targetName) : t('choose');
  return <>
    <Panel><Word tone={palette.gold} size={22}>{t('round')} {g.round} · {t(g.phase)}</Word>
      {g.winner && <Word size={23}>{t(noticeForWinner(g.winner))}</Word>}
      {g.status === 'lobby' && <><InviteCode url={invite} label={t('scan')} /><Action label={t('share')} onPress={() => { void Share.share({ message: invite }).catch(() => {}); }} />
        <Action label={t('suggest')} disabled={disabled} onPress={() => send('/admin/roles/suggest')} />
        <Action primary label={t('start')} disabled={disabled || roster.length < 3} onPress={() => send('/admin/start')} />
        {roster.length < 3 && <Word tone={palette.muted}>{t('minPlayers')}</Word>}
      </>}
      {tvLink && <><Word ltr>{t('tvCode')}: {data.screenCode}</Word><Action label={t('tv')} onPress={() => { void Linking.openURL(tvLink).catch(() => {}); }} /><Action label={t('shareTv')} onPress={() => { void Share.share({ message: tvLink }).catch(() => {}); }} /></>}
      {roundRunning && <Action label={t(g.phase === 'night' ? 'toDay' : 'toNight')} disabled={disabled} onPress={() => {
        if (g.phase === 'night' && night?.state === 'committed') confirm('toDay', () => send('/admin/phase', { phase: 'day' }), t('changeDay'));
        else send('/admin/phase', { phase: g.phase === 'night' ? 'day' : 'night' });
      }} />}
    </Panel>
    {showNight && night && <Panel><Word size={22} tone={palette.gold}>{t('log')} {night.number}</Word>
      {night.state === 'open' && <>
        {night.slots.map(slot => <View key={`${slot.slot}:${slot.actorId}`} style={styles.listRow}>
          <Word>{t(slot.slot)} · {slot.actorName}</Word><Action label={truthText(slot)} onPress={() => setTarget(slot)} disabled={disabled} />
        </View>)}
        {!night.complete && <Word tone={palette.muted}>{t('incomplete')}</Word>}
        <Action primary label={t('commit')} disabled={disabled || !night.complete} onPress={() => confirm('commit', () => send('/night/commit'))} />
      </>}
      {night.result && <>
        <Word tone={palette.gold}>{t('result')}</Word>
        <Word>{night.result.deaths.length ? `${t('out')}: ${night.result.deaths.map(p => p.name).join(', ')}` : t('nobody')}</Word>
        {night.result.saved.length > 0 && <Word>{t('saved')}: {night.result.saved.map(p => p.name).join(', ')}</Word>}
        {night.result.silenced.length > 0 && <Word>{t('silence')}: {night.result.silenced.map(p => p.name).join(', ')}</Word>}
        {night.result.detective.map((r, i) => <Word key={i}>{r.targetName}: {t(r.isMafia ? 'checkedMafia' : 'checkedNot')}</Word>)}
      </>}
      {night.canUndo && <Row>
        <Action label={t('undo')} disabled={disabled} onPress={() => confirm('undo', () => send('/night/undo'))} />
        <Action primary label={t('reveal')} disabled={disabled} onPress={() => confirm('reveal', () => send('/night/reveal'))} />
      </Row>}
    </Panel>}
    {g.status !== 'ended' && <Panel><Word size={22} tone={palette.gold}>{t('vote')}</Word>
      <Action label={t(voting.enabled ? 'disableVote' : 'enableVote')} disabled={disabled} onPress={() => send('/admin/voting', { enabled: !voting.enabled }, 'PUT')} />
      {voting.enabled && <>
        <Action label={t(voting.abstain ? 'disallowAbstain' : 'allowAbstain')} disabled={disabled} onPress={() => send('/admin/voting', { abstain: !voting.abstain }, 'PUT')} />
        {roundRunning && <Action label={t(voting.open ? 'closeVote' : 'openVote')} disabled={disabled} onPress={() => send(`/admin/voting/${voting.open ? 'close' : 'open'}`)} />}
        {voting.active && <><Word>{voting.voted}/{voting.eligible}</Word>{voting.tally.map(p => <Word key={p.id}>{p.name} · {p.count}</Word>)}
          {voting.tie && <Word>{t('tied')}</Word>}
          {voteLeader && roundRunning && <Action label={`${t('eliminate')} ${voteLeader.name}`} disabled={disabled} onPress={() => mutate(voteLeader)} />}
        </>}
      </>}
    </Panel>}
    <Panel><Word size={22} tone={palette.gold}>{t('roster')} · {roster.length}</Word>
      {roster.map(p => <Row key={p.id}><Word>{p.name}{p.verified ? ' ✓' : ''}{p.role ? ` · ${roleLabel(p.role, locale)}` : ''}</Word>
        {roundRunning && <Action label={t(p.alive ? 'eliminate' : 'revive')} disabled={disabled} onPress={() => mutate(p)} />}
      </Row>)}
    </Panel>
    {g.status === 'playing' && <Panel>
      {roundRunning && <Action label={t('endRound')} disabled={disabled} onPress={() => confirm('endRound', () => send('/admin/end-round', { winner: 'none' }))} />}
      <Action label={t('next')} disabled={disabled} onPress={() => confirm('next', () => send('/admin/new-round'))} />
      <Action label={t('end')} disabled={disabled} onPress={() => confirm('end', () => send('/admin/end-game'))} />
    </Panel>}
    <Panel><Word tone={palette.muted}>{t('advanced')}</Word><Action label={t('web')} onPress={() => { void Linking.openURL(`${ORIGIN}/${locale}`).catch(() => {}); }} /></Panel>
    <Modal transparent visible={!!target || !!bomb} animationType="fade" onRequestClose={() => { setTarget(null); setBomb(null); }}>
      <SafeAreaView style={styles.shade}><ScrollView contentContainerStyle={styles.sheet}>
        <Word size={24}>{t(bomb ? 'followUp' : 'choose')}</Word>
        {living.filter(p => p.id !== bomb && (!target || p.id !== target.actorId || target.slot === 'protect')).map(p => <Action key={p.id} label={p.name} disabled={disabled} onPress={() => {
          if (target) send('/night/actions', { slot: target.slot, actorId: target.actorId, targetId: p.id });
          else if (bomb) send('/admin/alive', { playerId: p.id, alive: false });
          setTarget(null); setBomb(null);
        }} />)}
        <Action label={t('skip')} disabled={disabled} onPress={() => {
          if (target) send('/night/actions', { slot: target.slot, actorId: target.actorId, targetId: null });
          setTarget(null); setBomb(null);
        }} />
        <Action label={t('cancel')} onPress={() => { setTarget(null); setBomb(null); }} />
      </ScrollView></SafeAreaView>
    </Modal>
  </>;
}

export default function App() {
  const [locale, setLocale] = useState<Locale>('ar');
  const [saved, setSaved] = useState<Session | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [notSaved, setNotSaved] = useState(false);
  useEffect(() => {
    let active = true;
    void Promise.all([SecureStore.getItemAsync(seatKey), SecureStore.getItemAsync(languageKey)]).then(([stored, lang]) => {
      if (!active) return;
      setSaved(decodeSession(stored));
      if (lang === 'ar' || lang === 'en') setLocale(lang);
    }).catch(() => {}).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const adopt = async (s: Session) => {
    setSession(s); setNotSaved(false);
    try { await SecureStore.setItemAsync(seatKey, JSON.stringify(s), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }); setSaved(s); return true; }
    catch { setNotSaved(true); return false; }
  };
  const switchLocale = (l: Locale) => { setLocale(l); void SecureStore.setItemAsync(languageKey, l).catch(() => {}); };
  return <SafeAreaProvider><Language.Provider value={locale}><SafeAreaView style={styles.screen}><StatusBar style="light" />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.wrap}>
      <Header locale={locale} switchLocale={switchLocale} />
      {loading ? <ActivityIndicator color={palette.gold} /> : session ? <GamePage key={`${session.kind}:${session.code}`} session={session} notSaved={notSaved} leave={() => setSession(null)} /> :
        <Home saved={saved} resume={() => { setNotSaved(false); setSession(saved); }} adopt={adopt} forget={async () => { await SecureStore.deleteItemAsync(seatKey); setSaved(null); }} />}
      <Footer />
    </ScrollView>
  </SafeAreaView></Language.Provider></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.ink }, wrap: { gap: 14, padding: 16, paddingBottom: 36 },
  text: { color: palette.fg, fontSize: 16, lineHeight: 25, flexShrink: 1 },
  panel: { borderRadius: 18, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.navy, gap: 10, padding: 14 },
  row: { alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  listRow: { gap: 5, borderBottomWidth: 1, borderBottomColor: palette.line, paddingBottom: 10 },
  input: { minHeight: 50, color: palette.fg, backgroundColor: palette.ink, borderWidth: 1, borderColor: palette.line, borderRadius: 11, paddingHorizontal: 12, fontSize: 18 },
  button: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.ink, borderWidth: 1, borderColor: palette.line },
  buttonText: { color: palette.fg, textAlign: 'center', fontSize: 16, fontWeight: '700', flexShrink: 1 },
  primary: { backgroundColor: palette.gold, borderColor: palette.gold }, primaryText: { color: palette.ink }, dim: { opacity: 0.55 },
  shade: { flex: 1, backgroundColor: '#090e1de8' }, sheet: { gap: 10, padding: 20 },
  camera: { height: 340, borderRadius: 18, overflow: 'hidden', backgroundColor: palette.navy },
  qr: { backgroundColor: '#fff', alignSelf: 'center', borderRadius: 10, padding: 16 },
});
