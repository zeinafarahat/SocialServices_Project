// The first screen: what One Feed is, and two buttons to connect Bluesky or Pixelfed.
import { useState } from 'react';
import { ConnectDialog } from './ConnectDialog.jsx';
import { Icon, PlatformGlyph } from './ui.jsx';

export function Logo() {
  return <a className="logo" href="/"><span className="logo-mark" aria-hidden="true" />One Feed</a>;
}

export function Login({ demo = false, notice, onConnected }) {
  const [dialog, setDialog] = useState(null); // { platform: 'bluesky' | 'pixelfed', mode: 'connect' | 'signup' } or null

  return (
    <main className="login-shell">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <section className="login-copy">
        <Logo />
        <h1>Your <span className="gradient-text">Bluesky</span> and <span className="gradient-text alt">Pixelfed</span>, in one calm feed.</h1>
        <p className="lede">See the home timelines of everyone you follow and everything you have posted, side by side, newest first. With photos, likes and replies.</p>
        {notice && <p className="banner danger" role="alert">{notice}</p>}
        <div className="login-actions">
          <button className="connect-cta bluesky" onClick={() => setDialog({ platform: 'bluesky', mode: 'connect' })}>
            <span className="cta-icon"><PlatformGlyph platform="bluesky" size={22} /></span>
            <span><strong>Continue with Bluesky</strong><small>Handle + app password</small></span>
            <Icon name="chevronRight" />
          </button>
          <button className="connect-cta pixelfed" onClick={() => setDialog({ platform: 'pixelfed', mode: 'connect' })}>
            <span className="cta-icon"><PlatformGlyph platform="pixelfed" size={22} /></span>
            <span><strong>Continue with Pixelfed</strong><small>Log in on your Pixelfed server</small></span>
            <Icon name="chevronRight" />
          </button>
        </div>
        <div className="signup-row">
          <span>No account yet?</span>
          <button className="signup-link bluesky" onClick={() => setDialog({ platform: 'bluesky', mode: 'signup' })}>Sign up for Bluesky</button>
          <span aria-hidden="true">·</span>
          <button className="signup-link pixelfed" onClick={() => setDialog({ platform: 'pixelfed', mode: 'signup' })}>Sign up for Pixelfed</button>
        </div>
        <ul className="trust-list">
          <li><Icon name="eye" size={15} /> Read-only: we never post for you</li>
          <li><Icon name="key" size={15} /> Your passwords never touch our database</li>
          <li><Icon name="plus" size={15} /> Start with one, add the other later</li>
        </ul>
      </section>

      <section className="login-art" aria-hidden="true">
        <div className="art-card a">
          <div className="art-head"><span className="art-avatar" /><span className="art-line w60" /><span className="art-pill bluesky" /></div>
          <span className="art-line w90" /><span className="art-line w70" />
          <div className="art-stats"><span>♥ 214</span><span>💬 18</span></div>
        </div>
        <div className="art-card b">
          <div className="art-head"><span className="art-avatar alt" /><span className="art-line w50" /><span className="art-pill pixelfed" /></div>
          <div className="art-photo" />
          <div className="art-stats"><span>♥ 87</span><span>💬 6</span></div>
        </div>
        <div className="art-card c">
          <div className="art-head"><span className="art-avatar" /><span className="art-line w40" /><span className="art-pill bluesky" /></div>
          <span className="art-line w80" />
        </div>
      </section>

      {dialog && <ConnectDialog initialPlatform={dialog.platform} initialMode={dialog.mode} demo={demo} onClose={() => setDialog(null)} onConnected={(p) => { setDialog(null); onConnected(p); }} />}
    </main>
  );
}
