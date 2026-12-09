// Left column: Home / My posts, which platform to show, the connected accounts, and the user menu.
import { platformName, syncedText } from '../lib/format.js';
import { Logo } from './Login.jsx';
import { Avatar, Icon, PlatformGlyph } from './ui.jsx';

const FEEDS = [
  { id: 'home', label: 'Home', icon: 'home', hint: 'People you follow' },
  { id: 'mine', label: 'My posts', icon: 'user', hint: 'What you posted' },
];

export function Sidebar({ user, accounts, feed, platform, onFeed, onPlatform, onConnect, onDisconnect, onLogout, now }) {
  const connected = new Set(accounts.map((a) => a.platform));
  const missing = ['bluesky', 'pixelfed'].filter((p) => !connected.has(p));

  return (
    <aside className="sidebar">
      <Logo />

      <nav className="nav" aria-label="Feeds">
        {FEEDS.map((f) => (
          <button key={f.id} className={`nav-item ${feed === f.id ? 'active' : ''}`} aria-current={feed === f.id ? 'page' : undefined} onClick={() => onFeed(f.id)}>
            <Icon name={f.icon} size={20} />
            <span><strong>{f.label}</strong><small>{f.hint}</small></span>
          </button>
        ))}
      </nav>

      <section className="side-section">
        <h2>Show</h2>
        <div className="segmented" role="radiogroup" aria-label="Platform">
          {['', 'bluesky', 'pixelfed'].map((p) => (
            <button key={p || 'all'} role="radio" aria-checked={platform === p} className={`${platform === p ? 'active' : ''} ${p}`} onClick={() => onPlatform(p)}>
              {p ? <><PlatformGlyph platform={p} size={14} /> {platformName(p)}</> : 'All'}
            </button>
          ))}
        </div>
      </section>

      <section className="side-section">
        <h2>Connected accounts</h2>
        <ul className="account-list">
          {accounts.map((account) => (
            <li key={account._id} className={`account-row ${account.needsReconnect ? 'warn' : ''}`}>
              <Avatar src={account.avatarUrl} name={account.displayName || account.username} size={36} platform={account.platform} href={account.profileUrl} />
              <div className="account-text">
                <strong>{account.displayName || account.username}</strong>
                <small>
                  {account.needsReconnect
                    ? 'Login expired'
                    : account.lastSyncedAt ? syncedText(account.lastSyncedAt, now) : 'Not synced yet'}
                </small>
              </div>
              {account.needsReconnect
                ? <button className="pill-button warn" onClick={() => onConnect(account.platform)}>Reconnect</button>
                : <button className="icon-button subtle" title={`Disconnect @${account.username}`} aria-label={`Disconnect @${account.username}`} onClick={() => onDisconnect(account)}><Icon name="unlink" size={16} /></button>}
            </li>
          ))}
        </ul>
        {missing.map((p) => (
          <button key={p} className={`add-account ${p}`} onClick={() => onConnect(p)}>
            <Icon name="plus" size={16} /> Connect {platformName(p)}
          </button>
        ))}
      </section>

      <div className="side-user">
        <Avatar src={user?.avatarUrl} name={user?.displayName} size={34} />
        <span className="side-user-name">{user?.displayName}</span>
        <button className="icon-button subtle" title="Log out" aria-label="Log out" onClick={onLogout}><Icon name="logout" size={18} /></button>
      </div>
    </aside>
  );
}
