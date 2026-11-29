import React from 'react';
import { X, User, Mail, Shield, CheckCircle2, Clock, Calendar, Key, Layers } from 'lucide-react';
import { ERP_MODULES, ROLE_LABELS, ROLE_COLORS, ROLE_DEFAULT_MODULES } from '../api/rbac.api';
import '../styles/Modals.css';

export default function ViewUserModal({ user, onClose }) {
  if (!user) return null;

  const roleConfig = ROLE_COLORS[user.role || 'employee'] || ROLE_COLORS.employee;
  const roleLabel = ROLE_LABELS[user.role || 'employee'] || 'Employee';

  const userMods = user.role === 'admin'
    ? ERP_MODULES.map(m => m.id)
    : (Array.isArray(user.assignedModules) ? user.assignedModules : (ROLE_DEFAULT_MODULES[user.role || 'employee'] || []));

  const formatTimestamp = (ts) => {
    if (!ts) return '—';
    if (ts.seconds) return new Date(ts.seconds * 1000).toLocaleString();
    if (typeof ts === 'string' || ts instanceof Date) return new Date(ts).toLocaleString();
    return '—';
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-dialog modal-md">
        {/* Header */}
        <div className="modal-header-dark">
          <div className="modal-header-icon-row">
            <div className="modal-header-icon" style={{ background: roleConfig.bg, color: roleConfig.text }}>
              <User size={18} />
            </div>
            <div>
              <h2 className="modal-title">User Account Details</h2>
              <p className="modal-subtitle">View profile, assigned role, and module permissions</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="modal-body" style={{ padding: '20px 24px' }}>
          {/* Top Profile Summary */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            padding: '14px 16px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            marginBottom: '16px'
          }}>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              background: roleConfig.bg,
              color: roleConfig.text,
              border: `2px solid ${roleConfig.border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '1.1rem'
            }}>
              {(user.displayName || user.email || 'U').slice(0, 2).toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                {user.displayName || 'Unnamed User'}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>@{user.username || (user.email ? user.email.split('@')[0] : 'user')}</span>
                <span>•</span>
                <span style={{
                  padding: '1px 6px',
                  borderRadius: '9999px',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  background: user.status === 'DISABLED' ? '#fee2e2' : '#dcfce7',
                  color: user.status === 'DISABLED' ? '#b91c1c' : '#15803d'
                }}>
                  {user.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE'}
                </span>
              </div>
            </div>
          </div>

          {/* Details Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
            <div style={{ padding: '10px 12px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Mail size={12} /> EMAIL ADDRESS
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#1e293b', marginTop: '4px', wordBreak: 'break-all' }}>
                {user.email || '—'}
              </div>
            </div>

            <div style={{ padding: '10px 12px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Shield size={12} /> ASSIGNED ROLE
              </div>
              <div style={{ marginTop: '4px' }}>
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  background: roleConfig.bg,
                  color: roleConfig.text,
                  border: `1px solid ${roleConfig.border}`
                }}>
                  {roleLabel}
                </span>
              </div>
            </div>

            <div style={{ padding: '10px 12px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Key size={12} /> USER ID (UID)
              </div>
              <div style={{ fontSize: '0.78rem', fontFamily: 'monospace', color: '#475569', marginTop: '4px', wordBreak: 'break-all' }}>
                {user.uid || user.id || '—'}
              </div>
            </div>

            <div style={{ padding: '10px 12px', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Calendar size={12} /> CREATED AT
              </div>
              <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '4px' }}>
                {formatTimestamp(user.createdAt)}
              </div>
            </div>
          </div>

          {/* Permitted Modules */}
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Layers size={14} style={{ color: '#2563eb' }} />
              Permitted ERP Modules ({userMods.length})
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '6px' }}>
              {ERP_MODULES.map(m => {
                const isPermitted = userMods.includes(m.id);
                return (
                  <div
                    key={m.id}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      background: isPermitted ? '#ecfdf5' : '#f8fafc',
                      color: isPermitted ? '#047857' : '#94a3b8',
                      border: isPermitted ? '1px solid #a7f3d0' : '1px solid #e2e8f0'
                    }}
                  >
                    <span>{isPermitted ? '✓' : '✕'}</span>
                    <span>{m.name}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer" style={{ borderTop: '1px solid #f1f5f9', padding: '14px 24px' }}>
          <button type="button" className="mfooter-btn cancel" onClick={onClose} style={{ marginLeft: 'auto' }}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
