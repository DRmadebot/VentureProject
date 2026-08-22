import React, { useEffect, useRef, useState } from 'react';
import { api, Notification } from '../api';

// Lives in the top bar for both roles. Polls once on mount (no websocket
// infrastructure in this architecture — see server/services/notifications.js
// on why lazy/on-read generation was chosen over a background worker) and
// again whenever the panel is opened, so the badge count doesn't go stale
// across navigation.
export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  function load() {
    api.listNotifications().then((res) => {
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    });
  }

  useEffect(load, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  async function handleOpen() {
    const next = !open;
    setOpen(next);
    if (next) load();
  }

  async function handleNotificationClick(n: Notification) {
    if (!n.isRead) {
      await api.markNotificationRead(n.id);
      setNotifications((rows) => rows.map((r) => (r.id === n.id ? { ...r, isRead: true } : r)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setOpen(false);
  }

  return (
    <div className="notif-bell-container" ref={containerRef}>
      <button type="button" className="btn-ghost btn notif-bell-btn" onClick={handleOpen} aria-label="Notifications">
        🔔{unreadCount > 0 && <span className="notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>
      {open && (
        <div className="notif-panel">
          <div className="notif-panel-head">Notifications</div>
          {notifications.length === 0 ? (
            <div className="notif-empty">No notifications right now.</div>
          ) : (
            <div className="notif-list">
              {notifications.slice(0, 15).map((n) => (
                <button
                  type="button"
                  key={n.id}
                  className={`notif-item ${n.isRead ? '' : 'unread'}`}
                  onClick={() => handleNotificationClick(n)}
                >
                  <span className={`notif-dot notif-dot-${n.status}`} />
                  <span className="notif-message">{n.message}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
