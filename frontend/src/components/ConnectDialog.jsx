// The "Connect an account" window, used on the login page AND inside the app.
//   Bluesky:  handle + APP password, sent to our backend (POST /auth/bluesky/login). No redirect.
//   Pixelfed: pick your server, then the whole page goes to that server's login (OAuth) and comes back.
//   "I'm new": no account yet? We open the platform's OWN sign-up page in a new tab (platforms do not let
//   other apps create accounts: they need email checks and a robot check), then the user comes back to connect.
import { useEffect, useState } from 'react';
import { api, pixelfedLoginUrl } from '../lib/api.js';
import { Icon, PlatformGlyph } from './ui.jsx';

const POPULAR_SERVERS = ['pixelfed.social', 'pixey.org', 'pixelfed.de'];
const APP_PASSWORD_HELP = 'https://bsky.app/settings/app-passwords';
const BLUESKY_SIGNUP = 'https://bsky.app/';
const PIXELFED_SERVER_LIST = 'https://pixelfed.org/servers';

/** "https://Pixelfed.social/" -> "pixelfed.social". Returns '' when it does not look like a server name. */
function cleanServer(input) {
  const host = input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : '';
}

export function ConnectDialog({ initialPlatform = 'bluesky', initialMode = 'connect', connected = [], demo = false, onClose, onConnected }) {
  const [platform, setPlatform] = useState(initialPlatform);
  const [mode, setMode] = useState(initialMode); // 'connect' | 'signup'
  const [server, setServer] = useState('pixelfed.social'); // shared by both Pixelfed views

  // Close with Escape, and give focus back to where it was when the window closes.
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const previous = document.activeElement;
    return () => { window.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [onClose]);

  const signup = mode === 'signup';

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal glass-card" role="dialog" aria-modal="true" aria-labelledby="connect-title">
        <header className="modal-header">
          <div>
            <p className="eyebrow">{signup ? 'Create an account' : 'Connect an account'}</p>
            <h2 id="connect-title">{signup ? 'New here? Start free' : 'Bring your feed in'}</h2>
          </div>
          <button className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>

        <div className="platform-switch" role="tablist" aria-label="Platform">
          {['bluesky', 'pixelfed'].map((p) => (
            <button key={p} role="tab" aria-selected={platform === p} className={`platform-tab ${p} ${platform === p ? 'active' : ''}`} onClick={() => setPlatform(p)}>
              <PlatformGlyph platform={p} size={18} />
              <span>{p === 'bluesky' ? 'Bluesky' : 'Pixelfed'}</span>
              {connected.includes(p) && <small>connected</small>}
            </button>
          ))}
        </div>

        <div className="mode-switch" role="radiogroup" aria-label="Do you have an account?">
          <button role="radio" aria-checked={!signup} className={!signup ? 'active' : ''} onClick={() => setMode('connect')}>I have an account</button>
          <button role="radio" aria-checked={signup} className={signup ? 'active' : ''} onClick={() => setMode('signup')}>I'm new</button>
        </div>

        {platform === 'bluesky' && !signup && <BlueskyForm demo={demo} onConnected={onConnected} />}
        {platform === 'bluesky' && signup && <BlueskySignup onDone={() => setMode('connect')} />}
        {platform === 'pixelfed' && !signup && <PixelfedForm demo={demo} server={server} setServer={setServer} onConnected={onConnected} />}
        {platform === 'pixelfed' && signup && <PixelfedSignup server={server} setServer={setServer} onDone={() => setMode('connect')} />}
      </section>
    </div>
  );
}

// ---------- "I have an account" ----------

function BlueskyForm({ demo, onConnected }) {
  const [handle, setHandle] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      if (demo) await new Promise((resolve) => setTimeout(resolve, 700));
      else await api.blueskyLogin(handle, password);
      setPassword(''); // never keep the password around in memory longer than needed
      onConnected('bluesky');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="connect-form" onSubmit={submit}>
      <label className="field">
        <span>Bluesky handle</span>
        <div className="input-with-icon">
          <span className="input-prefix">@</span>
          <input autoFocus required value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="yourname.bsky.social" autoComplete="username" spellCheck="false" />
        </div>
      </label>
      <label className="field">
        <span>App password</span>
        <div className="input-with-icon">
          <Icon name="key" size={16} className="input-icon" />
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="xxxx-xxxx-xxxx-xxxx" autoComplete="off" spellCheck="false" />
        </div>
      </label>
      <div className="help-box">
        <strong>Why an app password?</strong>
        <p>It is a separate password just for apps like ours, so you never share your real one. You can delete it in Bluesky at any time, which disconnects One Feed. We never store it: we only keep an encrypted login token.</p>
        <a href={APP_PASSWORD_HELP} target="_blank" rel="noreferrer">Create an app password in Bluesky <Icon name="external" size={13} /></a>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button primary block bluesky-fill" disabled={busy}>
        {busy ? 'Connecting…' : 'Connect Bluesky'}
      </button>
    </form>
  );
}

