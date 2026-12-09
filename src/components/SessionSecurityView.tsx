import React, { useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function SessionSecurityView() {
  const {
    firebaseUser,
    emailVerified,
    persistenceMode,
    currentSessionId,
    sessions,
    revokeSession,
    signOutAllDevices,
  } = useAuth();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const handleRevoke = async (sessionId: string) => {
    setBusyId(sessionId);
    try {
      await revokeSession(sessionId);
    } finally {
      setBusyId(null);
    }
  };

  const handleSignOutAll = async () => {
    setSigningOutAll(true);
    try {
      await signOutAllDevices();
    } finally {
      setSigningOutAll(false);
    }
  };

  const formatTimestamp = (ts: unknown): string => {
    if (!ts || typeof ts !== 'object') return 'Just now';
    const maybe = ts as { toDate?: () => Date };
    if (typeof maybe.toDate === 'function') {
      return maybe.toDate().toLocaleString();
    }
    return 'Active';
  };

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white py-12 px-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8 border-b-2 border-black pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-bold uppercase text-black/70 mb-2">
              Account Protection · Session Lifecycle
            </p>
            <h1 className="font-display text-4xl font-extrabold tracking-tighter text-black">
              Security &amp; Active Sessions
            </h1>
          </div>
          <button
            type="button"
            disabled={signingOutAll}
            onClick={handleSignOutAll}
            className="nb-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{signingOutAll ? 'Revoking All...' : 'Sign Out All Devices'}</span>
          </button>
        </div>

        {/* Account Posture Cards */}
        <div className="grid sm:grid-cols-3 gap-5 mb-10">
          <div className="bg-[#b7c6c2] border-2 border-black nb-shadow-sm rounded-2xl p-5">
            <p className="font-mono text-xs font-bold text-black/75 mb-1">Verified Identity</p>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-black" />
              <span className="font-display text-lg font-extrabold text-black">
                {emailVerified ? 'Verified Email' : 'Pending Verification'}
              </span>
            </div>
            <p className="text-xs font-bold text-black/80 mt-2 truncate">{firebaseUser?.email}</p>
          </div>

          <div className="bg-[#ffe17c] border-2 border-black nb-shadow-sm rounded-2xl p-5">
            <p className="font-mono text-xs font-bold text-black/75 mb-1">Session Persistence</p>
            <p className="font-display text-lg font-extrabold text-black">
              {persistenceMode === 'local' ? 'Remembered on Device' : 'Browser Tab Only'}
            </p>
            <p className="text-xs font-bold text-black/80 mt-2">
              ID tokens refreshed in memory only
            </p>
          </div>

          <div className="bg-[#171e19] text-white border-2 border-black nb-shadow-sm rounded-2xl p-5">
            <p className="font-mono text-xs font-bold text-[#b7c6c2] mb-1">Tracked Sessions</p>
            <p className="font-display text-lg font-extrabold text-[#ffe17c] tabular-nums">
              {sessions.filter((s) => !s.revoked).length} active
            </p>
            <p className="text-xs font-medium text-[#b7c6c2] mt-2">
              Remote revocation enforced live
            </p>
          </div>
        </div>

        {/* Sessions Table */}
        <div className="bg-white border-2 border-black nb-shadow-lg rounded-2xl overflow-hidden">
          <div className="px-6 py-4 bg-[#171e19] text-white border-b-2 border-black">
            <h2 className="font-display text-xl font-extrabold">Session History</h2>
          </div>

          {sessions.length === 0 ? (
            <div className="p-8 text-sm font-medium text-black/75">
              No tracked sessions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#ffe17c] text-xs font-bold text-black border-b-2 border-black">
                  <tr>
                    <th className="px-6 py-3">Device &amp; Browser</th>
                    <th className="px-6 py-3">Persistence</th>
                    <th className="px-6 py-3">Last Active</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-black/10">
                  {sessions.map((sess) => {
                    const isCurrent = sess.sessionId === currentSessionId;
                    return (
                      <tr key={sess.sessionId} className="hover:bg-[#ffe17c]/20">
                        <td className="px-6 py-3.5 font-bold text-black">
                          <span>{sess.deviceLabel}</span>
                          {isCurrent && (
                            <span className="ml-2 px-2 py-0.5 bg-[#ffe17c] border-2 border-black rounded-md text-[11px] font-bold">
                              Current Tab
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-xs font-bold text-black/75 capitalize">
                          {sess.persistenceMode}
                        </td>
                        <td className="px-6 py-3.5 text-xs font-mono tabular-nums text-black/80">
                          {formatTimestamp(sess.lastActiveAt)}
                        </td>
                        <td className="px-6 py-3.5 text-xs font-bold">
                          {sess.revoked ? (
                            <span className="text-[#B91C1C]">Revoked</span>
                          ) : (
                            <span className="text-[#1E6B4B]">Active</span>
                          )}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          {!sess.revoked && !isCurrent && (
                            <button
                              type="button"
                              disabled={busyId === sess.sessionId}
                              onClick={() => handleRevoke(sess.sessionId)}
                              className="px-3 py-1 text-xs font-bold bg-[#ffe17c] border-2 border-black rounded-lg hover:bg-black hover:text-[#ffe17c] transition-colors cursor-pointer"
                            >
                              {busyId === sess.sessionId ? 'Revoking...' : 'Revoke'}
                            </button>
                          )}
                          {isCurrent && !sess.revoked && (
                            <span className="text-xs font-bold text-black/60">In use</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
