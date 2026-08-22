import React from 'react';
import { ActivityEntry } from '../api';

function dateLabel(createdAt: string): string {
  // createdAt is "YYYY-MM-DD HH:MM:SS" in UTC from sqlite's datetime('now').
  const entryDate = new Date(createdAt.replace(' ', 'T') + 'Z');
  const today = new Date();
  const isToday = entryDate.toDateString() === today.toDateString();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = entryDate.toDateString() === yesterday.toDateString();
  if (isToday) return 'Today';
  if (isYesterday) return 'Yesterday';
  return entryDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ActivityLog({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) {
    return <p className="form-note">No activity recorded yet.</p>;
  }

  const groups: Array<{ label: string; items: ActivityEntry[] }> = [];
  for (const entry of entries) {
    const label = dateLabel(entry.createdAt);
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.label === label) {
      lastGroup.items.push(entry);
    } else {
      groups.push({ label, items: [entry] });
    }
  }

  return (
    <div className="activity-log">
      {groups.map((group) => (
        <div key={group.label} className="activity-group">
          <div className="activity-group-label">{group.label}</div>
          <ul className="activity-items">
            {group.items.map((entry) => (
              <li key={entry.id}>{entry.description}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