function ServerPicker({ server, setServer, label = 'Your Pixelfed server' }) {
  return (
    <>
      <label className="field">
        <span>{label}</span>
        <div className="input-with-icon">
          <Icon name="server" size={16} className="input-icon" />
          <input autoFocus required value={server} onChange={(e) => setServer(e.target.value)} placeholder="pixelfed.social" spellCheck="false" />
        </div>
      </label>
      <div className="chip-row" aria-label="Popular servers">
        {POPULAR_SERVERS.map((s) => (
          <button type="button" key={s} className={`chip ${server === s ? 'active' : ''}`} onClick={() => setServer(s)}>{s}</button>
        ))}
      </div>
    </>
  );
}

function PixelfedForm({ demo, server, setServer, onConnected }) {
  const [busy, setBusy] = useState(false);

  function submit(event) {
    event.preventDefault();
    setBusy(true);
    if (demo) {
      setTimeout(() => onConnected('pixelfed'), 700);
      return;
    }
    window.location.href = pixelfedLoginUrl(server.trim()); // leaves our page: Pixelfed's own login opens
  }

  return (
    <form className="connect-form" onSubmit={submit}>
      <ServerPicker server={server} setServer={setServer} />
      <div className="help-box">
        <strong>What happens next?</strong>
        <p>You will log in on your Pixelfed server's own page and approve <em>read-only</em> access. One Feed never sees your password and can never post or delete anything.</p>
      </div>
      <button className="button primary block pixelfed-fill" disabled={busy}>
        {busy ? 'Opening Pixelfed…' : 'Continue to Pixelfed'}
      </button>
    </form>
  );
}

// ---------- "I'm new" ----------

function Steps({ items }) {
  return (
    <ol className="signup-steps">
      {items.map((item, i) => (
        <li key={i}><span className="step-number">{i + 1}</span><span>{item}</span></li>
      ))}
    </ol>
  );
}

function BlueskySignup({ onDone }) {
  return (
    <div className="connect-form">
      <Steps items={[
        <>Create your free account on Bluesky. It opens in a new tab, so this page stays here.</>,
        <>In Bluesky, go to <strong>Settings → Privacy and security → App passwords</strong> and add one for One Feed.</>,
        <>Come back here and connect with your handle and that app password.</>,
      ]} />
      <a className="button primary block bluesky-fill" href={BLUESKY_SIGNUP} target="_blank" rel="noreferrer">
        Sign up on Bluesky <Icon name="external" size={15} />
      </a>
      <button type="button" className="button ghost block" onClick={onDone}>I've created my account, connect it</button>
    </div>
  );
}

function PixelfedSignup({ server, setServer, onDone }) {
  const host = cleanServer(server);
  return (
    <div className="connect-form">
      <Steps items={[
        <>Pick a Pixelfed server to join. Any server works with One Feed; <strong>pixelfed.social</strong> is the biggest.</>,
        <>Open that server (a new tab) and press <strong>Sign up</strong> or <strong>Create account</strong>. Some servers ask you to confirm your email or wait for approval, and a few are closed to new members: then pick another server from the list.</>,
        <>Come back here and connect your new account.</>,
      ]} />
      <ServerPicker server={server} setServer={setServer} label="Server to join" />
      <a className="help-link" href={PIXELFED_SERVER_LIST} target="_blank" rel="noreferrer">See all Pixelfed servers <Icon name="external" size={13} /></a>
      {host
        ? <a className="button primary block pixelfed-fill" href={`https://${host}/`} target="_blank" rel="noreferrer">Sign up on {host} <Icon name="external" size={15} /></a>
        : <button type="button" className="button primary block pixelfed-fill" disabled>Type a server name like pixelfed.social</button>}
      <button type="button" className="button ghost block" onClick={onDone}>I've created my account, connect it</button>
    </div>
  );
}
