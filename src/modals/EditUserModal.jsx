import React, { useState } from 'react';
import { X, UserCheck, Shield, Mail, CheckCircle2, AlertTriangle, Layers, Lock } from 'lucide-react';
import { 
  updateUserDetails, 
  ERP_MODULES, 
  ROLE_DEFAULT_MODULES, 
  ROLE_LABELS, 
  ROLE_COLORS 
} from '../api/rbac.api';
import { showAlert } from '../context/CustomAlertContext';
import '../styles/Modals.css';

export default function EditUserModal({ user, onClose, onUserUpdated }) {
  if (!user) return null;

  const [form, setForm] = useState({
    displayName: user.displayName || '',
    email: user.email || '',
    role: user.role || 'employee',
    status: user.status || 'ACTIVE'
  });

  const [assignedModules, setAssignedModules] = useState(() => {
    if (user.role === 'admin') return ERP_MODULES.map(m => m.id);
    if (Array.isArray(user.assignedModules)) return user.assignedModules;
    return ROLE_DEFAULT_MODULES[user.role || 'employee'] || [];
  });

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRoleChange = (newRole) => {
    setForm(f => ({ ...f, role: newRole }));
    if (newRole === 'admin') {
      setAssignedModules(ERP_MODULES.map(m => m.id));
    } else {
      setAssignedModules(ROLE_DEFAULT_MODULES[newRole] || ROLE_DEFAULT_MODULES.employee);
    }
  };

  const handleToggleModule = (modId) => {
    if (form.role === 'admin') return;
    setAssignedModules(prev => 
      prev.includes(modId) ? prev.filter(id => id !== modId) : [...prev, modId]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!form.displayName.trim()) {
      setErrorMsg('Please enter a display name for the user.');
      return;
    }

    setLoading(true);
    try {
      const userId = user.uid || user.id;
      await updateUserDetails(userId, {
        displayName: form.displayName.trim(),
        email: form.email.trim().toLowerCase(),
        role: form.role,
        status: form.status,
        assignedModules: form.role === 'admin' ? ERP_MODULES.map(m => m.id) : assignedModules
      });

      await showAlert(`User "${form.displayName}" updated successfully!`, {
        type: 'success',
        title: 'User Updated'
      });

      if (onUserUpdated) onUserUpdated();
      onClose();
    } catch (err) {
      console.error('Failed to update user:', err);
      setErrorMsg(err.message || 'Failed to update user. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-dialog modal-md">
        {/* Header */}
        <div className="modal-header-dark">
          <div className="modal-header-icon-row">
            <div className="modal-header-icon" style={{ background: '#2563eb', color: '#ffffff' }}>
              <UserCheck size={18} />
            </div>
            <div>
              <h2 className="modal-title">Edit User Account</h2>
              <p className="modal-subtitle">Update name, role, account status, and module permissions</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ padding: '20px 24px' }}>
            {errorMsg && (
              <div style={{
                background: '#fee2e2',
                border: '1px solid #fecaca',
                color: '#dc2626',
                padding: '10px 14px',
                borderRadius: '8px',
                fontSize: '0.825rem',
                marginBottom: '14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}>
                <AlertTriangle size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="mform-row mform-col-2">
              <div className="mform-field">
                <label className="mform-label">Full Name / Display Name <span className="req">*</span></label>
                <input
                  type="text"
                  className="mform-input"
                  value={form.displayName}
                  onChange={e => setForm(f => ({ ...f, displayName: e.target.value }))}
                  placeholder="e.g. Rahul Patel"
                  required
                />
              </div>

              <div className="mform-field">
                <label className="mform-label">Email Address</label>
                <input
                  type="email"
                  className="mform-input"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="e.g. rahul@kamaniplast.com"
                />
              </div>
            </div>

            <div className="mform-row mform-col-2" style={{ marginTop: '12px' }}>
              <div className="mform-field">
                <label className="mform-label">Role <span className="req">*</span></label>
                <select
                  className="mform-input"
                  value={form.role}
                  onChange={e => handleRoleChange(e.target.value)}
                >
                  <option value="admin">Administrator (Full Access)</option>
                  <option value="accountant">Accountant</option>
                  <option value="employee">Employee / Operator</option>
                </select>
              </div>

              <div className="mform-field">
                <label className="mform-label">Account Status</label>
                <select
                  className="mform-input"
                  value={form.status}
                  onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
                >
                  <option value="ACTIVE">ACTIVE (Can log in)</option>
                  <option value="DISABLED">DISABLED (Login blocked)</option>
                </select>
              </div>
            </div>

            {/* Modules Checkboxes */}
            <div style={{ marginTop: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label className="mform-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Layers size={13} style={{ color: '#2563eb' }} />
                  ERP Module Access
                </label>
                {form.role === 'admin' && (
                  <span style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 600 }}>
                    Admins have automatic full access to all modules
                  </span>
                )}
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                gap: '8px',
                padding: '10px',
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px'
              }}>
                {ERP_MODULES.map(m => {
                  const isChecked = form.role === 'admin' || assignedModules.includes(m.id);
                  const isDisabled = form.role === 'admin';

                  return (
                    <label
                      key={m.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '0.78rem',
                        fontWeight: isChecked ? 600 : 500,
                        color: isChecked ? '#0f172a' : '#64748b',
                        cursor: isDisabled ? 'default' : 'pointer'
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isDisabled}
                        onChange={() => handleToggleModule(m.id)}
                        style={{ accentColor: '#2563eb' }}
                      />
                      <span>{m.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="modal-footer" style={{ borderTop: '1px solid #f1f5f9', padding: '14px 24px' }}>
            <button type="button" className="mfooter-btn cancel" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button
              type="submit"
              className="mfooter-btn confirm"
              disabled={loading}
              style={{ background: '#2563eb', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <CheckCircle2 size={16} /> {loading ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
