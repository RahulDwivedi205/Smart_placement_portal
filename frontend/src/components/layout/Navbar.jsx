import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotification } from '../../context/NotificationContext';
import api from '../../api/axios';
import { BellIcon, UserCircleIcon, ArrowPathIcon } from '@heroicons/react/24/outline';

const Navbar = () => {
  const { user, guestDemo, switchGuestRole, resetGuestDemo, logout } = useAuth();
  const { showNotification } = useNotification();
  const navigate = useNavigate();

  const [inboxOpen, setInboxOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [resetting, setResetting] = useState(false);

  const fetchNotifications = async () => {
    if (!user) return;
    try {
      const res = await api.get('/notifications');
      if (res.data.success) {
        setNotifications(res.data.data.notifications || []);
        setUnreadCount(res.data.data.unreadCount || 0);
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, [user?.id, user?.role]);

  const handleMarkRead = async (id) => {
    try {
      await api.put(`/notifications/${id}/read`);
      fetchNotifications();
    } catch {
      // ignore
    }
  };

  const handleSwitchRole = (role) => {
    const switched = switchGuestRole(role);
    if (switched) {
      showNotification(`Switched demo view to ${role}`, 'info');
      navigate(`/${role}`);
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    const res = await resetGuestDemo();
    setResetting(false);
    if (res.success) {
      showNotification('Sample drive reset to initial state', 'success');
      navigate('/student/jobs');
    } else {
      showNotification('Failed to reset sample drive', 'error');
    }
  };

  return (
    <nav className="bg-white/90 backdrop-blur-md shadow-sm border-b border-blue-100 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap justify-between items-center min-h-16 py-2 gap-2">
          <div className="flex items-center">
            <div className="flex-shrink-0 flex items-center">
              <div className="w-9 h-9 bg-gradient-to-r from-purple-600 to-indigo-700 rounded-xl flex items-center justify-center mr-2.5">
                <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                </svg>
              </div>
              <h1 className="text-lg sm:text-xl font-bold bg-gradient-to-r from-purple-600 to-indigo-800 bg-clip-text text-transparent">
                CampusConnect Pro
              </h1>
            </div>
          </div>

          {guestDemo && user && (
            <div className="flex flex-wrap items-center gap-1.5 bg-purple-50 border border-purple-200 rounded-xl px-2.5 py-1.5">
              <span className="text-xs font-semibold text-purple-800 mr-1">Demo View:</span>
              {[
                { key: 'student', label: 'Student' },
                { key: 'company', label: 'Recruiter' },
                { key: 'admin', label: 'Officer' }
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSwitchRole(item.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-purple-500 ${
                    user.role === item.key
                      ? 'bg-purple-600 text-white'
                      : 'bg-white text-gray-700 hover:bg-purple-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleResetDemo}
                disabled={resetting}
                title="Reset sample drive"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-100 text-amber-900 hover:bg-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <ArrowPathIcon className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
                <span>Reset</span>
              </button>
            </div>
          )}

          <div className="flex items-center space-x-3">
            {user && (
              <>
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Open notifications"
                    onClick={() => {
                      setInboxOpen(!inboxOpen);
                      if (!inboxOpen) fetchNotifications();
                    }}
                    className="relative p-2 text-gray-600 hover:text-purple-600 hover:bg-purple-50 rounded-xl transition-colors focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <BellIcon className="w-6 h-6" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {inboxOpen && (
                    <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-xl border border-gray-200 z-50 max-h-96 overflow-y-auto">
                      <div className="px-4 py-2.5 border-b border-gray-100 flex justify-between items-center">
                        <span className="text-sm font-semibold text-gray-900">Inbox</span>
                        <button
                          type="button"
                          onClick={() => setInboxOpen(false)}
                          className="text-xs text-gray-500 hover:text-gray-800"
                        >
                          Close
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <div className="p-4 text-xs text-gray-500 text-center">No notifications yet</div>
                      ) : (
                        <ul className="divide-y divide-gray-100">
                          {notifications.map((n) => (
                            <li
                              key={n._id}
                              onClick={() => handleMarkRead(n._id)}
                              className={`p-3 cursor-pointer hover:bg-gray-50 ${
                                n.read ? 'opacity-70' : 'bg-purple-50/40'
                              }`}
                            >
                              <div className="text-xs font-semibold text-gray-900">{n.title}</div>
                              <div className="text-xs text-gray-600 mt-0.5">{n.message}</div>
                              <div className="text-[10px] text-gray-400 mt-1">
                                {new Date(n.createdAt).toLocaleString()}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center space-x-2">
                  <div className="hidden sm:block text-right">
                    <div className="text-sm font-medium text-gray-900 truncate max-w-[160px]">
                      {user.email}
                    </div>
                    <div className="text-xs text-gray-500 capitalize">{user.role}</div>
                  </div>

                  <button
                    type="button"
                    onClick={logout}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 hover:bg-red-50 hover:text-red-700 border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <UserCircleIcon className="w-4 h-4" />
                    <span>Sign out</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
